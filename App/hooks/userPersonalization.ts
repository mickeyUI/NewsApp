import AsyncStorage from "@react-native-async-storage/async-storage";
import { doc, getDoc, setDoc } from "@react-native-firebase/firestore";
import { auth, db } from "../config/firebaseConfig";

const AFFINITY_KEY = "userAffinity";
const LANGUAGE_KEY = "preferredLanguage";

const HALF_LIFE_DAYS = 14;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MIN_ABS_WEIGHT = 0.05;
const MIN_WEIGHT = -3;
const MAX_WEIGHT = 40;

const BUCKET_LIMITS = {
  categories: 15,
  sources: 25,
  topics: 40,
  entities: 40,
  scopes: 5,
  contentTypes: 8,
} as const;

// Throttled Firestore sync settings
const SYNC_MIN_INTERVAL_MS = 5 * 60 * 1000;
const SYNC_EVENT_THRESHOLD = 10;
const SYNC_DEBOUNCE_MS = 30 * 1000;

export type AffinityEntry = {
  v: number;
  t: number;
};

export type AffinityBucket = Record<string, AffinityEntry>;

export type AffinityMap = {
  categories: AffinityBucket;
  sources: AffinityBucket;
  topics: AffinityBucket;
  entities: AffinityBucket;
  scopes: AffinityBucket;
  contentTypes: AffinityBucket;
  version: 2;
  updatedAt: number;
};

type BucketKey = keyof typeof BUCKET_LIMITS;

let cachedAffinity: AffinityMap | null = null;
let cachedLanguage: "am" | "en" | null | undefined = undefined;
let dirtyEvents = 0;
let lastSyncAt = 0;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let hydratedUid: string | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

const createEmptyAffinity = (now = Date.now()): AffinityMap => ({
  categories: {},
  sources: {},
  topics: {},
  entities: {},
  scopes: {},
  contentTypes: {},
  version: 2,
  updatedAt: now,
});

export const normalizeSlug = (value: unknown): string => {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
};

const normalizeKey = (value: unknown): string =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

const extractSourceKey = (post: any): string =>
  normalizeKey(
    post?.channelSource && post.channelSource !== "unknown"
      ? post.channelSource
      : post?.channelUsername,
  );

const extractSlugList = (value: unknown, maxItems: number): string[] => {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const slug = normalizeSlug(item);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
    if (out.length >= maxItems) break;
  }
  return out;
};

export const getDecayedEntryValue = (
  entry: AffinityEntry | undefined,
  now = Date.now(),
): number => {
  if (!entry || !Number.isFinite(entry.v)) return 0;
  const ageDays = Math.max(0, (now - (entry.t || now)) / MS_PER_DAY);
  return entry.v * Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
};

/**
 * Smoothly maps a decayed affinity weight into (-1, 1) with confidence
 * dampening so a single interaction never saturates the score.
 */
export const computeConfidenceScore = (
  value: number,
  smoothingK = 3,
): number => {
  if (!Number.isFinite(value) || value === 0) return 0;
  return value / (Math.abs(value) + smoothingK);
};

export const scoreAffinityBucket = (
  bucket: AffinityBucket | undefined,
  key: string,
  smoothingK = 3,
  now = Date.now(),
): number => {
  if (!bucket || !key) return 0;
  const decayed = getDecayedEntryValue(bucket[key], now);
  return computeConfidenceScore(decayed, smoothingK);
};

