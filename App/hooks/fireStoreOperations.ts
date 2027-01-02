import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  getFirestore,
  doc,
  updateDoc,
  increment,
  getDocs,
  getDocsFromCache,
  query,
  where,
  collection,
  limit,
  orderBy,
  startAfter,
  getDoc,
} from "@react-native-firebase/firestore";
import { auth, db } from "../config/firebaseConfig";
import {
  AffinityMap,
  getAffinitySnapshot,
  normalizeSlug,
  scoreAffinityBucket,
} from "./userPersonalization";

// Firestore reads normally settle quickly, but when the device is offline or a
// query can't be served the promise can stay pending for a long time. Every
// read that gates a screen goes through this so the UI can fall back to cache
// (or an error state) instead of spinning forever.
const READ_TIMEOUT_MS = 8000;

// After a read times out we assume the connection is down and serve cached
// results only for a while. Without this every page, tab and retry would stack
// up another multi-second wait while the device is offline.
const OFFLINE_WINDOW_MS = 45 * 1000;
let offlineUntil = 0;

export const isFirestoreOffline = () => Date.now() < offlineUntil;

class ReadTimeoutError extends Error {
  code = "app/read-timeout";

  constructor(message: string) {
    super(message);
    this.name = "ReadTimeoutError";
  }
}

const withTimeout = <T,>(
  promise: Promise<T>,
  message: string,
  timeoutMs: number = READ_TIMEOUT_MS,
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new ReadTimeoutError(message)),
      timeoutMs,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

type ReadOptions = {
  /** skip the offline window (pull-to-refresh / explicit retry) */
  forceServer?: boolean;
};

/**
 * Server-first read with a cache fallback. If the server can't be reached we
 * start a short offline window so the next reads return cached data instantly
 * instead of waiting for another timeout.
 */
const readQuery = async (
  q: any,
  message: string,
  options: ReadOptions = {},
): Promise<any> => {
  const { forceServer = false } = options;

  if (!forceServer && isFirestoreOffline()) {
    const cached = await getDocsFromCache(q).catch(() => null);
    if (cached && !cached.empty) return cached;
    throw new ReadTimeoutError(message);
  }

  try {
    const snapshot = await withTimeout(getDocs(q), message);
    offlineUntil = 0;
    return snapshot;
  } catch (error) {
    if (error instanceof ReadTimeoutError) {
      offlineUntil = Date.now() + OFFLINE_WINDOW_MS;
    }

    const cached = await getDocsFromCache(q).catch(() => null);
    if (cached && !cached.empty) return cached;

    throw error;
  }
};

// const db = getFirestore();
export let lastDoc: any = null;
const MAX_STORED_IDS = 1000;

// asyncStorage operations
export const addToStorage = async (
  ReadOrView: string,
  id: string,
): Promise<void> => {
  const lst_ids = await getFromStorage(ReadOrView);
  if (lst_ids.includes(id)) return;
  const next = [...lst_ids, id].slice(-MAX_STORED_IDS);
  await AsyncStorage.setItem(ReadOrView, JSON.stringify(next));
};

export const getFromStorage = async (ReadOrView: string) => {
  const values = await AsyncStorage.getItem(ReadOrView);
  if (!values) {
    console.log("no values in storage");
    return [];
  }
  const lst = JSON.parse(values);
  return lst;
};

export const incrementUniqueReads = async (id: string) => {
  const listOfReads = await getFromStorage("readIds");
  const isRead = listOfReads.includes(id);
  if (isRead) {
    return;
  }

  await addToStorage("readIds", id);
  const docRef = doc(db, "posts", id);
  try {
    await updateDoc(docRef, {
      read: increment(1),
    });
    console.log("Read increamented");
  } catch (error: any) {
    // the post may have been removed since it was cached on the device
    console.warn("Couldn't update the read counter:", error?.code ?? error);
  }
};

