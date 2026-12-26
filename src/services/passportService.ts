import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  resolveNormalizedMilestoneType,
} from '../config/milestoneBadges';
import {
  DistanceUnit,
  PassportBadge,
  PassportStamp,
  SavedItinerary,
} from '../types/karvaan';
import { normalizePlaceId } from '../utils/passportUtils';
import { addTribePostDoc, updateItineraryDoc } from './firestoreService';

const STAMPS_CACHE_PREFIX = 'karvaan_stamps_cache_';
const BADGES_CACHE_PREFIX = 'karvaan_badges_cache_';
const QUEUE_PREFIX = 'karvaan_passport_queue_';
const PHOTO_CACHE_PREFIX = 'karvaan_stamp_photo_';
const PENDING_REVEALS_PREFIX = 'karvaan_pending_badge_reveals_';
const FIRST_UNLOCK_SEEN_PREFIX = 'karvaan_badge_first_unlock_seen_';
const SOUND_PREF_KEY = 'karvaan_badge_sound_enabled';
const HAPTICS_PREF_KEY = 'karvaan_badge_haptics_enabled';
const CAPTIONS_PREF_KEY = 'karvaan_badge_captions_enabled';
const DISTANCE_UNIT_PREF_KEY = 'karvaan_distance_unit';
const SKIP_REPEAT_PREF_KEY = 'karvaan_skip_repeat_badge_anim';

export interface PendingBadgeRevealItem {
  badge: PassportBadge;
  isCatchUp?: boolean;
}

export type OfflinePassportOp =
  | {
      id: string;
      type: 'upsert_stamp';
      payload: PassportStamp;
    }
  | {
      id: string;
      type: 'update_stamp_meta';
      stampId: string;
      patch: { note?: string; photo_url?: string };
    }
  | {
      id: string;
      type: 'create_badge';
      payload: PassportBadge;
    }
  | {
      id: string;
      type: 'update_badge_shared';
      badgeId: string;
      shared: boolean;
    }
  | {
      id: string;
      type: 'increment_place_stat';
      placeId: string;
      city: string;
    }
  | {
      id: string;
      type: 'update_itinerary';
      payload: SavedItinerary;
    }
  | {
      id: string;
      type: 'tribe_post';
      tribeId: string;
      user: { uid: string; displayName: string; photoURL?: string };
      text: string;
    };

export function loadCachedStamps(uid: string): PassportStamp[] {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(`${STAMPS_CACHE_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PassportStamp[]) : [];
  } catch {
    return [];
  }
}

export function saveCachedStamps(uid: string, stamps: PassportStamp[]): void {
  if (!uid) return;
  try {
    localStorage.setItem(`${STAMPS_CACHE_PREFIX}${uid}`, JSON.stringify(stamps));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedBadges(uid: string): PassportBadge[] {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(`${BADGES_CACHE_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PassportBadge[]) : [];
  } catch {
    return [];
  }
}