const normalizeBucket = (
  raw: unknown,
  maxItems: number,
  now: number,
): AffinityBucket => {
  if (!raw || typeof raw !== "object") return {};
  const entries: [string, AffinityEntry][] = [];

  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = key.trim().toLowerCase();
    if (!cleanKey) continue;

    let entry: AffinityEntry | null = null;
    if (typeof val === "number" && Number.isFinite(val)) {
      // Legacy v1 migration
      entry = { v: val, t: now };
    } else if (
      val &&
      typeof val === "object" &&
      typeof (val as any).v === "number" &&
      Number.isFinite((val as any).v)
    ) {
      const t =
        typeof (val as any).t === "number" && Number.isFinite((val as any).t)
          ? (val as any).t
          : now;
      entry = { v: (val as any).v, t };
    }

    if (!entry) continue;
    const decayed = getDecayedEntryValue(entry, now);
    if (Math.abs(decayed) < MIN_ABS_WEIGHT) continue;
    entries.push([
      cleanKey,
      {
        v: Math.max(MIN_WEIGHT, Math.min(MAX_WEIGHT, Number(decayed.toFixed(4)))),
        t: now,
      },
    ]);
  }

  entries.sort((a, b) => Math.abs(b[1].v) - Math.abs(a[1].v));

  const next: AffinityBucket = {};
  for (const [k, v] of entries.slice(0, maxItems)) {
    next[k] = v;
  }
  return next;
};

const parseAffinity = (raw: unknown, now = Date.now()): AffinityMap => {
  if (!raw || typeof raw !== "object") return createEmptyAffinity(now);
  const obj = raw as Record<string, unknown>;
  const updatedAt =
    typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt)
      ? obj.updatedAt
      : now;

  return {
    categories: normalizeBucket(obj.categories, BUCKET_LIMITS.categories, now),
    sources: normalizeBucket(obj.sources, BUCKET_LIMITS.sources, now),
    topics: normalizeBucket(obj.topics, BUCKET_LIMITS.topics, now),
    entities: normalizeBucket(obj.entities, BUCKET_LIMITS.entities, now),
    scopes: normalizeBucket(obj.scopes, BUCKET_LIMITS.scopes, now),
    contentTypes: normalizeBucket(
      obj.contentTypes,
      BUCKET_LIMITS.contentTypes,
      now,
    ),
    version: 2,
    updatedAt,
  };
};

const clampWeight = (value: number): number =>
  Math.max(MIN_WEIGHT, Math.min(MAX_WEIGHT, Number(value.toFixed(4))));

const applyDeltaToBucket = (
  bucket: AffinityBucket,
  key: string,
  delta: number,
  maxItems: number,
  now: number,
): void => {
  if (!key || !Number.isFinite(delta) || delta === 0) return;
  const currentDecayed = getDecayedEntryValue(bucket[key], now);
  const nextVal = clampWeight(currentDecayed + delta);

  if (Math.abs(nextVal) < MIN_ABS_WEIGHT) {
    delete bucket[key];
    return;
  }

  bucket[key] = { v: nextVal, t: now };

  const keys = Object.keys(bucket);
  if (keys.length > maxItems) {
    keys.sort(
      (a, b) =>
        Math.abs(getDecayedEntryValue(bucket[b], now)) -
        Math.abs(getDecayedEntryValue(bucket[a], now)),
    );
    for (const dropKey of keys.slice(maxItems)) {
      delete bucket[dropKey];
    }
  }
};

const schedulePersist = () => {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    if (!cachedAffinity) return;
    void AsyncStorage.setItem(
      AFFINITY_KEY,
      JSON.stringify(cachedAffinity),
    ).catch((error) => {
      console.warn("Couldn't persist user affinity:", error);
    });
  }, 500);
};

const scheduleRemoteSync = () => {
  dirtyEvents += 1;
  if (syncTimer) return;

  const sinceLast = Date.now() - lastSyncAt;
  const delay =
    dirtyEvents >= SYNC_EVENT_THRESHOLD && sinceLast >= SYNC_MIN_INTERVAL_MS
      ? 2000
      : Math.max(SYNC_DEBOUNCE_MS, SYNC_MIN_INTERVAL_MS - sinceLast);

  syncTimer = setTimeout(() => {
    syncTimer = null;
    void flushInterestProfileSync();
  }, Math.max(2000, delay));
};