export const incrementViewsForPosts = async (posts: any[]) => {
  if (!posts.length) return;

  const viewedIds: string[] = await getFromStorage("viewIds");
  const viewedSet = new Set(viewedIds);
  const newIds = posts
    .map((post) => post?.id)
    .filter((id): id is string => typeof id === "string" && id.length > 0 && !viewedSet.has(id));

  if (newIds.length === 0) return;

  const uniqueNewIds = Array.from(new Set(newIds));
  const nextStored = [...viewedIds, ...uniqueNewIds].slice(-MAX_STORED_IDS);
  await AsyncStorage.setItem("viewIds", JSON.stringify(nextStored));

  await Promise.allSettled(
    uniqueNewIds.map(async (id) => {
      try {
        await updateDoc(doc(db, "posts", id), {
          views: increment(1),
        });
      } catch (error: any) {
        // metrics bookkeeping should never break the feed
        console.warn("Couldn't record a view:", error?.code ?? error);
      }
    }),
  );
};

export const incrementUniqueView = async (id: string) => {
  const viewedIds = await getFromStorage("viewIds");
  if (viewedIds.includes(id)) {
    return;
  }
  await addToStorage("viewIds", id);
  const docRef = doc(db, "posts", id);
  try {
    await updateDoc(docRef, {
      views: increment(1),
    });
    console.log("View incremented");
  } catch (error: any) {
    // the post may have been removed since it was cached on the device
    console.warn("Couldn't update the view counter:", error?.code ?? error);
  }
};

// FYP curation operations
const scoredList = [];

let preferredCategories: string[] = [];
let preferredCategoriesUid: string | null = null;

export const refreshPreferredCategories = async () => {
  const user = auth.currentUser;
  if (!user) {
    preferredCategories = [];
    preferredCategoriesUid = null;
    return;
  }
  try {
    const userDoc = await getDoc(doc(db, "users", user.uid));
    if (!userDoc.exists()) {
      preferredCategories = [];
      preferredCategoriesUid = user.uid;
      return;
    }

    const data = userDoc.data();
    preferredCategories = Array.isArray(data?.preferences) ? data.preferences : [];
    preferredCategoriesUid = user.uid;
  } catch (error) {
    console.error("Error fetching preferred categories:", error);
  }
};

const BREAKING_WINDOW_MS = 24 * 60 * 60 * 1000;
const BREAKING_SCORE_BOOST = 0.15;
const SOURCE_REPEAT_PENALTY = 0.08;
const CLUSTER_REPEAT_PENALTY = 0.35;

const normalizeKey = (value: unknown) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

const averageBucketScore = (
  bucket: AffinityMap["topics"] | undefined,
  rawList: unknown,
  smoothingK: number,
  now: number,
): number => {
  if (!Array.isArray(rawList) || rawList.length === 0 || !bucket) return 0;
  let sum = 0;
  let count = 0;
  let strongest = 0;
  for (const raw of rawList) {
    const slug = normalizeSlug(raw);
    if (!slug) continue;
    const score = scoreAffinityBucket(bucket, slug, smoothingK, now);
    sum += score;
    count += 1;
    if (Math.abs(score) > Math.abs(strongest)) {
      strongest = score;
    }
  }
  if (count === 0) return 0;
  // Blend strongest match with average so one strong topic/entity still shines
  return strongest * 0.65 + (sum / count) * 0.35;
};

const isWithinBreakingWindow = (post: any, now = Date.now()) => {
  if (!post?.isBreaking) return false;
  const timestamp = new Date(post.postedAt ?? post.scrapedAt ?? 0).getTime();
  if (Number.isNaN(timestamp) || timestamp <= 0) return false;
  return now - timestamp <= BREAKING_WINDOW_MS;
};