export function saveCachedBadges(uid: string, badges: PassportBadge[]): void {
  if (!uid) return;
  try {
    localStorage.setItem(`${BADGES_CACHE_PREFIX}${uid}`, JSON.stringify(badges));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPendingBadgeReveals(uid: string): PendingBadgeRevealItem[] {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(`${PENDING_REVEALS_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingBadgeRevealItem[]) : [];
  } catch {
    return [];
  }
}

export function savePendingBadgeReveals(
  uid: string,
  items: PendingBadgeRevealItem[]
): void {
  if (!uid) return;
  try {
    if (items.length === 0) {
      localStorage.removeItem(`${PENDING_REVEALS_PREFIX}${uid}`);
    } else {
      localStorage.setItem(`${PENDING_REVEALS_PREFIX}${uid}`, JSON.stringify(items));
    }
  } catch {
    // Ignore storage errors
  }
}

export function enqueuePendingBadgeReveals(
  uid: string,
  items: PendingBadgeRevealItem[]
): void {
  if (!uid || items.length === 0) return;
  const existing = loadPendingBadgeReveals(uid);
  const existingIds = new Set(existing.map((i) => i.badge.id));
  const merged = [
    ...existing,
    ...items.filter((i) => !existingIds.has(i.badge.id)),
  ].sort((a, b) => (a.badge.tier || 9) - (b.badge.tier || 9));
  savePendingBadgeReveals(uid, merged);
}

export function loadSoundEnabledPref(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_PREF_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function saveSoundEnabledPref(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

export function hasSeenTierUnlock(uid: string, tier: number): boolean {
  if (!uid) return false;
  try {
    return (
      localStorage.getItem(`${FIRST_UNLOCK_SEEN_PREFIX}${uid}_tier_${tier}`) ===
      'true'
    );
  } catch {
    return false;
  }
}

export function markSeenTierUnlock(uid: string, tier: number): void {
  if (!uid) return;
  try {
    localStorage.setItem(
      `${FIRST_UNLOCK_SEEN_PREFIX}${uid}_tier_${tier}`,
      'true'
    );
  } catch {
    // Ignore storage errors
  }
}

export function saveLocalStampPhoto(stampId: string, dataUrl: string): void {
  try {
    localStorage.setItem(`${PHOTO_CACHE_PREFIX}${stampId}`, dataUrl);
  } catch {
    // Ignore quota errors
  }
}

export function loadLocalStampPhoto(stampId: string): string | undefined {
  try {
    return localStorage.getItem(`${PHOTO_CACHE_PREFIX}${stampId}`) || undefined;
  } catch {
    return undefined;
  }
}

export function loadOfflineQueue(uid: string): OfflinePassportOp[] {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(`${QUEUE_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflinePassportOp[]) : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(uid: string, queue: OfflinePassportOp[]): void {
  if (!uid) return;
  try {
    localStorage.setItem(`${QUEUE_PREFIX}${uid}`, JSON.stringify(queue));
  } catch {
    // Ignore storage errors
  }
}

export function enqueueOfflineOp(uid: string, op: OfflinePassportOp): void {
  const existing = loadOfflineQueue(uid);
  const filtered = existing.filter((item) => item.id !== op.id);
  filtered.push(op);
  saveOfflineQueue(uid, filtered);
}

function isNetworkUnavailable(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  const msg =
    err instanceof Error
      ? err.message.toLowerCase()
      : String(err).toLowerCase();
  return (
    msg.includes('offline') ||
    msg.includes('unavailable') ||
    msg.includes('network') ||
    msg.includes('failed to fetch')
  );
}

function isNotFoundError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code).toLowerCase()
      : '';
  const msg =
    err instanceof Error
      ? err.message.toLowerCase()
      : String(err).toLowerCase();
  return code === 'not-found' || msg.includes('no document to update') || msg.includes('not-found');
}

function mergeStampsWithLocalQueue(
  uid: string,
  remote: PassportStamp[]
): PassportStamp[] {
  const queue = loadOfflineQueue(uid);
  const cached = loadCachedStamps(uid);
  const map = new Map<string, PassportStamp>();

  remote.forEach((s) => {
    const localPhoto = loadLocalStampPhoto(s.id);
    map.set(s.id, {
      ...s,
      photo_url: localPhoto || s.photo_url,
      synced: true,
    });
  });

  // Preserve unsynced local stamps
  cached.forEach((s) => {
    if (!map.has(s.id) && s.synced === false) {
      map.set(s.id, s);
    }
  });

  queue.forEach((op) => {
    if (op.type === 'upsert_stamp') {
      map.set(op.payload.id, { ...op.payload, synced: false });
    } else if (op.type === 'update_stamp_meta') {
      const target = map.get(op.stampId);
      if (target) {
        map.set(op.stampId, { ...target, ...op.patch, synced: false });
      }
    }
  });

  const merged = Array.from(map.values()).sort(
    (a, b) =>
      new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
  saveCachedStamps(uid, merged);
  return merged;
}

function mergeBadgesWithLocalQueue(
  uid: string,
  remote: PassportBadge[]
): PassportBadge[] {
  const queue = loadOfflineQueue(uid);
  const cached = loadCachedBadges(uid);
  const map = new Map<string, PassportBadge>();

  remote.forEach((b) => map.set(b.id, { ...b, synced: true }));
  cached.forEach((b) => {
    if (!map.has(b.id) && b.synced === false) {
      map.set(b.id, b);
    }
  });
  queue.forEach((op) => {
    if (op.type === 'create_badge') {
      map.set(op.payload.id, { ...op.payload, synced: false });
    }
  });

  const merged = Array.from(map.values()).sort(
    (a, b) =>
      new Date(b.unlocked_at).getTime() - new Date(a.unlocked_at).getTime()
  );
  saveCachedBadges(uid, merged);
  return merged;
}

export function subscribeUserStamps(
  uid: string,
  onData: (stamps: PassportStamp[]) => void,
  onError: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, 'stamps'),
    where('user_id', '==', uid),
    limit(150)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const remote: PassportStamp[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          user_id: String(data.user_id || uid),
          place_id: String(data.place_id || d.id),
          place_name: String(data.place_name || 'Travel Stop'),
          city: String(data.city || 'India'),
          timestamp: String(data.timestamp || new Date().toISOString()),
          verified: Boolean(data.verified),
          stamp_type:
            data.stamp_type === 'immigration' || data.stamp_type === 'retro'
              ? data.stamp_type
              : 'postmark',
          rarity: data.rarity === 'rare' ? 'rare' : 'common',
          rarity_title:
            typeof data.rarity_title === 'string' && data.rarity_title
              ? data.rarity_title
              : undefined,
          category:
            data.category === 'Food' ||
            data.category === 'Nature' ||
            data.category === 'Adventure' ||
            data.category === 'Nightlife'
              ? data.category
              : 'Culture',
          rotation: typeof data.rotation === 'number' ? data.rotation : 0,
          note: typeof data.note === 'string' ? data.note : undefined,
          photo_url:
            typeof data.photo_url === 'string' ? data.photo_url : undefined,
          status: data.status === 'skipped' ? 'skipped' : 'visited',
          itinerary_id:
            typeof data.itinerary_id === 'string'
              ? data.itinerary_id
              : undefined,
          day_number:
            typeof data.day_number === 'number' ? data.day_number : undefined,
          synced: true,
        };
      });
      onData(mergeStampsWithLocalQueue(uid, remote));
    },
    (error) => {
      console.error('Firestore listener error at stamps:', error);
      onError(error);
    }
  );
}