export const flushInterestProfileSync = async (
  options: { force?: boolean } = {},
): Promise<void> => {
  const { force = false } = options;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }

  if (dirtyEvents === 0 && !force) return;

  const user = auth.currentUser;
  if (!user) return;

  const now = Date.now();
  if (!force && lastSyncAt > 0 && now - lastSyncAt < SYNC_MIN_INTERVAL_MS) {
    return;
  }

  const snapshot = cachedAffinity ?? (await getAffinitySnapshot());
  const compact = parseAffinity(snapshot, now);
  cachedAffinity = compact;

  try {
    await setDoc(
      doc(db, "users", user.uid),
      {
        interestProfile: compact,
      },
      { merge: true },
    );
    dirtyEvents = 0;
    lastSyncAt = now;
  } catch (error) {
    // Keep dirtyEvents > 0 so we retry on the next opportunity
    console.warn("Couldn't sync interest profile:", error);
  }
};

export const hydrateInterestProfileFromRemote = async (
  uid?: string | null,
): Promise<void> => {
  const targetUid = uid ?? auth.currentUser?.uid ?? null;
  if (!targetUid || hydratedUid === targetUid) return;
  hydratedUid = targetUid;

  try {
    const [local, userDoc] = await Promise.all([
      getAffinitySnapshot(),
      getDoc(doc(db, "users", targetUid)),
    ]);

    if (!userDoc.exists()) return;
    const remoteRaw = userDoc.data()?.interestProfile;
    if (!remoteRaw || typeof remoteRaw !== "object") return;

    const now = Date.now();
    const remote = parseAffinity(remoteRaw, now);
    const merged = createEmptyAffinity(now);
    const bucketKeys: BucketKey[] = [
      "categories",
      "sources",
      "topics",
      "entities",
      "scopes",
      "contentTypes",
    ];

    for (const bucketKey of bucketKeys) {
      const localBucket = local[bucketKey];
      const remoteBucket = remote[bucketKey];
      const allKeys = new Set([
        ...Object.keys(localBucket),
        ...Object.keys(remoteBucket),
      ]);
      const combined: AffinityBucket = {};
      for (const k of allKeys) {
        const lVal = getDecayedEntryValue(localBucket[k], now);
        const rVal = getDecayedEntryValue(remoteBucket[k], now);
        const lTime = localBucket[k]?.t ?? 0;
        const rTime = remoteBucket[k]?.t ?? 0;
        const chosen =
          Math.abs(lVal) > 0 && Math.abs(rVal) > 0
            ? lTime >= rTime
              ? lVal
              : rVal
            : lVal || rVal;
        if (Math.abs(chosen) >= MIN_ABS_WEIGHT) {
          combined[k] = {
            v: clampWeight(chosen),
            t: Math.max(lTime, rTime, now),
          };
        }
      }
      merged[bucketKey] = normalizeBucket(
        combined,
        BUCKET_LIMITS[bucketKey],
        now,
      );
    }

    merged.updatedAt = Math.max(local.updatedAt || 0, remote.updatedAt || 0, now);
    cachedAffinity = merged;
    await AsyncStorage.setItem(AFFINITY_KEY, JSON.stringify(merged));
  } catch (error) {
    hydratedUid = null;
    console.warn("Couldn't hydrate remote interest profile:", error);
  }
};

export const getAffinitySnapshot = async (): Promise<AffinityMap> => {
  if (cachedAffinity) return cachedAffinity;

  try {
    const raw = await AsyncStorage.getItem(AFFINITY_KEY);
    if (!raw) {
      cachedAffinity = createEmptyAffinity();
      return cachedAffinity;
    }
    const parsed = JSON.parse(raw);
    cachedAffinity = parseAffinity(parsed);
    return cachedAffinity;
  } catch (error) {
    console.warn("Couldn't read user affinity:", error);
    cachedAffinity = createEmptyAffinity();
    return cachedAffinity;
  }
};