const computeScore = (
  post: any,
  preferredSet: Set<string>,
  affinity: AffinityMap,
  now = Date.now(),
) => {
  const postCategory = normalizeKey(post.category);
  const categoryScore = postCategory && preferredSet.has(postCategory) ? 1 : 0;

  // Time-decayed, confidence-smoothed implicit affinity (-1..1)
  const categoryAffinityScore = postCategory
    ? scoreAffinityBucket(affinity.categories, postCategory, 3, now)
    : 0;

  const sourceKey = normalizeKey(
    post.channelSource && post.channelSource !== "unknown"
      ? post.channelSource
      : post.channelUsername,
  );
  const sourceAffinityScore = sourceKey
    ? scoreAffinityBucket(affinity.sources, sourceKey, 2.5, now)
    : 0;

  const topicAffinityScore = averageBucketScore(
    affinity.topics,
    post.topics,
    2.5,
    now,
  );
  const entityAffinityScore = averageBucketScore(
    affinity.entities,
    post.entities,
    2.5,
    now,
  );

  const scopeKey = normalizeSlug(post.scope);
  const scopeAffinityScore = scopeKey
    ? scoreAffinityBucket(affinity.scopes, scopeKey, 3, now)
    : 0;

  const typeKey = normalizeSlug(post.contentType);
  const contentTypeAffinityScore = typeKey
    ? scoreAffinityBucket(affinity.contentTypes, typeKey, 3, now)
    : 0;

  // 2. Importance (1-3), clamped 0..1
  const importance = Number(post.importance ?? 1);
  const importanceScore = Number.isNaN(importance)
    ? 0
    : Math.max(0, Math.min(1, (importance - 1) / 2));

  // 3. Recency (exponential decay with 12-hour half-life so today's latest posts lead)
  const posted = new Date(post.postedAt ?? post.scrapedAt ?? 0).getTime();
  const ageHours = Math.max(
    0,
    Number.isNaN(posted) ? 24 * 7 : (now - posted) / (1000 * 60 * 60),
  );
  const recencyScore = Math.pow(0.5, ageHours / 12);

  // 4. Views & Reads (normalized 0..1 so viral posts don't drown out preferences)
  const views = Math.max(0, Number(post.views ?? 0) || 0);
  const reads = Math.max(0, Number(post.read ?? 0) || 0);
  const viewScore = Math.min(1, Math.log10(views + 1) / 4);
  const readScore = Math.min(1, Math.log10(reads + 1) / 3);

  const breakingBoost = isWithinBreakingWindow(post, now)
    ? BREAKING_SCORE_BOOST
    : 0;

  return (
    recencyScore * 0.55 +
    categoryScore * 0.3 +
    categoryAffinityScore * 0.18 +
    topicAffinityScore * 0.16 +
    entityAffinityScore * 0.14 +
    sourceAffinityScore * 0.2 +
    scopeAffinityScore * 0.06 +
    contentTypeAffinityScore * 0.04 +
    importanceScore * 0.18 +
    viewScore * 0.06 +
    readScore * 0.12 +
    breakingBoost
  );
};

type PullFeedOptions = {
  /** start again from the newest post instead of continuing the cursor */
  reset?: boolean;
  /** don't skip posts that were already viewed (used by pull-to-refresh) */
  ignoreViewed?: boolean;
  /** hit the network even if we recently detected that we're offline */
  forceServer?: boolean;
};

// batches of 50, so this caps a single call at 300 documents
const FEED_MAX_PAGES = 6;