export function subscribeUserBadges(
  uid: string,
  onData: (badges: PassportBadge[]) => void,
  onError: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, 'badges'),
    where('user_id', '==', uid),
    limit(60)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const remote: PassportBadge[] = snapshot.docs
        .map((d): PassportBadge | null => {
          const data = d.data() as Record<string, unknown>;
          const rawType = String(data.badge_type || '');
          const rawTier = Number(data.tier);
          const rawThreshold =
            typeof data.threshold === 'number'
              ? data.threshold
              : typeof data.milestone_count === 'number'
                ? data.milestone_count
                : undefined;
          const normalized = resolveNormalizedMilestoneType(
            rawType,
            rawTier === 1 || rawTier === 2 || rawTier === 3 ? rawTier : undefined,
            rawThreshold
          );
          if (!normalized) {
            return null;
          }
          const badgeType = normalized.badgeType;
          const tier = normalized.tier;
          const defaultTitle =
            tier === 3
              ? 'LEGEND'
              : tier === 2
                ? 'RANGER'
                : tier === 1
                  ? 'WANDERER'
                  : 'Explorer';
          return {
            id: d.id,
            user_id: String(data.user_id || uid),
            badge_type: badgeType,
            title:
              badgeType === 'city_explorer'
                ? String(data.title || defaultTitle)
                : defaultTitle,
            tier,
            name: badgeType === 'city_explorer' ? undefined : defaultTitle,
            threshold:
              typeof data.threshold === 'number'
                ? data.threshold
                : tier === 3
                  ? 200
                  : tier === 2
                    ? 100
                    : tier === 1
                      ? 50
                      : undefined,
            city: typeof data.city === 'string' ? data.city : undefined,
            milestone_count:
              typeof data.milestone_count === 'number'
                ? data.milestone_count
                : undefined,
            unlocked_at: String(data.unlocked_at || new Date().toISOString()),
            serial_number:
              typeof data.serial_number === 'string'
                ? data.serial_number
                : undefined,
            shared:
              typeof data.shared === 'boolean' ? data.shared : undefined,
            synced: true,
          };
        })
        .filter((b): b is PassportBadge => b !== null);
      onData(mergeBadgesWithLocalQueue(uid, remote));
    },
    (error) => {
      console.error('Firestore listener error at badges:', error);
      onError(error);
    }
  );
}

