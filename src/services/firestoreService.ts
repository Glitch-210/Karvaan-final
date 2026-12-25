import { User } from 'firebase/auth';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  enableNetwork,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  ArchetypeDistributionStats,
  ArchetypeName,
  AxisScores,
  BudgetTier,
  ChecklistItem,
  FirestoreTribe,
  FirestoreUserProfile,
  ItineraryDay,
  SavedDestinationRecord,
  SavedItinerary,
  TribePost,
  VibeQuizResult,
} from '../types/karvaan';
import {
  TribeExpense,
  TribeExpenseCategory,
  TribePoll,
} from '../utils/tribePlanningUtils';

const ARCHETYPE_KEYS: ArchetypeName[] = [
  'Culture Cartographer',
  'Solitude Seeker',
  'Adrenaline Nomad',
  'Slow Wanderer',
  'Social Explorer',
  'Luxury Escapist',
  'Flavour Pilgrim',
  'Surprise Me',
];

function normalizeArchetypeCounts(
  raw?: Record<string, unknown>
): Record<ArchetypeName, number> {
  const counts = {} as Record<ArchetypeName, number>;
  for (const key of ARCHETYPE_KEYS) {
    const val = raw ? Number(raw[key]) : 0;
    counts[key] = Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
  }
  return counts;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

function isTransientOfflineError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code).toLowerCase()
      : '';
  return code === 'unavailable' || msg.includes('the client is offline');
}