export const pullFeed = async (
  targetCount: number = 30,
  options: PullFeedOptions = {},
) => {
  const { reset = false, ignoreViewed = false, forceServer = false } = options;

  if (reset) {
    lastDoc = null;
  }

  const currentUid = auth.currentUser?.uid ?? null;
  if (reset || preferredCategoriesUid !== currentUid) {
    await refreshPreferredCategories();
  }

  const [viewedIds, affinity] = await Promise.all([
    ignoreViewed ? Promise.resolve([]) : getFromStorage("viewIds"),
    getAffinitySnapshot(),
  ]);
  const preferredSet = new Set(
    preferredCategories.map(normalizeKey).filter(Boolean),
  );
  const scoringNow = Date.now();

  const scoredList: any[] = [];
  let pages = 0;

  // Without a date window the collection can be large, so never scan more than
  // a few pages here. The next `loadMore` call continues from the cursor.
  while (scoredList.length < targetCount && pages < FEED_MAX_PAGES) {
    pages += 1;
    let q;

    if (lastDoc) {
      q = query(
        collection(db, "posts"),
        where("published", "==", true),
        orderBy("postedAt", "desc"),
        startAfter(lastDoc),
        limit(50),
      );
    } else {
      q = query(
        collection(db, "posts"),
        where("published", "==", true),
        orderBy("postedAt", "desc"),
        limit(50),
      );
    }

    const querySnapshot = await readQuery(
      q,
      "Timed out loading the feed.",
      { forceServer },
    );

    if (querySnapshot.empty) {
      break;
    }

    lastDoc = querySnapshot.docs[querySnapshot.docs.length - 1];

    for (const doc of querySnapshot.docs) {
      const data = doc.data();

      if (viewedIds.includes(doc.id)) {
        continue;
      }

      scoredList.push({
        id: doc.id,
        ...data,
        score: computeScore(data, preferredSet, affinity, scoringNow),
      });
    }

    if (querySnapshot.docs.length < 50) {
      break;
    }
  }

  scoredList.sort((a, b) => b.score - a.score);

  // Source diversity + story cluster deduplication
  const sourceCounts: Record<string, number> = {};
  const clusterCounts: Record<string, number> = {};
  const diversified = scoredList.map((item) => {
    const srcKey = normalizeKey(
      item.channelSource && item.channelSource !== "unknown"
        ? item.channelSource
        : item.channelUsername,
    );
    const seenSrc = srcKey ? (sourceCounts[srcKey] ?? 0) : 0;
    if (srcKey) {
      sourceCounts[srcKey] = seenSrc + 1;
    }

    const clusterKey = normalizeSlug(item.storyClusterId);
    const seenCluster = clusterKey ? (clusterCounts[clusterKey] ?? 0) : 0;
    if (clusterKey) {
      clusterCounts[clusterKey] = seenCluster + 1;
    }

    // Soften repeat penalty for channels the user regularly reads so favorites
    // can surface more often without monopolizing the entire feed
    const srcAffinity = srcKey
      ? Math.max(0, scoreAffinityBucket(affinity.sources, srcKey, 2.5, scoringNow))
      : 0;
    const effectiveSourcePenalty =
      SOURCE_REPEAT_PENALTY * (1 - Math.min(0.6, srcAffinity * 0.6));

    return {
      ...item,
      score:
        item.score -
        seenSrc * effectiveSourcePenalty -
        seenCluster * CLUSTER_REPEAT_PENALTY,
    };
  });

  diversified.sort((a, b) => b.score - a.score);

  return diversified.slice(0, targetCount);
};

// Search ---------------------------------------------------------------------
// Firestore has no full-text search, so every published post is pulled into
// memory (in batches) and matched locally. That makes every post searchable
// regardless of age. Results are shown newest-first and paginated in the UI.
const SEARCH_BATCH_SIZE = 500;
// safety valve so a runaway collection can't exhaust device memory
const SEARCH_MAX_DOCS = 5000;

let searchCorpus: any[] | null = null;
let searchCorpusRequest: Promise<any[]> | null = null;

const buildCorpusQuery = (cursor: any) => {
  const base = [
    where("published", "==", true),
    orderBy("postedAt", "desc"),
  ];

  if (cursor) {
    return query(
      collection(db, "posts"),
      ...base,
      startAfter(cursor),
      limit(SEARCH_BATCH_SIZE),
    );
  }

  return query(
    collection(db, "posts"),
    ...base,
    limit(SEARCH_BATCH_SIZE),
  );
};