async function writeStampDocToFirestore(stamp: PassportStamp): Promise<void> {
  const safeStampId = normalizePlaceId(stamp.id).slice(0, 128);
  const safePlaceId = normalizePlaceId(stamp.place_id).slice(0, 128);
  const ref = doc(db, 'stamps', safeStampId);
  const path = `stamps/${safeStampId}`;

  // Avoid writing large base64 images directly into Firestore; keep HTTPS URLs only
  const safeRemotePhoto =
    stamp.photo_url &&
    !stamp.photo_url.startsWith('data:') &&
    stamp.photo_url.length <= 500
      ? stamp.photo_url
      : undefined;

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      const payload: Record<string, unknown> = {
        user_id: stamp.user_id,
        place_id: safePlaceId,
        place_name: stamp.place_name.trim().slice(0, 120) || 'Travel Stop',
        city: stamp.city.trim().slice(0, 100) || 'India',
        timestamp: stamp.timestamp.slice(0, 64),
        verified: Boolean(stamp.verified),
        stamp_type: stamp.stamp_type,
        rarity: stamp.rarity,
        category: stamp.category,
        rotation: Math.max(-8, Math.min(8, Number(stamp.rotation) || 0)),
        status: stamp.status === 'skipped' ? 'skipped' : 'visited',
        createdAt: serverTimestamp(),
      };
      if (stamp.rarity_title) {
        payload.rarity_title = stamp.rarity_title.trim().slice(0, 80);
      }
      if (stamp.note?.trim()) {
        payload.note = stamp.note.trim().slice(0, 500);
      }
      if (safeRemotePhoto) {
        payload.photo_url = safeRemotePhoto;
      }
      if (stamp.itinerary_id) {
        payload.itinerary_id = stamp.itinerary_id.slice(0, 128);
      }
      if (typeof stamp.day_number === 'number') {
        payload.day_number = Math.max(
          1,
          Math.min(14, Math.round(stamp.day_number))
        );
      }
      await setDoc(ref, payload);
      return;
    }

    const existingData = existingSnap.data() as Record<string, unknown>;
    const updatePayload: Record<string, unknown> = {};
    if (stamp.note !== undefined) {
      updatePayload.note = stamp.note.trim().slice(0, 500);
    }
    if (safeRemotePhoto) {
      updatePayload.photo_url = safeRemotePhoto;
    }
    if (
      existingData.status === 'skipped' &&
      (stamp.status || 'visited') === 'visited'
    ) {
      updatePayload.status = 'visited';
      updatePayload.timestamp = stamp.timestamp.slice(0, 64);
      updatePayload.verified = Boolean(stamp.verified);
      updatePayload.rarity = stamp.rarity;
      if (stamp.rarity_title) {
        updatePayload.rarity_title = stamp.rarity_title.trim().slice(0, 80);
      }
    }
    if (Object.keys(updatePayload).length > 0) {
      await updateDoc(ref, updatePayload);
    }
  } catch (error) {
    if (isNetworkUnavailable(error)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertStampWithOfflineSupport(
  uid: string,
  stamp: PassportStamp
): Promise<boolean> {
  if (stamp.photo_url?.startsWith('data:')) {
    saveLocalStampPhoto(stamp.id, stamp.photo_url);
  }

  const cached = loadCachedStamps(uid).filter((s) => s.id !== stamp.id);
  const optimistic: PassportStamp = { ...stamp, synced: false };
  saveCachedStamps(uid, [optimistic, ...cached]);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueueOfflineOp(uid, {
      id: `stamp_${stamp.id}`,
      type: 'upsert_stamp',
      payload: optimistic,
    });
    return false;
  }

  try {
    await writeStampDocToFirestore(stamp);
    const updated = loadCachedStamps(uid).map((s) =>
      s.id === stamp.id ? { ...s, synced: true } : s
    );
    saveCachedStamps(uid, updated);
    return true;
  } catch (err) {
    if (isNetworkUnavailable(err)) {
      enqueueOfflineOp(uid, {
        id: `stamp_${stamp.id}`,
        type: 'upsert_stamp',
        payload: optimistic,
      });
      return false;
    }
    throw err;
  }
}

export async function updateStampMetaWithOfflineSupport(
  uid: string,
  stampId: string,
  patch: { note?: string; photo_url?: string }
): Promise<boolean> {
  if (patch.photo_url?.startsWith('data:')) {
    saveLocalStampPhoto(stampId, patch.photo_url);
  }

  const cached = loadCachedStamps(uid).map((s) =>
    s.id === stampId ? { ...s, ...patch } : s
  );
  saveCachedStamps(uid, cached);

  const safeRemotePhoto =
    patch.photo_url &&
    !patch.photo_url.startsWith('data:') &&
    patch.photo_url.length <= 500
      ? patch.photo_url
      : undefined;

  const remotePatch: Record<string, unknown> = {};
  if (patch.note !== undefined) {
    remotePatch.note = patch.note.trim().slice(0, 500);
  }
  if (safeRemotePhoto) {
    remotePatch.photo_url = safeRemotePhoto;
  }

  if (Object.keys(remotePatch).length === 0) {
    return true;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    saveCachedStamps(
      uid,
      cached.map((s) => (s.id === stampId ? { ...s, synced: false } : s))
    );
    enqueueOfflineOp(uid, {
      id: `meta_${stampId}`,
      type: 'update_stamp_meta',
      stampId,
      patch,
    });
    return false;
  }

  try {
    await updateDoc(doc(db, 'stamps', normalizePlaceId(stampId)), remotePatch);
    return true;
  } catch (err) {
    if (isNetworkUnavailable(err) || isNotFoundError(err)) {
      saveCachedStamps(
        uid,
        cached.map((s) => (s.id === stampId ? { ...s, synced: false } : s))
      );
      enqueueOfflineOp(uid, {
        id: `meta_${stampId}`,
        type: 'update_stamp_meta',
        stampId,
        patch,
      });
      return false;
    }
    console.error('Failed to update stamp meta:', err);
    return false;
  }
}

async function writeBadgeDocToFirestore(badge: PassportBadge): Promise<void> {
  const safeId = normalizePlaceId(badge.id).slice(0, 128);
  const ref = doc(db, 'badges', safeId);
  const path = `badges/${safeId}`;
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) return;
    const payload: Record<string, unknown> = {
      user_id: badge.user_id,
      badge_type: badge.badge_type,
      title: badge.title.trim().slice(0, 100),
      unlocked_at: badge.unlocked_at.slice(0, 64),
      createdAt: serverTimestamp(),
    };
    if (badge.tier === 1 || badge.tier === 2 || badge.tier === 3) {
      payload.tier = badge.tier;
    }
    if (badge.name) {
      payload.name = badge.name.trim().slice(0, 40);
    }
    if (typeof badge.threshold === 'number') {
      payload.threshold = badge.threshold;
    }
    if (badge.city) {
      payload.city = badge.city.trim().slice(0, 100);
    }
    if (typeof badge.milestone_count === 'number') {
      payload.milestone_count = badge.milestone_count;
    }
    if (badge.serial_number) {
      payload.serial_number = badge.serial_number.trim().slice(0, 32);
    }
    if (typeof badge.shared === 'boolean') {
      payload.shared = badge.shared;
    }
    await setDoc(ref, payload);
  } catch (error) {
    if (isNetworkUnavailable(error)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createBadgeWithOfflineSupport(
  uid: string,
  badge: PassportBadge
): Promise<boolean> {
  const cached = loadCachedBadges(uid).filter((b) => b.id !== badge.id);
  const optimistic: PassportBadge = { ...badge, synced: false };
  saveCachedBadges(uid, [optimistic, ...cached]);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueueOfflineOp(uid, {
      id: `badge_${badge.id}`,
      type: 'create_badge',
      payload: optimistic,
    });
    return false;
  }

  try {
    await writeBadgeDocToFirestore(badge);
    const updated = loadCachedBadges(uid).map((b) =>
      b.id === badge.id ? { ...b, synced: true } : b
    );
    saveCachedBadges(uid, updated);
    return true;
  } catch (err) {
    if (isNetworkUnavailable(err)) {
      enqueueOfflineOp(uid, {
        id: `badge_${badge.id}`,
        type: 'create_badge',
        payload: optimistic,
      });
      return false;
    }
    throw err;
  }
}

export async function markBadgeSharedWithOfflineSupport(
  uid: string,
  badgeId: string
): Promise<boolean> {
  const cached = loadCachedBadges(uid).map((b) =>
    b.id === badgeId ? { ...b, shared: true } : b
  );
  saveCachedBadges(uid, cached);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueueOfflineOp(uid, {
      id: `badge_shared_${badgeId}`,
      type: 'update_badge_shared',
      badgeId,
      shared: true,
    });
    return false;
  }

  try {
    await updateDoc(doc(db, 'badges', normalizePlaceId(badgeId)), {
      shared: true,
    });
    return true;
  } catch (err) {
    if (isNetworkUnavailable(err) || isNotFoundError(err)) {
      enqueueOfflineOp(uid, {
        id: `badge_shared_${badgeId}`,
        type: 'update_badge_shared',
        badgeId,
        shared: true,
      });
      return false;
    }
    console.error('Failed to update badge shared status:', err);
    return false;
  }
}