export async function ensureUserProfile(
  user: User,
  fallbackStyle: string = 'Culture Cartographer',
  fallbackBudget: BudgetTier = 'Balanced'
): Promise<FirestoreUserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  try {
    let snap;
    try {
      snap = await getDoc(ref);
    } catch (firstErr) {
      if (!isTransientOfflineError(firstErr)) {
        throw firstErr;
      }
      await enableNetwork(db).catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 650));
      snap = await getDoc(ref);
    }
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      return {
        uid: user.uid,
        displayName:
          typeof data.displayName === 'string' && data.displayName.trim()
            ? data.displayName
            : user.displayName || 'Explorer',
        email:
          typeof data.email === 'string' ? data.email : user.email || '',
        photoURL:
          typeof data.photoURL === 'string' && data.photoURL
            ? data.photoURL
            : user.photoURL || undefined,
        vibeQuizResult:
          data.vibeQuizResult && typeof data.vibeQuizResult === 'object'
            ? (data.vibeQuizResult as VibeQuizResult)
            : null,
        travelStyle:
          typeof data.travelStyle === 'string' && data.travelStyle
            ? data.travelStyle
            : fallbackStyle,
        budget:
          data.budget === 'Save' ||
          data.budget === 'Balanced' ||
          data.budget === 'Splurge'
            ? data.budget
            : fallbackBudget,
      };
    }

    const displayName = (
      user.displayName ||
      user.email?.split('@')[0] ||
      'Explorer'
    )
      .trim()
      .slice(0, 80);
    const email = (user.email || '').trim().slice(0, 160);
    const photoURL = (user.photoURL || '').trim().slice(0, 500);

    const payload: Record<string, unknown> = {
      displayName: displayName || 'Explorer',
      email,
      travelStyle: fallbackStyle.slice(0, 60),
      budget: fallbackBudget,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoURL) {
      payload.photoURL = photoURL;
    }

    await setDoc(ref, payload);
    return {
      uid: user.uid,
      displayName: displayName || 'Explorer',
      email,
      photoURL: photoURL || undefined,
      vibeQuizResult: null,
      travelStyle: fallbackStyle,
      budget: fallbackBudget,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveVibeQuizToUser(
  uid: string,
  quizAnswers: Record<number, string>,
  primaryArchetype: ArchetypeName,
  secondaryArchetype: ArchetypeName,
  blendedScores: AxisScores,
  budget?: BudgetTier
): Promise<void> {
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const statsRef = doc(db, 'stats', 'archetypes');

  const normalizedAnswers: Record<string, string> = {};
  Object.entries(quizAnswers)
    .slice(0, 20)
    .forEach(([k, v]) => {
      normalizedAnswers[String(k).slice(0, 12)] = String(v).slice(0, 32);
    });

  const payload: Record<string, unknown> = {
    vibeQuizResult: {
      primaryArchetype: String(primaryArchetype).slice(0, 60),
      secondaryArchetype: String(secondaryArchetype).slice(0, 60),
      blendedScores: blendedScores.slice(0, 5).map((n) => Number(n) || 0),
      quizAnswers: normalizedAnswers,
    },
    travelStyle: String(primaryArchetype).slice(0, 60),
    updatedAt: serverTimestamp(),
  };

  if (budget) {
    payload.budget = budget;
  }

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      const statsSnap = await tx.get(statsRef);

      const prevResult = userSnap.exists()
        ? (userSnap.data()?.vibeQuizResult as
            | { primaryArchetype?: unknown }
            | undefined)
        : undefined;
      const prevPrimary =
        prevResult &&
        typeof prevResult.primaryArchetype === 'string' &&
        ARCHETYPE_KEYS.includes(prevResult.primaryArchetype as ArchetypeName)
          ? (prevResult.primaryArchetype as ArchetypeName)
          : null;

      tx.update(userRef, payload);

      const counts = normalizeArchetypeCounts(
        statsSnap.exists()
          ? (statsSnap.data()?.counts as Record<string, unknown>)
          : undefined
      );
      const existingTotal = statsSnap.exists()
        ? Math.max(0, Math.floor(Number(statsSnap.data()?.totalCount) || 0))
        : 0;

      if (!statsSnap.exists()) {
        counts[primaryArchetype] = 1;
        tx.set(statsRef, {
          counts,
          totalCount: 1,
          updatedAt: serverTimestamp(),
        });
      } else if (!prevPrimary) {
        counts[primaryArchetype] = (counts[primaryArchetype] || 0) + 1;
        tx.update(statsRef, {
          counts,
          totalCount: existingTotal + 1,
          updatedAt: serverTimestamp(),
        });
      } else if (prevPrimary !== primaryArchetype) {
        counts[prevPrimary] = Math.max(0, (counts[prevPrimary] || 0) - 1);
        counts[primaryArchetype] = (counts[primaryArchetype] || 0) + 1;
        tx.update(statsRef, {
          counts,
          totalCount: existingTotal,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function ensureArchetypeStatsSeeded(
  primaryArchetype: ArchetypeName
): Promise<void> {
  const statsRef = doc(db, 'stats', 'archetypes');
  try {
    await runTransaction(db, async (tx) => {
      const statsSnap = await tx.get(statsRef);
      if (statsSnap.exists()) return;
      const counts = normalizeArchetypeCounts();
      counts[primaryArchetype] = 1;
      tx.set(statsRef, {
        counts,
        totalCount: 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    console.error('Failed to seed archetype distribution stats:', error);
  }
}

export function subscribeArchetypeStats(
  onData: (stats: ArchetypeDistributionStats | null) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'stats/archetypes';
  return onSnapshot(
    doc(db, 'stats', 'archetypes'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      const counts = normalizeArchetypeCounts(
        data.counts as Record<string, unknown> | undefined
      );
      const totalCount = Math.max(
        0,
        Math.floor(Number(data.totalCount) || 0)
      );
      onData({
        counts,
        totalCount,
        updatedAtMillis: toMillis(data.updatedAt),
      });
    },
    (error) => {
      console.error(`Firestore listener error at ${path}:`, error);
      onError(error);
    }
  );
}

export function subscribeSavedDestinations(
  uid: string,
  onData: (records: SavedDestinationRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'savedDestinations';
  const q = query(
    collection(db, path),
    where('uid', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const records: SavedDestinationRecord[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          uid: String(data.uid || uid),
          destinationId: String(data.destinationId || ''),
          savedAtMillis: toMillis(data.savedAt),
        };
      });
      records.sort((a, b) => b.savedAtMillis - a.savedAtMillis);
      onData(records);
    },
    (error) => {
      console.error(`Firestore listener error at ${path}:`, error);
      onError(error);
    }
  );
}

export async function toggleSaveDestinationDoc(
  uid: string,
  destinationId: string,
  currentlySaved: boolean
): Promise<void> {
  const safeDestId = sanitizeId(destinationId);
  const docId = `${uid}_${safeDestId}`;
  const path = `savedDestinations/${docId}`;
  const ref = doc(db, 'savedDestinations', docId);

  try {
    if (currentlySaved) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        uid,
        destinationId: safeDestId,
        savedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      currentlySaved ? OperationType.DELETE : OperationType.CREATE,
      path
    );
  }
}

function mapItinerarySnapshotDoc(
  id: string,
  data: Record<string, unknown>
): SavedItinerary {
  const days = Array.isArray(data.days)
    ? (data.days as ItineraryDay[])
    : [];
  const checklist = Array.isArray(data.preTripChecklist)
    ? (data.preTripChecklist as ChecklistItem[])
    : [];
  const updatedMs = toMillis(data.updatedAt);

  return {
    id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
    destinationId: String(data.destinationId || 'hampi'),
    destinationName: String(data.destinationName || 'Hampi'),
    title:
      typeof data.title === 'string' && data.title.trim()
        ? data.title
        : `${String(data.destinationName || 'Trip')} · ${Number(data.daysCount) || days.length || 5} Days`,
    daysCount: Number(data.daysCount) || days.length || 5,
    budgetTier:
      data.budgetTier === 'Save' ||
      data.budgetTier === 'Balanced' ||
      data.budgetTier === 'Splurge'
        ? data.budgetTier
        : 'Balanced',
    budgetCap: Number(data.budgetCap) || 20000,
    subtitle: String(data.subtitle || 'Curated Discovery Trail'),
    days,
    preTripChecklist: checklist,
    isOfflineSaved: Boolean(data.isOfflineSaved),
    isPublic: Boolean(data.isPublic),
    startDate: typeof data.startDate === 'string' ? data.startDate : undefined,
    endDate: typeof data.endDate === 'string' ? data.endDate : undefined,
    timezone: typeof data.timezone === 'string' ? data.timezone : undefined,
    lastSyncedAt: new Date(updatedMs).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    syncError: false,
  };
}

export function subscribeUserItineraries(
  uid: string,
  onData: (items: SavedItinerary[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'itineraries';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(30)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapItinerarySnapshotDoc(d.id, d.data() as Record<string, unknown>)
      );
      onData(items);
    },
    (error) => {
      console.error(`Firestore listener error at ${path}:`, error);
      onError(error);
    }
  );
}

export function subscribePublicItineraries(
  onData: (items: SavedItinerary[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'itineraries';
  const q = query(
    collection(db, path),
    where('isPublic', '==', true),
    limit(20)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapItinerarySnapshotDoc(d.id, d.data() as Record<string, unknown>)
      );
      onData(items);
    },
    (error) => {
      console.error(`Firestore listener error at ${path}:`, error);
      onError(error);
    }
  );
}

export async function createItineraryDoc(
  uid: string,
  itin: SavedItinerary
): Promise<string> {
  const docId = sanitizeId(itin.id || `itin_${itin.destinationId}_${Date.now()}`);
  const path = `itineraries/${docId}`;
  const ref = doc(db, 'itineraries', docId);

  const cleanDays = stripUndefined(itin.days.slice(0, 14));
  const cleanChecklist = stripUndefined(itin.preTripChecklist.slice(0, 60));

  try {
    await setDoc(ref, {
      ownerId: uid,
      destinationId: sanitizeId(itin.destinationId),
      destinationName: itin.destinationName.trim().slice(0, 100),
      title: (
        itin.title || `${itin.destinationName} · ${itin.daysCount} Days`
      )
        .trim()
        .slice(0, 120),
      daysCount: Math.max(1, Math.min(14, Math.round(itin.daysCount))),
      budgetTier: itin.budgetTier,
      budgetCap: Math.max(0, Number(itin.budgetCap) || 0),
      subtitle: itin.subtitle.trim().slice(0, 140),
      days: cleanDays,
      preTripChecklist: cleanChecklist,
      isOfflineSaved: Boolean(itin.isOfflineSaved),
      isPublic: Boolean(itin.isPublic),
      ...(itin.startDate ? { startDate: itin.startDate.slice(0, 16) } : {}),
      ...(itin.endDate ? { endDate: itin.endDate.slice(0, 16) } : {}),
      ...(itin.timezone ? { timezone: itin.timezone.slice(0, 64) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateItineraryDoc(itin: SavedItinerary): Promise<void> {
  const docId = sanitizeId(itin.id);
  const path = `itineraries/${docId}`;
  const ref = doc(db, 'itineraries', docId);

  const cleanDays = stripUndefined(itin.days.slice(0, 14));
  const cleanChecklist = stripUndefined(itin.preTripChecklist.slice(0, 60));

  try {
    await updateDoc(ref, {
      title: (
        itin.title || `${itin.destinationName} · ${itin.daysCount} Days`
      )
        .trim()
        .slice(0, 120),
      days: cleanDays,
      daysCount: Math.max(1, Math.min(14, Math.round(itin.daysCount))),
      budgetTier: itin.budgetTier,
      budgetCap: Math.max(0, Number(itin.budgetCap) || 0),
      subtitle: itin.subtitle.trim().slice(0, 140),
      preTripChecklist: cleanChecklist,
      isOfflineSaved: Boolean(itin.isOfflineSaved),
      isPublic: Boolean(itin.isPublic),
      startDate: itin.startDate ? itin.startDate.slice(0, 16) : deleteField(),
      endDate: itin.endDate ? itin.endDate.slice(0, 16) : deleteField(),
      timezone: itin.timezone ? itin.timezone.slice(0, 64) : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code).toLowerCase()
        : '';
    const ownerUid = itin.ownerId || auth.currentUser?.uid;
    if (
      code === 'not-found' &&
      ownerUid &&
      auth.currentUser?.uid === ownerUid
    ) {
      await createItineraryDoc(ownerUid, itin);
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteItineraryDoc(itinId: string): Promise<void> {
  const docId = sanitizeId(itinId);
  const path = `itineraries/${docId}`;
  try {
    await deleteDoc(doc(db, 'itineraries', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeTribes(
  onData: (tribes: FirestoreTribe[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'tribes';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(30));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: FirestoreTribe[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          name: String(data.name || 'Travel Tribe'),
          description: String(data.description || ''),
          destinationName:
            typeof data.destinationName === 'string' && data.destinationName
              ? data.destinationName
              : undefined,
          ownerId: String(data.ownerId || ''),
          memberIds: Array.isArray(data.memberIds)
            ? data.memberIds.map(String)
            : [],
          isPublic: Boolean(data.isPublic),
          createdAtMillis: toMillis(data.createdAt),
        };
      });
      items.sort((a, b) => b.createdAtMillis - a.createdAtMillis);
      onData(items);
    },
    (error) => {
      console.error(`Firestore listener error at ${path}:`, error);
      onError(error);
    }
  );
}

export async function createTribeDoc(
  uid: string,
  input: { name: string; description: string; destinationName?: string }
): Promise<string> {
  const docId = `tribe_${Date.now()}`;
  const path = `tribes/${docId}`;
  const payload: Record<string, unknown> = {
    name: input.name.trim().slice(0, 100),
    description: input.description.trim().slice(0, 500),
    ownerId: uid,
    memberIds: [uid],
    isPublic: true,
    createdAt: serverTimestamp(),
  };
  if (input.destinationName?.trim()) {
    payload.destinationName = input.destinationName.trim().slice(0, 100);
  }

  try {
    await setDoc(doc(db, 'tribes', docId), payload);
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinTribeDoc(tribeId: string, uid: string): Promise<void> {
  const safeId = sanitizeId(tribeId);
  const path = `tribes/${safeId}`;
  try {
    await updateDoc(doc(db, 'tribes', safeId), {
      memberIds: arrayUnion(uid),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveTribeDoc(
  tribeId: string,
  uid: string
): Promise<void> {
  const safeId = sanitizeId(tribeId);
  const path = `tribes/${safeId}`;
  try {
    await updateDoc(doc(db, 'tribes', safeId), {
      memberIds: arrayRemove(uid),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeTribePosts(
  tribeId: string,
  onData: (posts: TribePost[]) => void,
  onError: (err: unknown) => void
): () => void {
  const safeId = sanitizeId(tribeId);
  const path = `tribes/${safeId}/posts`;
  const q = query(
    collection(db, 'tribes', safeId, 'posts'),
    orderBy('createdAt', 'asc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const posts: TribePost[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          authorId: String(data.authorId || ''),
          authorName: String(data.authorName || 'Explorer'),
          authorPhotoURL:
            typeof data.authorPhotoURL === 'string' && data.authorPhotoURL
              ? data.authorPhotoURL
              : undefined,
          text: String(data.text || ''),
          createdAtMillis: toMillis(data.createdAt),
        };
      });
      onData(posts);
    },
    (error) => {
      console.error(`Firestore listener error at ${path}:`, error);
      onError(error);
    }
  );
}

export async function addTribePostDoc(
  tribeId: string,
  user: { uid: string; displayName: string; photoURL?: string },
  text: string
): Promise<void> {
  const safeId = sanitizeId(tribeId);
  const path = `tribes/${safeId}/posts`;
  const payload: Record<string, unknown> = {
    authorId: user.uid,
    authorName: (user.displayName || 'Explorer').trim().slice(0, 80),
    text: text.trim().slice(0, 1000),
    createdAt: serverTimestamp(),
  };
  if (user.photoURL?.trim()) {
    payload.authorPhotoURL = user.photoURL.trim().slice(0, 500);
  }

  try {
    await addDoc(collection(db, 'tribes', safeId, 'posts'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteTribePostDoc(
  tribeId: string,
  postId: string
): Promise<void> {
  const safeTribeId = sanitizeId(tribeId);
  const safePostId = sanitizeId(postId);
  const path = `tribes/${safeTribeId}/posts/${safePostId}`;
  try {
    await deleteDoc(doc(db, 'tribes', safeTribeId, 'posts', safePostId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeTribePolls(
  tribeId: string,
  onData: (polls: TribePoll[]) => void,
  onError: (err: unknown) => void
): () => void {
  const safeId = sanitizeId(tribeId);
  const path = `tribes/${safeId}/polls`;
  const q = query(
    collection(db, 'tribes', safeId, 'polls'),
    orderBy('createdAt', 'desc'),
    limit(30)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const polls: TribePoll[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const rawVotes = (data.votesByUser || {}) as Record<string, unknown>;
        const votesByUser: Record<string, number> = {};
        Object.entries(rawVotes).forEach(([k, v]) => {
          if (typeof v === 'number' && Number.isInteger(v)) {
            votesByUser[k] = v;
          }
        });
        const options = Array.isArray(data.options)
          ? data.options.map((o) => String(o || '')).filter(Boolean)
          : [];
        return {
          id: d.id,
          question: String(data.question || ''),
          options,
          votesByUser,
          authorId: String(data.authorId || ''),
          authorName: String(data.authorName || 'Explorer'),
          createdAtMillis: toMillis(data.createdAt),
          updatedAtMillis: toMillis(data.updatedAt),
        };
      });
      onData(polls);
    },
    (error) => {
      console.error(`Firestore listener error at ${path}:`, error);
      onError(error);
    }
  );
}

export async function createTribePollDoc(
  tribeId: string,
  user: { uid: string; displayName: string },
  question: string,
  options: string[]
): Promise<void> {
  const safeId = sanitizeId(tribeId);
  const path = `tribes/${safeId}/polls`;
  const cleanOptions = options
    .map((o) => o.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 6);
  if (cleanOptions.length < 2) {
    throw new Error('Please provide at least two poll options.');
  }
  try {
    await addDoc(collection(db, 'tribes', safeId, 'polls'), {
      question: question.trim().slice(0, 200),
      options: cleanOptions,
      votesByUser: {},
      authorId: user.uid,
      authorName: (user.displayName || 'Explorer').trim().slice(0, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function voteTribePollDoc(
  tribeId: string,
  pollId: string,
  uid: string,
  optionIndex: number
): Promise<void> {
  const safeTribeId = sanitizeId(tribeId);
  const safePollId = sanitizeId(pollId);
  const path = `tribes/${safeTribeId}/polls/${safePollId}`;
  try {
    await updateDoc(doc(db, 'tribes', safeTribeId, 'polls', safePollId), {
      [`votesByUser.${uid}`]: optionIndex,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTribePollDoc(
  tribeId: string,
  pollId: string
): Promise<void> {
  const safeTribeId = sanitizeId(tribeId);
  const safePollId = sanitizeId(pollId);
  const path = `tribes/${safeTribeId}/polls/${safePollId}`;
  try {
    await deleteDoc(doc(db, 'tribes', safeTribeId, 'polls', safePollId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeTribeExpenses(
  tribeId: string,
  onData: (expenses: TribeExpense[]) => void,
  onError: (err: unknown) => void
): () => void {
  const safeId = sanitizeId(tribeId);
  const path = `tribes/${safeId}/expenses`;
  const q = query(
    collection(db, 'tribes', safeId, 'expenses'),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const expenses: TribeExpense[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const rawNames = (data.splitMemberNames || {}) as Record<string, unknown>;
        const splitMemberNames: Record<string, string> = {};
        Object.entries(rawNames).forEach(([k, v]) => {
          splitMemberNames[k] = String(v || 'Member');
        });
        const validCategories: TribeExpenseCategory[] = [
          'Stay',
          'Food',
          'Transport',
          'Activity',
          'Other',
        ];
        const rawCat = String(data.category || 'Other') as TribeExpenseCategory;
        const category = validCategories.includes(rawCat) ? rawCat : 'Other';
        return {
          id: d.id,
          title: String(data.title || 'Expense'),
          amount: Number(data.amount) || 0,
          category,
          paidById: String(data.paidById || ''),
          paidByName: String(data.paidByName || 'Member'),
          splitMemberIds: Array.isArray(data.splitMemberIds)
            ? data.splitMemberIds.map((id) => String(id)).filter(Boolean)
            : [],
          splitMemberNames,
          createdAtMillis: toMillis(data.createdAt),
        };
      });
      onData(expenses);
    },
    (error) => {
      console.error(`Firestore listener error at ${path}:`, error);
      onError(error);
    }
  );
}

export async function addTribeExpenseDoc(
  tribeId: string,
  user: { uid: string; displayName: string },
  input: {
    title: string;
    amount: number;
    category: TribeExpenseCategory;
    splitMemberIds: string[];
    splitMemberNames: Record<string, string>;
  }
): Promise<void> {
  const safeId = sanitizeId(tribeId);
  const path = `tribes/${safeId}/expenses`;
  const cleanIds = Array.from(
    new Set([user.uid, ...input.splitMemberIds].filter(Boolean))
  ).slice(0, 50);
  const cleanNames: Record<string, string> = {};
  cleanIds.forEach((id) => {
    cleanNames[id] = (
      input.splitMemberNames[id] ||
      (id === user.uid ? user.displayName : 'Member') ||
      'Member'
    )
      .trim()
      .slice(0, 80);
  });

  try {
    await addDoc(collection(db, 'tribes', safeId, 'expenses'), {
      title: input.title.trim().slice(0, 120),
      amount: Math.round(Number(input.amount) * 100) / 100,
      category: input.category,
      paidById: user.uid,
      paidByName: (user.displayName || 'Explorer').trim().slice(0, 80),
      splitMemberIds: cleanIds,
      splitMemberNames: cleanNames,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteTribeExpenseDoc(
  tribeId: string,
  expenseId: string
): Promise<void> {
  const safeTribeId = sanitizeId(tribeId);
  const safeExpenseId = sanitizeId(expenseId);
  const path = `tribes/${safeTribeId}/expenses/${safeExpenseId}`;
  try {
    await deleteDoc(doc(db, 'tribes', safeTribeId, 'expenses', safeExpenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