export const loadSearchCorpus = async (force = false): Promise<any[]> => {
  if (force) {
    searchCorpus = null;
    searchCorpusRequest = null;
  }
  if (searchCorpus) return searchCorpus;
  if (searchCorpusRequest) return searchCorpusRequest;

  searchCorpusRequest = (async () => {
    const posts: any[] = [];
    let cursor: any = null;

    while (posts.length < SEARCH_MAX_DOCS) {
      const querySnapshot = await readQuery(
        buildCorpusQuery(cursor),
        "Timed out loading the search library.",
        { forceServer: force },
      );

      if (querySnapshot.empty) break;

      posts.push(
        ...querySnapshot.docs.map((snapshotDoc: any) => ({
          id: snapshotDoc.id,
          ...snapshotDoc.data(),
        })),
      );

      cursor = querySnapshot.docs[querySnapshot.docs.length - 1];

      if (querySnapshot.docs.length < SEARCH_BATCH_SIZE) break;
    }

    if (posts.length >= SEARCH_MAX_DOCS) {
      console.warn(
        `Search corpus hit the ${SEARCH_MAX_DOCS} post limit; older posts are not searchable.`,
      );
    }

    searchCorpus = posts;
    return posts;
  })();

  try {
    return await searchCorpusRequest;
  } catch (error) {
    // allow the next attempt to retry instead of caching a rejection
    searchCorpusRequest = null;
    throw error;
  }
};

export const loadBreakingNews = async (
  maxItems = 5,
  options: ReadOptions = {},
): Promise<any[]> => {
  const q = query(
    collection(db, "posts"),
    where("published", "==", true),
    orderBy("postedAt", "desc"),
    limit(40),
  );

  const querySnapshot = await readQuery(
    q,
    "Timed out loading breaking news.",
    options,
  );

  const now = Date.now();
  return querySnapshot.docs
    .map((snapshotDoc: any) => ({
      id: snapshotDoc.id,
      ...snapshotDoc.data(),
    }))
    .filter((post: any) => isWithinBreakingWindow(post, now))
    .slice(0, maxItems);
};

const BREAKING_NOTIFICATION_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

export const loadBreakingNotifications = async (
  maxItems = 15,
  options: ReadOptions = {},
): Promise<any[]> => {
  const q = query(
    collection(db, "posts"),
    where("published", "==", true),
    orderBy("postedAt", "desc"),
    limit(60),
  );

  const querySnapshot = await readQuery(
    q,
    "Timed out loading breaking notifications.",
    options,
  );

  const cutoff = Date.now() - BREAKING_NOTIFICATION_WINDOW_MS;
  return querySnapshot.docs
    .map((snapshotDoc: any) => ({
      id: snapshotDoc.id,
      ...snapshotDoc.data(),
    }))
    .filter((post: any) => {
      if (!post.isBreaking) return false;
      const ts = new Date(post.postedAt ?? post.scrapedAt ?? 0).getTime();
      return !Number.isNaN(ts) && ts >= cutoff;
    })
    .slice(0, maxItems);
};

// loads the first page of the feed without building the whole search corpus
export const loadLatestPosts = async (
  count = 12,
  options: ReadOptions = {},
): Promise<any[]> => {
  const q = query(
    collection(db, "posts"),
    where("published", "==", true),
    orderBy("postedAt", "desc"),
    limit(count),
  );

  const querySnapshot = await readQuery(
    q,
    "Timed out loading the latest news.",
    options,
  );

  return querySnapshot.docs.map((snapshotDoc: any) => ({
    id: snapshotDoc.id,
    ...snapshotDoc.data(),
  }));
};

const extractHeadlineKeywords = (value: unknown): Set<string> => {
  const normalized = normalizeText(value);
  return new Set(
    normalized
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length >= 4),
  );
};