export const recordPostEngagement = async (
  post: any,
  weight: number,
): Promise<void> => {
  if (!post || !Number.isFinite(weight) || weight === 0) return;

  try {
    const now = Date.now();
    const current = await getAffinitySnapshot();

    const catKey = normalizeKey(post.category);
    if (catKey) {
      applyDeltaToBucket(
        current.categories,
        catKey,
        weight,
        BUCKET_LIMITS.categories,
        now,
      );
    }

    const srcKey = extractSourceKey(post);
    if (srcKey) {
      applyDeltaToBucket(
        current.sources,
        srcKey,
        weight * 0.9,
        BUCKET_LIMITS.sources,
        now,
      );
    }

    const topics = extractSlugList(post.topics, 4);
    for (const topic of topics) {
      applyDeltaToBucket(
        current.topics,
        topic,
        weight,
        BUCKET_LIMITS.topics,
        now,
      );
    }

    const entities = extractSlugList(post.entities, 5);
    for (const entity of entities) {
      applyDeltaToBucket(
        current.entities,
        entity,
        weight * 0.9,
        BUCKET_LIMITS.entities,
        now,
      );
    }

    const scopeKey = normalizeSlug(post.scope);
    if (
      scopeKey === "local" ||
      scopeKey === "regional" ||
      scopeKey === "international"
    ) {
      applyDeltaToBucket(
        current.scopes,
        scopeKey,
        weight * 0.6,
        BUCKET_LIMITS.scopes,
        now,
      );
    }

    const typeKey = normalizeSlug(post.contentType);
    if (
      typeKey === "breaking" ||
      typeKey === "update" ||
      typeKey === "analysis" ||
      typeKey === "announcement" ||
      typeKey === "result"
    ) {
      applyDeltaToBucket(
        current.contentTypes,
        typeKey,
        weight * 0.5,
        BUCKET_LIMITS.contentTypes,
        now,
      );
    }

    current.updatedAt = now;
    cachedAffinity = current;
    schedulePersist();
    scheduleRemoteSync();
  } catch (error) {
    console.warn("Couldn't record engagement:", error);
  }
};

/**
 * Converts dwell time and scroll depth into a lightweight engagement delta.
 * Quick bounces return 0 so accidental taps don't distort the profile.
 */
export const recordPostDwellEngagement = async (
  post: any,
  dwellMs: number,
  maxScrollRatio: number,
): Promise<void> => {
  if (!post || !Number.isFinite(dwellMs) || dwellMs < 3500) return;

  const scroll = Number.isFinite(maxScrollRatio)
    ? Math.max(0, Math.min(1, maxScrollRatio))
    : 0;

  let weight = 0;
  if (dwellMs >= 30000 && scroll >= 0.7) {
    weight = 2.0;
  } else if (dwellMs >= 12000 || scroll >= 0.55) {
    weight = 1.2;
  } else if (dwellMs >= 3500) {
    weight = 0.5;
  }

  if (weight > 0) {
    await recordPostEngagement(post, weight);
  }
};

/**
 * Very gentle negative signal when a card is visibly shown on Home without
 * being opened.
 */
export const recordImpressionSkip = async (post: any): Promise<void> => {
  if (!post) return;
  try {
    const now = Date.now();
    const current = await getAffinitySnapshot();

    const catKey = normalizeKey(post.category);
    if (catKey) {
      applyDeltaToBucket(
        current.categories,
        catKey,
        -0.06,
        BUCKET_LIMITS.categories,
        now,
      );
    }

    const srcKey = extractSourceKey(post);
    if (srcKey) {
      applyDeltaToBucket(
        current.sources,
        srcKey,
        -0.04,
        BUCKET_LIMITS.sources,
        now,
      );
    }

    const topics = extractSlugList(post.topics, 4);
    for (const topic of topics) {
      applyDeltaToBucket(
        current.topics,
        topic,
        -0.04,
        BUCKET_LIMITS.topics,
        now,
      );
    }

    current.updatedAt = now;
    cachedAffinity = current;
    schedulePersist();
    scheduleRemoteSync();
  } catch (error) {
    console.warn("Couldn't record impression skip:", error);
  }
};