export async function incrementPlaceStampStatWithOfflineSupport(
  uid: string,
  placeId: string,
  city: string
): Promise<void> {
  const safePlaceId = normalizePlaceId(placeId);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueueOfflineOp(uid, {
      id: `stat_${safePlaceId}_${Date.now()}`,
      type: 'increment_place_stat',
      placeId: safePlaceId,
      city,
    });
    return;
  }

  try {
    const statRef = doc(db, 'placeStats', safePlaceId);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(statRef);
      if (!snap.exists()) {
        tx.set(statRef, {
          place_id: safePlaceId,
          city: city.trim().slice(0, 100) || 'India',
          totalStamps: 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        const current = Number(snap.data()?.totalStamps) || 0;
        tx.update(statRef, {
          totalStamps: current + 1,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    if (isNetworkUnavailable(err)) {
      enqueueOfflineOp(uid, {
        id: `stat_${safePlaceId}_${Date.now()}`,
        type: 'increment_place_stat',
        placeId: safePlaceId,
        city,
      });
    }
  }
}

export async function fetchPlaceStampStatsBatch(
  placeIds: string[]
): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return result;
  }
  const unique = Array.from(new Set(placeIds.map(normalizePlaceId))).slice(
    0,
    18
  );
  await Promise.all(
    unique.map(async (pid) => {
      try {
        const snap = await getDoc(doc(db, 'placeStats', pid));
        if (snap.exists()) {
          const val = Number(snap.data()?.totalStamps);
          if (Number.isFinite(val) && val > 0) {
            result[pid] = val;
          }
        }
      } catch {
        // Non-blocking lookup
      }
    })
  );
  return result;
}

export async function flushPassportOfflineQueue(
  uid: string
): Promise<{ syncedCount: number; remainingCount: number }> {
  if (!uid || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return { syncedCount: 0, remainingCount: loadOfflineQueue(uid).length };
  }

  const queue = loadOfflineQueue(uid);
  if (queue.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  const remaining: OfflinePassportOp[] = [];
  const succeededStampIds = new Set<string>();
  const succeededBadgeIds = new Set<string>();
  let syncedCount = 0;

  for (const op of queue) {
    try {
      if (op.type === 'upsert_stamp') {
        await writeStampDocToFirestore(op.payload);
        succeededStampIds.add(op.payload.id);
      } else if (op.type === 'update_stamp_meta') {
        const safeRemotePhoto =
          op.patch.photo_url &&
          !op.patch.photo_url.startsWith('data:') &&
          op.patch.photo_url.length <= 500
            ? op.patch.photo_url
            : undefined;
        const remotePatch: Record<string, unknown> = {};
        if (op.patch.note !== undefined) {
          remotePatch.note = op.patch.note.trim().slice(0, 500);
        }
        if (safeRemotePhoto) {
          remotePatch.photo_url = safeRemotePhoto;
        }
        if (Object.keys(remotePatch).length > 0) {
          await updateDoc(
            doc(db, 'stamps', normalizePlaceId(op.stampId)),
            remotePatch
          );
        }
        succeededStampIds.add(op.stampId);
      } else if (op.type === 'create_badge') {
        await writeBadgeDocToFirestore(op.payload);
        succeededBadgeIds.add(op.payload.id);
      } else if (op.type === 'update_badge_shared') {
        await updateDoc(doc(db, 'badges', normalizePlaceId(op.badgeId)), {
          shared: op.shared,
        });
        succeededBadgeIds.add(op.badgeId);
      } else if (op.type === 'increment_place_stat') {
        await incrementPlaceStampStatWithOfflineSupport(
          uid,
          op.placeId,
          op.city
        );
      } else if (op.type === 'update_itinerary') {
        await updateItineraryDoc(op.payload);
      } else if (op.type === 'tribe_post') {
        await addTribePostDoc(op.tribeId, op.user, op.text);
      }
      syncedCount += 1;
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: unknown }).code === 'CONCURRENT_CONFLICT'
      ) {
        // Do not overwrite newer cloud edits silently on offline replay
        continue;
      }
      remaining.push(op);
    }
  }

  saveOfflineQueue(uid, remaining);

  const remainingStampIds = new Set<string>();
  const remainingBadgeIds = new Set<string>();
  remaining.forEach((op) => {
    if (op.type === 'upsert_stamp') {
      remainingStampIds.add(op.payload.id);
    } else if (op.type === 'update_stamp_meta') {
      remainingStampIds.add(op.stampId);
    } else if (op.type === 'create_badge') {
      remainingBadgeIds.add(op.payload.id);
    } else if (op.type === 'update_badge_shared') {
      remainingBadgeIds.add(op.badgeId);
    }
  });

  if (syncedCount > 0 || remaining.length > 0) {
    saveCachedStamps(
      uid,
      loadCachedStamps(uid).map((s) =>
        remainingStampIds.has(s.id)
          ? { ...s, synced: false }
          : succeededStampIds.has(s.id)
            ? { ...s, synced: true }
            : s
      )
    );
    saveCachedBadges(
      uid,
      loadCachedBadges(uid).map((b) =>
        remainingBadgeIds.has(b.id)
          ? { ...b, synced: false }
          : succeededBadgeIds.has(b.id)
            ? { ...b, synced: true }
            : b
      )
    );
  }

  return { syncedCount, remainingCount: remaining.length };
}

export function loadBadgeHapticsEnabled(): boolean {
  try {
    return localStorage.getItem(HAPTICS_PREF_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function saveBadgeHapticsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(HAPTICS_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function loadBadgeCaptionsEnabled(): boolean {
  try {
    return localStorage.getItem(CAPTIONS_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveBadgeCaptionsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(CAPTIONS_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function loadDistanceUnit(): DistanceUnit {
  try {
    return localStorage.getItem(DISTANCE_UNIT_PREF_KEY) === 'mi' ? 'mi' : 'km';
  } catch {
    return 'km';
  }
}

export function saveDistanceUnit(unit: DistanceUnit): void {
  try {
    localStorage.setItem(DISTANCE_UNIT_PREF_KEY, unit);
  } catch {
    // Ignore storage errors
  }
}

export function loadSkipRepeatBadgeAnimations(): boolean {
  try {
    return localStorage.getItem(SKIP_REPEAT_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveSkipRepeatBadgeAnimations(enabled: boolean): void {
  try {
    localStorage.setItem(SKIP_REPEAT_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}