export const loadRelatedPosts = async (
  currentPost: any,
  maxItems = 3,
): Promise<{ posts: any[]; sameCategoryOnly: boolean }> => {
  if (!currentPost?.id) {
    return { posts: [], sameCategoryOnly: false };
  }

  let candidates: any[];
  if (searchCorpus && searchCorpus.length > 0) {
    candidates = searchCorpus;
  } else {
    const q = query(
      collection(db, "posts"),
      where("published", "==", true),
      orderBy("postedAt", "desc"),
      limit(50),
    );
    const querySnapshot = await readQuery(
      q,
      "Timed out loading related stories.",
    );
    candidates = querySnapshot.docs.map((snapshotDoc: any) => ({
      id: snapshotDoc.id,
      ...snapshotDoc.data(),
    }));
  }

  const targetCategory = normalizeKey(currentPost.category);
  const targetKeywords = extractHeadlineKeywords(currentPost.summarizedText);

  const ranked = candidates
    .filter((post) => post?.id && post.id !== currentPost.id)
    .map((post) => {
      const sameCategory =
        Boolean(targetCategory) &&
        normalizeKey(post.category) === targetCategory;
      const candidateKeywords = extractHeadlineKeywords(post.summarizedText);
      let overlap = 0;
      for (const word of targetKeywords) {
        if (candidateKeywords.has(word)) overlap += 1;
      }
      const score = (sameCategory ? 10 : 0) + Math.min(overlap, 5) * 2;
      return { post, sameCategory, score };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return String(b.post.postedAt ?? b.post.scrapedAt ?? "").localeCompare(
        String(a.post.postedAt ?? a.post.scrapedAt ?? ""),
      );
    });

  const selected = ranked.slice(0, maxItems);
  const sameCategoryOnly =
    Boolean(targetCategory) &&
    selected.length > 0 &&
    selected.every((entry) => entry.sameCategory);

  return {
    posts: selected.map((entry) => entry.post),
    sameCategoryOnly,
  };
};

// Amharic homophone normalization so interchangeable Fidel characters match
const AMHARIC_HOMOPHONE_GROUPS: string[][] = [
  ["ሀ", "ሐ", "ኀ", "ሃ", "ሓ", "ኃ", "ኻ"],
  ["ሁ", "ሑ", "ኁ", "ኹ"],
  ["ሂ", "ሒ", "ኂ", "ኺ"],
  ["ሄ", "ሔ", "ኄ", "ኼ"],
  ["ህ", "ሕ", "ኅ", "ኽ"],
  ["ሆ", "ሖ", "ኆ", "ኾ"],
  ["ሰ", "ሠ"],
  ["ሱ", "ሡ"],
  ["ሲ", "ሢ"],
  ["ሳ", "ሣ"],
  ["ሴ", "ሤ"],
  ["ስ", "ሥ"],
  ["ሶ", "ሦ"],
  ["አ", "ዐ", "ኣ", "ዓ"],
  ["ኡ", "ዑ"],
  ["ኢ", "ዒ"],
  ["ኤ", "ዔ"],
  ["እ", "ዕ"],
  ["ኦ", "ዖ"],
  ["ጸ", "ፀ"],
  ["ጹ", "ፁ"],
  ["ጺ", "ፂ"],
  ["ጻ", "ፃ"],
  ["ጼ", "ፄ"],
  ["ጽ", "ፅ"],
  ["ጾ", "ፆ"],
];

const AMHARIC_CHAR_MAP: Record<string, string> = {};
for (const group of AMHARIC_HOMOPHONE_GROUPS) {
  const canonical = group[0];
  for (const ch of group) {
    AMHARIC_CHAR_MAP[ch] = canonical;
  }
}

const normalizeText = (value: unknown): string => {
  if (typeof value !== "string") return "";
  const base = value.normalize("NFC").toLowerCase();
  let out = "";
  for (const ch of base) {
    out += AMHARIC_CHAR_MAP[ch] ?? ch;
  }
  return out;
};