/**
 * Light positive signal when the user explicitly browses a category tab in Search.
 */
export const recordCategoryBrowse = async (category: string): Promise<void> => {
  const catKey = normalizeKey(category);
  if (!catKey || catKey === "all") return;

  try {
    const now = Date.now();
    const current = await getAffinitySnapshot();
    applyDeltaToBucket(
      current.categories,
      catKey,
      0.35,
      BUCKET_LIMITS.categories,
      now,
    );
    current.updatedAt = now;
    cachedAffinity = current;
    schedulePersist();
    scheduleRemoteSync();
  } catch (error) {
    console.warn("Couldn't record category browse:", error);
  }
};

/**
 * Feeds structured metadata (category, topics, entities) from the top search
 * matches lightly into the user's interest profile.
 */
export const recordSearchIntent = async (
  matchedPosts: any[],
): Promise<void> => {
  if (!Array.isArray(matchedPosts) || matchedPosts.length === 0) return;

  try {
    const now = Date.now();
    const current = await getAffinitySnapshot();
    const topHits = matchedPosts.slice(0, 5);
    const seenCats = new Set<string>();
    const seenTopics = new Set<string>();
    const seenEntities = new Set<string>();

    for (const post of topHits) {
      const catKey = normalizeKey(post?.category);
      if (catKey && !seenCats.has(catKey)) {
        seenCats.add(catKey);
        applyDeltaToBucket(
          current.categories,
          catKey,
          0.2,
          BUCKET_LIMITS.categories,
          now,
        );
      }

      for (const topic of extractSlugList(post?.topics, 4)) {
        if (seenTopics.has(topic)) continue;
        seenTopics.add(topic);
        applyDeltaToBucket(
          current.topics,
          topic,
          0.25,
          BUCKET_LIMITS.topics,
          now,
        );
      }

      for (const entity of extractSlugList(post?.entities, 5)) {
        if (seenEntities.has(entity)) continue;
        seenEntities.add(entity);
        applyDeltaToBucket(
          current.entities,
          entity,
          0.25,
          BUCKET_LIMITS.entities,
          now,
        );
      }
    }

    current.updatedAt = now;
    cachedAffinity = current;
    schedulePersist();
    scheduleRemoteSync();
  } catch (error) {
    console.warn("Couldn't record search intent:", error);
  }
};

export const getCachedPreferredLanguage = (): "am" | "en" | null =>
  cachedLanguage ?? null;

export const getPreferredLanguage = async (): Promise<"am" | "en" | null> => {
  if (cachedLanguage !== undefined) return cachedLanguage;

  try {
    const stored = await AsyncStorage.getItem(LANGUAGE_KEY);
    cachedLanguage = stored === "en" || stored === "am" ? stored : null;
    return cachedLanguage;
  } catch (error) {
    console.warn("Couldn't read preferred language:", error);
    cachedLanguage = null;
    return null;
  }
};

export const setPreferredLanguage = async (
  lang: "am" | "en",
): Promise<void> => {
  cachedLanguage = lang;
  try {
    await AsyncStorage.setItem(LANGUAGE_KEY, lang);
  } catch (error) {
    console.warn("Couldn't save preferred language:", error);
  }
};

export const clearLocalPersonalization = async (): Promise<void> => {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  dirtyEvents = 0;
  lastSyncAt = 0;
  hydratedUid = null;
  cachedAffinity = createEmptyAffinity();
  cachedLanguage = null;
  try {
    await AsyncStorage.multiRemove([AFFINITY_KEY, LANGUAGE_KEY]);
  } catch (error) {
    console.warn("Couldn't clear local personalization:", error);
  }
};
