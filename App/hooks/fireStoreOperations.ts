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

const computeScore = (post: any) => {
  const now = Date.now();

  const categoryScore = preferredCategories.includes(post.category) ? 1 : 0;

  // 2. Importance (1-3)
  const importanceScore = (post.importance - 1) / 2;

  // 3. Recency (0-7 days)
  const posted = new Date(post.postedAt).getTime();
  const ageHours = (now - posted) / (1000 * 60 * 60);

  const recencyScore = Math.max(0, 1 - ageHours / (24 * 7));

  // 4. Views
  const viewScore = Math.log10(post.views + 1);
  const readScore = Math.log10(post.read + 1);
  const score =
    categoryScore * 0.4 +
    importanceScore * 0.3 +
    recencyScore * 0.2 +
    viewScore * 0.1 +
    readScore * 0.3;
  return score;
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

  const viewedIds = ignoreViewed ? [] : await getFromStorage("viewIds");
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
        score: computeScore(data),
      });
    }

    if (querySnapshot.docs.length < 50) {
      break;
    }
  }

  scoredList.sort((a, b) => b.score - a.score);

  return scoredList.slice(0, targetCount);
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

const normalizeText = (value: unknown) =>
  typeof value === "string" ? value.normalize("NFC").toLowerCase() : "";

const scorePost = (post: any, tokens: string[], phrase: string) => {
  const summary = normalizeText(post.summarizedText);
  const english = normalizeText(post.textEn);
  const amharic = normalizeText(post.textAm);
  const source = normalizeText(post.channelSource);
  const category = normalizeText(post.category);

  const matches = (token: string) =>
    summary.includes(token) ||
    english.includes(token) ||
    amharic.includes(token) ||
    source.includes(token) ||
    category.includes(token);

  // every token has to appear somewhere, so "abiy addis" doesn't match
  // posts that only mention one of them
  if (!tokens.every(matches)) return 0;

  let score = 0;
  for (const token of tokens) {
    if (summary.includes(token)) score += 6;
    else if (source.includes(token) || category.includes(token)) score += 3;
    else score += 2;
  }

  if (phrase.length > 1 && summary.includes(phrase)) score += 8;

  return score;
};

export const searchPosts = async (rawQuery: string): Promise<any[]> => {
  const phrase = normalizeText(rawQuery).trim();
  if (!phrase) return [];

  const tokens = Array.from(new Set(phrase.split(/\s+/).filter(Boolean)));
  const corpus = await loadSearchCorpus();

  return corpus
    .filter((post) => scorePost(post, tokens, phrase) > 0)
    .sort((a, b) =>
      String(b.postedAt ?? "").localeCompare(String(a.postedAt ?? "")),
    );
};