const BILINGUAL_GROUPS: string[][] = [
  ["ethiopia", "ethiopian", "ኢትዮጵያ", "ኢትዮጵያዊ"],
  ["addis", "አዲስ"],
  ["ababa", "አበባ"],
  ["birr", "ብር"],
  ["bank", "ባንክ"],
  ["economy", "economic", "ኢኮኖሚ"],
  ["business", "ንግድ"],
  ["sports", "sport", "ስፖርት"],
  ["politics", "political", "ፖለቲካ"],
  ["health", "ጤና"],
  ["technology", "tech", "ቴክኖሎጂ"],
  ["airlines", "airline", "አየር"],
  ["dollar", "usd", "ዶላር"],
  ["fuel", "oil", "ነዳጅ"],
  ["coffee", "ቡና"],
  ["education", "school", "ትምህርት"],
  ["university", "ዩኒቨርሲቲ"],
];

const SYNONYM_MAP = new Map<string, string[]>();
for (const group of BILINGUAL_GROUPS) {
  const normalizedGroup = group.map(normalizeText);
  for (const term of normalizedGroup) {
    SYNONYM_MAP.set(
      term,
      normalizedGroup.filter((other) => other !== term),
    );
  }
}

const tokenizeWords = (text: string): string[] =>
  text
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 2);

const withinEditDistance = (a: string, b: string, maxDist: number): boolean => {
  if (Math.abs(a.length - b.length) > maxDist) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const val = Math.min(
        curr[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + cost,
      );
      curr.push(val);
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return false;
    prev = curr;
  }
  return prev[b.length] <= maxDist;
};

const fuzzyMatchesWords = (token: string, words: string[]): boolean => {
  if (token.length < 4) return false;
  const maxDist = token.length >= 7 ? 2 : 1;
  for (const word of words) {
    if (word.length < 3) continue;
    if (word[0] !== token[0] && maxDist === 1) continue;
    if (withinEditDistance(token, word, maxDist)) return true;
  }
  return false;
};

const scorePost = (post: any, tokens: string[], phrase: string): number => {
  const summary = normalizeText(post.summarizedText);
  const english = normalizeText(post.textEn);
  const amharic = normalizeText(post.textAm);
  const original = normalizeText(post.originalText);
  const source = normalizeText(post.channelSource);
  const username = normalizeText(post.channelUsername);
  const category = normalizeText(post.category);

  const summaryWords = tokenizeWords(summary);
  const summaryWordSet = new Set(summaryWords);
  const metaWords = tokenizeWords(`${source} ${username} ${category}`);
  const bodyWords = tokenizeWords(`${english} ${amharic} ${original}`);

  let matchedCount = 0;
  let score = 0;

  for (const token of tokens) {
    const variants = [token, ...(SYNONYM_MAP.get(token) ?? [])];
    let tokenPoints = 0;

    for (const v of variants) {
      const isPrimary = v === token;
      const weight = isPrimary ? 1 : 0.75;

      if (summaryWordSet.has(v)) {
        tokenPoints = Math.max(tokenPoints, 9 * weight);
      } else if (summary.includes(v)) {
        tokenPoints = Math.max(tokenPoints, 6 * weight);
      } else if (
        source.includes(v) ||
        username.includes(v) ||
        category.includes(v)
      ) {
        tokenPoints = Math.max(tokenPoints, 5 * weight);
      } else if (
        english.includes(v) ||
        amharic.includes(v) ||
        original.includes(v)
      ) {
        tokenPoints = Math.max(tokenPoints, 3 * weight);
      } else if (
        isPrimary &&
        (fuzzyMatchesWords(v, summaryWords) ||
          fuzzyMatchesWords(v, metaWords))
      ) {
        tokenPoints = Math.max(tokenPoints, 4);
      } else if (isPrimary && fuzzyMatchesWords(v, bodyWords)) {
        tokenPoints = Math.max(tokenPoints, 2);
      }
    }

    if (tokenPoints > 0) {
      matchedCount += 1;
      score += tokenPoints;
    }
  }

  // Require all tokens for 1-2 word queries? Allow partial match for 2+ words
  // when at least half the tokens match, while strongly boosting full coverage.
  const minRequired = tokens.length <= 1 ? 1 : Math.ceil(tokens.length / 2);
  if (matchedCount < minRequired) return 0;

  const coverage = matchedCount / tokens.length;
  score += coverage * 10;
  if (matchedCount === tokens.length && tokens.length > 1) {
    score += 8;
  }

  if (phrase.length > 2) {
    if (summary.includes(phrase)) score += 14;
    else if (
      english.includes(phrase) ||
      amharic.includes(phrase) ||
      original.includes(phrase)
    ) {
      score += 7;
    }
  }

  return score;
};

