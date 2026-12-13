import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  getFirestore,
  doc,
  updateDoc,
  increment,
  getDocs,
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
// query can't be served the promise can stay pending forever. Every read that
// gates a screen goes through this so the UI can fall back to an error state.
const READ_TIMEOUT_MS = 15000;

const withTimeout = <T,>(promise: Promise<T>, message: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), READ_TIMEOUT_MS);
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

// const db = getFirestore();
export let lastDoc: any = null;
// asyncStorage operations
export const addToStorage = async (
  ReadOrView: string,
  id: string,
): Promise<void> => {
  const lst_ids = await getFromStorage(ReadOrView);
  lst_ids.push(id);
  await AsyncStorage.setItem(ReadOrView, JSON.stringify(lst_ids));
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
  await updateDoc(docRef, {
    read: increment(1),
  });
  console.log("Read increamented");
};

export const incrementViewsForPosts = async (posts: any[]) => {
  for (const post of posts) {
    await incrementUniqueView(post.id);
  }
};

export const incrementUniqueView = async (id: string) => {
  const viewedIds = await getFromStorage("viewIds");
  if (viewedIds.includes(id)) {
    return;
  }
  await addToStorage("viewIds", id);
  const docRef = doc(db, "posts", id);
  await updateDoc(docRef, {
    views: increment(1),
  });
  console.log("View incremented");
};

// FYP curation operations
const scoredList = [];

let preferredCategories: string[] = [];
const getPreferredCategeory = async () => {
  const user = auth.currentUser;
  if (!user) {
    console.log("No user found");
    return;
  }
  try {
    const userDoc = await getDoc(doc(db, "users", user.uid));
    if (!userDoc.exists()) {
      console.log("User document does not exist");
      return;
    }

    const data = await userDoc.data();
    preferredCategories = data?.preferences ?? [];
  } catch (error) {
    console.error("Error fetching preferred categories:", error);
    return [];
  }
};
getPreferredCategeory();

const computeScore = async (post: any) => {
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
};

// batches of 50, so this caps a single call at 300 documents
const FEED_MAX_PAGES = 6;

export const pullFeed = async (
  targetCount: number = 30,
  options: PullFeedOptions = {},
) => {
  const { reset = false, ignoreViewed = false } = options;

  if (reset) {
    lastDoc = null;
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

    const querySnapshot = await withTimeout(
      getDocs(q),
      "Timed out loading the feed.",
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
        score: await computeScore(data),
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
      const querySnapshot = await withTimeout(
        getDocs(buildCorpusQuery(cursor)),
        "Timed out loading the search library.",
      );

      if (querySnapshot.empty) break;

      posts.push(
        ...querySnapshot.docs.map((snapshotDoc) => ({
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
export const loadLatestPosts = async (count = 12): Promise<any[]> => {
  const q = query(
    collection(db, "posts"),
    where("published", "==", true),
    orderBy("postedAt", "desc"),
    limit(count),
  );

  const querySnapshot = await withTimeout(
    getDocs(q),
    "Timed out loading the latest news.",
  );

  return querySnapshot.docs.map((snapshotDoc) => ({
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