export const searchPosts = async (rawQuery: string): Promise<any[]> => {
  const phrase = normalizeText(rawQuery).trim();
  if (!phrase) return [];

  const tokens = Array.from(new Set(phrase.split(/\s+/).filter(Boolean)));
  const corpus = await loadSearchCorpus();

  const scored: { post: any; score: number }[] = [];
  for (const post of corpus) {
    const score = scorePost(post, tokens, phrase);
    if (score > 0) {
      scored.push({ post, score });
    }
  }

  return scored
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return String(b.post.postedAt ?? "").localeCompare(
        String(a.post.postedAt ?? ""),
      );
    })
    .map((entry) => entry.post);
};

const TRENDING_SEED_TERMS = [
  "Ethiopia",
  "Ethiopian Airlines",
  "Addis Ababa",
  "National Bank",
  "Telebirr",
  "Economy",
  "Politics",
  "Sports",
  "Business",
  "Technology",
  "Health",
  "International",
  "Premier League",
  "Inflation",
  "Exchange Rate",
];

const SEARCH_COUNTS_KEY = "searchSuggestionCounts";

export const recordSearchQueryCount = async (raw: string): Promise<void> => {
  const clean = raw.trim();
  if (clean.length < 2) return;
  try {
    const stored = await AsyncStorage.getItem(SEARCH_COUNTS_KEY);
    const counts: Record<string, number> = stored ? JSON.parse(stored) : {};
    const key = clean.toLowerCase();
    counts[key] = (counts[key] ?? 0) + 1;
    await AsyncStorage.setItem(SEARCH_COUNTS_KEY, JSON.stringify(counts));
  } catch {
    // ignore storage errors for suggestion bookkeeping
  }
};

export const getPopularSearchSuggestions = async (): Promise<
  { term: string; score: number }[]
> => {
  const map = new Map<string, { term: string; score: number }>();

  const bump = (term: string, delta: number) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    const key = clean.toLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.score += delta;
    } else {
      map.set(key, { term: clean, score: delta });
    }
  };

  for (const seed of TRENDING_SEED_TERMS) {
    bump(seed, 3);
  }

  // Boost terms from already-loaded search corpus (sources, categories, repeated capitalized words)
  if (searchCorpus) {
    for (const post of searchCorpus.slice(0, 300)) {
      if (post.category) bump(String(post.category), 1);
      if (post.channelSource && post.channelSource !== "unknown") {
        bump(String(post.channelSource), 1);
      }
    }
  }

  try {
    const stored = await AsyncStorage.getItem(SEARCH_COUNTS_KEY);
    if (stored) {
      const counts: Record<string, number> = JSON.parse(stored);
      for (const [key, count] of Object.entries(counts)) {
        bump(key, Number(count) * 5);
      }
    }
  } catch {
    // ignore
  }

  return Array.from(map.values()).sort((a, b) => b.score - a.score);
};
