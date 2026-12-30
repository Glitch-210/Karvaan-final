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
  getDocs,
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
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  AppNotification,
  AppNotificationType,
  ArchetypeDistributionStats,
  ArchetypeName,
  AxisScores,
  BudgetTier,
  BuddyListing,
  BuddyRequest,
  BuddyTravelPace,
  ChecklistItem,
  FirestoreTribe,
  FirestoreUserProfile,
  ItineraryDay,
  Meetup,
  MeetupAttendee,
  PodActivityActionType,
  PodActivityItem,
  PodSuggestion,
  PodSuggestionKind,
  PodSuggestionStatus,
  SavedDestinationRecord,
  SavedItinerary,
  StampCategory,
  TribeMemberProfileDoc,
  TribePost,
  TribesWorkspaceTab,
  TripPodInvitation,
  TripPodMemberProfile,
  TripPodRole,
  VibeQuizResult,
} from '../types/karvaan';
import {
  TribeExpense,
  TribeExpenseCategory,
  TribePoll,
} from '../utils/tribePlanningUtils';
import { normalizeSafeGroupLink } from '../utils/tribesSocialUtils';
import { normalizeAndValidateItinerary } from '../utils/itineraryCrud';
import { buildTripPodCreateDraft } from '../utils/tripPodUtils';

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

function toArchetypeName(raw: unknown): ArchetypeName {
  const candidate = String(raw || '') as ArchetypeName;
  return ARCHETYPE_KEYS.includes(candidate) ? candidate : 'Culture Cartographer';
}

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
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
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

export class ItineraryConflictError extends Error {
  readonly code = 'CONCURRENT_CONFLICT';
  readonly latest?: SavedItinerary;

  constructor(message: string, latest?: SavedItinerary) {
    super(message);
    this.name = 'ItineraryConflictError';
    this.latest = latest;
  }
}

export function isItineraryConflictError(
  err: unknown
): err is ItineraryConflictError {
  return (
    err instanceof ItineraryConflictError ||
    (typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: unknown }).code === 'CONCURRENT_CONFLICT')
  );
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

  const raw: Partial<SavedItinerary> = {
    id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
    destinationId: String(data.destinationId || 'hampi'),
    destinationName: String(data.destinationName || 'Hampi'),
    title:
      typeof data.title === 'string' && data.title.trim()
        ? data.title
        : `${String(data.destinationName || 'Trip')} · ${Number(data.daysCount) || days.length || 5} Days`,
    daysCount: Number(data.daysCount) || days.length || 1,
    budgetTier:
      data.budgetTier === 'Save' ||
      data.budgetTier === 'Balanced' ||
      data.budgetTier === 'Splurge'
        ? data.budgetTier
        : 'Balanced',
    budgetCap: Number(data.budgetCap) || 20000,
    subtitle: String(data.subtitle || 'Curated Discovery Trail'),
    days:
      days.length > 0
        ? days
        : [{ dayNumber: 1, title: 'Day 1', stops: [] }],
    preTripChecklist: checklist,
    isOfflineSaved: Boolean(data.isOfflineSaved),
    isPublic: Boolean(data.isPublic),
    startDate: typeof data.startDate === 'string' ? data.startDate : undefined,
    endDate: typeof data.endDate === 'string' ? data.endDate : undefined,
    timezone: typeof data.timezone === 'string' ? data.timezone : undefined,
    updatedAtMillis: updatedMs,
    lastSyncedAt: new Date(updatedMs).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    syncError: false,
  };

  const normalized = normalizeAndValidateItinerary(raw);
  return normalized.ok ? normalized.itinerary : (raw as SavedItinerary);
}

export async function getItineraryDoc(
  itinId: string
): Promise<SavedItinerary | null> {
  const docId = sanitizeId(itinId);
  const path = `itineraries/${docId}`;
  try {
    const snap = await getDoc(doc(db, 'itineraries', docId));
    if (!snap.exists()) return null;
    return mapItinerarySnapshotDoc(
      snap.id,
      snap.data() as Record<string, unknown>
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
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
      items.sort((a, b) => (b.updatedAtMillis || 0) - (a.updatedAtMillis || 0));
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

export function subscribeSharedItinerary(
  itineraryId: string,
  onData: (item: SavedItinerary | null) => void,
  onError: (err: unknown) => void
): () => void {
  const safeId = sanitizeId(itineraryId);
  const path = `itineraries/${safeId}`;
  return onSnapshot(
    doc(db, 'itineraries', safeId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(
        mapItinerarySnapshotDoc(snap.id, snap.data() as Record<string, unknown>)
      );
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
  const validated = normalizeAndValidateItinerary({ ...itin, ownerId: uid });
  if (!validated.ok) {
    throw new Error(validated.error);
  }
  const cleanItin = validated.itinerary;
  const docId = sanitizeId(
    cleanItin.id || `itin_${cleanItin.destinationId}_${Date.now()}`
  );
  const path = `itineraries/${docId}`;
  const ref = doc(db, 'itineraries', docId);

  const cleanDays = stripUndefined(cleanItin.days.slice(0, 14));
  const cleanChecklist = stripUndefined(cleanItin.preTripChecklist.slice(0, 60));

  try {
    await setDoc(ref, {
      ownerId: uid,
      destinationId: sanitizeId(cleanItin.destinationId),
      destinationName: cleanItin.destinationName.trim().slice(0, 100),
      title: (
        cleanItin.title ||
        `${cleanItin.destinationName} · ${cleanDays.length} Days`
      )
        .trim()
        .slice(0, 120),
      daysCount: cleanDays.length,
      budgetTier: cleanItin.budgetTier,
      budgetCap: Math.max(0, Number(cleanItin.budgetCap) || 0),
      subtitle: cleanItin.subtitle.trim().slice(0, 140),
      days: cleanDays,
      preTripChecklist: cleanChecklist,
      isOfflineSaved: Boolean(cleanItin.isOfflineSaved),
      isPublic: Boolean(cleanItin.isPublic),
      ...(cleanItin.startDate
        ? { startDate: cleanItin.startDate.slice(0, 16) }
        : {}),
      ...(cleanItin.endDate ? { endDate: cleanItin.endDate.slice(0, 16) } : {}),
      ...(cleanItin.timezone
        ? { timezone: cleanItin.timezone.slice(0, 64) }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateItineraryDoc(
  itin: SavedItinerary,
  options?: { ignoreConflict?: boolean }
): Promise<void> {
  const validated = normalizeAndValidateItinerary(itin);
  if (!validated.ok) {
    throw new Error(validated.error);
  }
  const cleanItin = validated.itinerary;
  const docId = sanitizeId(cleanItin.id);
  const path = `itineraries/${docId}`;
  const ref = doc(db, 'itineraries', docId);
  const currentUid = auth.currentUser?.uid;

  const cleanDays = stripUndefined(cleanItin.days.slice(0, 14));
  const cleanChecklist = stripUndefined(cleanItin.preTripChecklist.slice(0, 60));

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        const ownerUid = cleanItin.ownerId || currentUid;
        if (ownerUid && currentUid === ownerUid) {
          tx.set(ref, {
            ownerId: ownerUid,
            destinationId: sanitizeId(cleanItin.destinationId),
            destinationName: cleanItin.destinationName.trim().slice(0, 100),
            title: (
              cleanItin.title ||
              `${cleanItin.destinationName} · ${cleanDays.length} Days`
            )
              .trim()
              .slice(0, 120),
            daysCount: cleanDays.length,
            budgetTier: cleanItin.budgetTier,
            budgetCap: Math.max(0, Number(cleanItin.budgetCap) || 0),
            subtitle: cleanItin.subtitle.trim().slice(0, 140),
            days: cleanDays,
            preTripChecklist: cleanChecklist,
            isOfflineSaved: Boolean(cleanItin.isOfflineSaved),
            isPublic: Boolean(cleanItin.isPublic),
            ...(cleanItin.startDate
              ? { startDate: cleanItin.startDate.slice(0, 16) }
              : {}),
            ...(cleanItin.endDate
              ? { endDate: cleanItin.endDate.slice(0, 16) }
              : {}),
            ...(cleanItin.timezone
              ? { timezone: cleanItin.timezone.slice(0, 64) }
              : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return;
        }
        throw new Error('Itinerary does not exist.');
      }

      const existingData = snap.data() as Record<string, unknown>;
      if (!currentUid || existingData.ownerId !== currentUid) {
        throw new Error('Missing or insufficient permissions.');
      }

      const existingUpdatedMs = toMillis(existingData.updatedAt);
      if (
        !options?.ignoreConflict &&
        typeof cleanItin.updatedAtMillis === 'number' &&
        cleanItin.updatedAtMillis > 0 &&
        existingUpdatedMs > cleanItin.updatedAtMillis
      ) {
        const latest = mapItinerarySnapshotDoc(snap.id, existingData);
        throw new ItineraryConflictError(
          'This itinerary was modified in another session. Reloaded the latest saved version.',
          latest
        );
      }

      tx.update(ref, {
        title: (
          cleanItin.title ||
          `${cleanItin.destinationName} · ${cleanDays.length} Days`
        )
          .trim()
          .slice(0, 120),
        days: cleanDays,
        daysCount: cleanDays.length,
        budgetTier: cleanItin.budgetTier,
        budgetCap: Math.max(0, Number(cleanItin.budgetCap) || 0),
        subtitle: cleanItin.subtitle.trim().slice(0, 140),
        preTripChecklist: cleanChecklist,
        isOfflineSaved: Boolean(cleanItin.isOfflineSaved),
        isPublic: Boolean(cleanItin.isPublic),
        startDate: cleanItin.startDate
          ? cleanItin.startDate.slice(0, 16)
          : deleteField(),
        endDate: cleanItin.endDate
          ? cleanItin.endDate.slice(0, 16)
          : deleteField(),
        timezone: cleanItin.timezone
          ? cleanItin.timezone.slice(0, 64)
          : deleteField(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (isItineraryConflictError(error)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteItineraryDoc(itinId: string): Promise<void> {
  const docId = sanitizeId(itinId);
  const path = `itineraries/${docId}`;
  const ref = doc(db, 'itineraries', docId);
  const currentUid = auth.currentUser?.uid;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const existingData = snap.data() as Record<string, unknown>;
      if (!currentUid || existingData.ownerId !== currentUid) {
        throw new Error('Missing or insufficient permissions.');
      }
      tx.delete(ref);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function mapTribeSnapshotDoc(
  docId: string,
  data: Record<string, unknown>
): FirestoreTribe {
  const rawRoles = data.roles;
  let roles: Record<string, TripPodRole> | undefined;
  if (rawRoles && typeof rawRoles === 'object' && !Array.isArray(rawRoles)) {
    roles = {};
    for (const [k, v] of Object.entries(rawRoles as Record<string, unknown>)) {
      if (v === 'owner' || v === 'editor' || v === 'viewer') {
        roles[k] = v;
      }
    }
  }

  const rawProfiles = data.memberProfiles;
  let memberProfiles: Record<string, TripPodMemberProfile> | undefined;
  if (rawProfiles && typeof rawProfiles === 'object' && !Array.isArray(rawProfiles)) {
    memberProfiles = {};
    for (const [k, v] of Object.entries(rawProfiles as Record<string, unknown>)) {
      if (v && typeof v === 'object') {
        const p = v as Record<string, unknown>;
        memberProfiles[k] = {
          displayName: String(p.displayName || 'Explorer').slice(0, 80),
          ...(typeof p.photoURL === 'string' && p.photoURL.trim()
            ? { photoURL: p.photoURL.trim().slice(0, 500) }
            : {}),
        };
      }
    }
  }

  return {
    id: docId,
    name: String(data.name || 'Travel Tribe'),
    description: String(data.description || ''),
    groupLink:
      typeof data.groupLink === 'string' && data.groupLink
        ? data.groupLink
        : undefined,
    destinationName:
      typeof data.destinationName === 'string' && data.destinationName
        ? data.destinationName
        : undefined,
    destinationId:
      typeof data.destinationId === 'string' && data.destinationId
        ? data.destinationId
        : undefined,
    itineraryId:
      typeof data.itineraryId === 'string' && data.itineraryId
        ? data.itineraryId
        : undefined,
    datesLabel:
      typeof data.datesLabel === 'string' && data.datesLabel
        ? data.datesLabel
        : undefined,
    isTripPod: Boolean(data.isTripPod),
    ownerId: String(data.ownerId || ''),
    memberIds: Array.isArray(data.memberIds)
      ? data.memberIds.map(String).filter(Boolean)
      : [],
    ...(roles ? { roles } : {}),
    ...(memberProfiles ? { memberProfiles } : {}),
    isPublic: Boolean(data.isPublic),
    createdAtMillis: toMillis(data.createdAt),
    ...(data.updatedAt ? { updatedAtMillis: toMillis(data.updatedAt) } : {}),
  };
}

export function subscribeTribes(
  uid: string,
  onData: (tribes: FirestoreTribe[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'tribes';
  const publicMap = new Map<string, FirestoreTribe>();
  const memberMap = new Map<string, FirestoreTribe>();
  let publicLoaded = false;
  let memberLoaded = !uid;

  const emitMerged = () => {
    if (!publicLoaded && !memberLoaded) return;
    const merged = new Map<string, FirestoreTribe>();
    for (const [id, item] of publicMap.entries()) {
      merged.set(id, item);
    }
    for (const [id, item] of memberMap.entries()) {
      merged.set(id, item);
    }
    const items = Array.from(merged.values());
    items.sort((a, b) => b.createdAtMillis - a.createdAtMillis);
    onData(items);
  };

  const qPublic = query(
    collection(db, path),
    where('isPublic', '==', true),
    limit(30)
  );
  const unsubPublic = onSnapshot(
    qPublic,
    (snapshot) => {
      publicMap.clear();
      snapshot.docs.forEach((d) => {
        publicMap.set(
          d.id,
          mapTribeSnapshotDoc(d.id, d.data() as Record<string, unknown>)
        );
      });
      publicLoaded = true;
      emitMerged();
    },
    (error) => {
      console.error(`Firestore listener error at ${path} (public):`, error);
      onError(error);
    }
  );

  let unsubMember = () => {};
  if (uid) {
    const qMember = query(
      collection(db, path),
      where('memberIds', 'array-contains', uid),
      limit(50)
    );
    unsubMember = onSnapshot(
      qMember,
      (snapshot) => {
        memberMap.clear();
        snapshot.docs.forEach((d) => {
          memberMap.set(
            d.id,
            mapTribeSnapshotDoc(d.id, d.data() as Record<string, unknown>)
          );
        });
        memberLoaded = true;
        emitMerged();
      },
      (error) => {
        console.error(`Firestore listener error at ${path} (member):`, error);
        onError(error);
      }
    );
  }

  return () => {
    unsubPublic();
    unsubMember();
  };
}

export async function createTribeDoc(
  uid: string,
  input: {
    name: string;
    description: string;
    destinationName?: string;
    groupLink?: string;
    creatorProfile?: { displayName: string; photoURL?: string };
  }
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
    updatedAt: serverTimestamp(),
  };
  if (input.destinationName?.trim()) {
    payload.destinationName = input.destinationName.trim().slice(0, 100);
  }
  const linkCheck = normalizeSafeGroupLink(input.groupLink);
  if (!linkCheck.ok) {
    throw new Error(linkCheck.error);
  }
  if (linkCheck.value) {
    payload.groupLink = linkCheck.value;
  }

  const displayName =
    (input.creatorProfile?.displayName || auth.currentUser?.displayName || 'Explorer')
      .trim()
      .slice(0, 80) || 'Explorer';
  const memberPayload: Record<string, unknown> = {
    uid,
    displayName,
    joinedAt: serverTimestamp(),
  };
  const photo = input.creatorProfile?.photoURL || auth.currentUser?.photoURL;
  if (photo?.trim()) {
    memberPayload.photoURL = photo.trim().slice(0, 500);
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'tribes', docId), payload);
    batch.set(doc(db, 'tribes', docId, 'members', uid), memberPayload);
    await batch.commit();
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTribeMetaDoc(
  tribeId: string,
  input: {
    name?: string;
    description?: string;
    groupLink?: string | null;
    destinationName?: string;
    datesLabel?: string;
  }
): Promise<void> {
  const safeId = sanitizeId(tribeId);
  const path = `tribes/${safeId}`;
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof input.name === 'string' && input.name.trim()) {
    patch.name = input.name.trim().slice(0, 100);
  }
  if (typeof input.description === 'string') {
    patch.description = input.description.trim().slice(0, 500);
  }
  if (typeof input.destinationName === 'string') {
    patch.destinationName = input.destinationName.trim().slice(0, 100);
  }
  if (typeof input.datesLabel === 'string') {
    patch.datesLabel = input.datesLabel.trim().slice(0, 80);
  }
  if (input.groupLink !== undefined) {
    const linkCheck = normalizeSafeGroupLink(input.groupLink);
    if (!linkCheck.ok) {
      throw new Error(linkCheck.error);
    }
    patch.groupLink = linkCheck.value ? linkCheck.value : deleteField();
  }

  try {
    await updateDoc(doc(db, 'tribes', safeId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createTripPodFromItineraryDoc(
  user: { uid: string; displayName: string; photoURL?: string },
  itinerary: SavedItinerary
): Promise<{ podId: string; created: boolean }> {
  const draft = buildTripPodCreateDraft({
    itinerary,
    ownerUid: user.uid,
    ownerName: user.displayName,
    ownerPhotoURL: user.photoURL,
  });
  if (!draft.ok) {
    throw new Error(draft.error);
  }

  const podId = sanitizeId(draft.podId);
  const path = `tribes/${podId}`;
  const podRef = doc(db, 'tribes', podId);

  try {
    // Prevent duplicate Pods for the same itinerary across both deterministic ID and member query
    const memberPodsSnap = await getDocs(
      query(
        collection(db, 'tribes'),
        where('memberIds', 'array-contains', user.uid),
        limit(50)
      )
    );
    const existingForItin = memberPodsSnap.docs.find((d) => {
      const data = d.data() as Record<string, unknown>;
      return (
        Boolean(data.isTripPod) && data.itineraryId === itinerary.id
      );
    });
    if (existingForItin) {
      return { podId: existingForItin.id, created: false };
    }

    const directSnap = await getDoc(podRef);
    if (directSnap.exists()) {
      return { podId: directSnap.id, created: false };
    }

    const profilePayload: Record<string, unknown> = {
      displayName: draft.pod.memberProfiles?.[user.uid]?.displayName || 'Explorer',
    };
    if (draft.pod.memberProfiles?.[user.uid]?.photoURL) {
      profilePayload.photoURL = draft.pod.memberProfiles[user.uid].photoURL;
    }

    await setDoc(podRef, {
      name: draft.pod.name,
      description: draft.pod.description,
      destinationId: draft.pod.destinationId,
      destinationName: draft.pod.destinationName,
      datesLabel: draft.pod.datesLabel,
      itineraryId: draft.pod.itineraryId,
      isTripPod: true,
      isPublic: false,
      ownerId: user.uid,
      memberIds: [user.uid],
      roles: { [user.uid]: 'owner' },
      memberProfiles: { [user.uid]: profilePayload },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { podId, created: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePodMemberRoleDoc(
  podId: string,
  targetUid: string,
  nextRole: Exclude<TripPodRole, 'owner'>
): Promise<void> {
  const safeId = sanitizeId(podId);
  const path = `tribes/${safeId}`;
  try {
    await updateDoc(doc(db, 'tribes', safeId), {
      [`roles.${targetUid}`]: nextRole,
      lastUpdatedMemberUid: targetUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removePodMemberDoc(
  podId: string,
  targetUid: string
): Promise<void> {
  const safeId = sanitizeId(podId);
  const path = `tribes/${safeId}`;
  try {
    await updateDoc(doc(db, 'tribes', safeId), {
      memberIds: arrayRemove(targetUid),
      [`roles.${targetUid}`]: deleteField(),
      [`memberProfiles.${targetUid}`]: deleteField(),
      lastUpdatedMemberUid: targetUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePodDoc(podId: string): Promise<void> {
  const safeId = sanitizeId(podId);
  const path = `tribes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'tribes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribePodInvitations(
  podId: string,
  onData: (invitations: TripPodInvitation[]) => void,
  onError: (err: unknown) => void
): () => void {
  const safeId = sanitizeId(podId);
  const path = `tribes/${safeId}/invitations`;
  const q = query(
    collection(db, 'tribes', safeId, 'invitations'),
    orderBy('createdAt', 'desc'),
    limit(30)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: TripPodInvitation[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const role = data.role === 'editor' ? 'editor' : 'viewer';
        const rawStatus = String(data.status || 'active');
        const status: TripPodInvitation['status'] =
          rawStatus === 'accepted' ||
          rawStatus === 'revoked' ||
          rawStatus === 'expired'
            ? rawStatus
            : 'active';
        return {
          id: d.id,
          podId: String(data.podId || safeId),
          role,
          status,
          createdBy: String(data.createdBy || ''),
          ...(typeof data.createdByName === 'string' && data.createdByName
            ? { createdByName: data.createdByName }
            : {}),
          ...(typeof data.invitedEmailHint === 'string' && data.invitedEmailHint
            ? { invitedEmailHint: data.invitedEmailHint }
            : {}),
          createdAtMillis: toMillis(data.createdAt),
          expiresAtMillis: toMillis(data.expiresAt),
          ...(typeof data.acceptedBy === 'string' && data.acceptedBy
            ? { acceptedBy: data.acceptedBy }
            : {}),
          ...(data.acceptedAt ? { acceptedAtMillis: toMillis(data.acceptedAt) } : {}),
          ...(typeof data.revokedBy === 'string' && data.revokedBy
            ? { revokedBy: data.revokedBy }
            : {}),
          ...(data.revokedAt ? { revokedAtMillis: toMillis(data.revokedAt) } : {}),
        };
      });
      onData(items);
    },
    (error) => {
      console.error(`Firestore listener error at ${path}:`, error);
      onError(error);
    }
  );
}

export async function joinTribeDoc(
  tribeId: string,
  uid: string,
  memberProfile?: { displayName: string; photoURL?: string }
): Promise<void> {
  const safeId = sanitizeId(tribeId);
  const path = `tribes/${safeId}`;
  const displayName =
    (memberProfile?.displayName || auth.currentUser?.displayName || 'Explorer')
      .trim()
      .slice(0, 80) || 'Explorer';
  const profilePayload: Record<string, unknown> = {
    uid,
    displayName,
    joinedAt: serverTimestamp(),
  };
  const photo = memberProfile?.photoURL || auth.currentUser?.photoURL;
  if (photo?.trim()) {
    profilePayload.photoURL = photo.trim().slice(0, 500);
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tribes', safeId), {
      memberIds: arrayUnion(uid),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'tribes', safeId, 'members', uid), profilePayload);
    await batch.commit();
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
    const batch = writeBatch(db);
    batch.update(doc(db, 'tribes', safeId), {
      memberIds: arrayRemove(uid),
      [`roles.${uid}`]: deleteField(),
      [`memberProfiles.${uid}`]: deleteField(),
      updatedAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'tribes', safeId, 'members', uid));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeTribeMembers(
  tribeId: string,
  onData: (members: TribeMemberProfileDoc[]) => void,
  onError: (err: unknown) => void
): () => void {
  const safeId = sanitizeId(tribeId);
  const path = `tribes/${safeId}/members`;
  const q = query(
    collection(db, 'tribes', safeId, 'members'),
    orderBy('joinedAt', 'asc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const members: TribeMemberProfileDoc[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          uid: String(data.uid || d.id),
          displayName: String(data.displayName || 'Explorer'),
          ...(typeof data.photoURL === 'string' && data.photoURL
            ? { photoURL: data.photoURL }
            : {}),
          joinedAtMillis: toMillis(data.joinedAt),
        };
      });
      onData(members);
    },
    (error) => {
      console.error(`Firestore listener error at ${path}:`, error);
      onError(error);
    }
  );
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

export function subscribePodSuggestions(
  podId: string,
  onData: (suggestions: PodSuggestion[]) => void,
  onError: (err: unknown) => void
): () => void {
  const safeId = sanitizeId(podId);
  const path = `tribes/${safeId}/suggestions`;
  const q = query(
    collection(db, 'tribes', safeId, 'suggestions'),
    orderBy('createdAt', 'desc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: PodSuggestion[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const rawKind = String(data.kind || 'add_stop');
        const kind: PodSuggestionKind =
          rawKind === 'remove_stop' ||
          rawKind === 'reorder_stops' ||
          rawKind === 'update_time' ||
          rawKind === 'move_stop'
            ? rawKind
            : 'add_stop';
        const rawStatus = String(data.status || 'pending');
        const status: PodSuggestionStatus =
          rawStatus === 'approved' ||
          rawStatus === 'rejected' ||
          rawStatus === 'applied'
            ? rawStatus
            : 'pending';
        const rawVotes = (data.votesByUser || {}) as Record<string, unknown>;
        const votesByUser: Record<string, boolean> = {};
        Object.entries(rawVotes).forEach(([k, v]) => {
          if (v === true) votesByUser[k] = true;
        });
        const rawCat = String(data.placeCategory || '');
        const placeCategory: StampCategory | undefined =
          rawCat === 'Food' ||
          rawCat === 'Nature' ||
          rawCat === 'Culture' ||
          rawCat === 'Adventure' ||
          rawCat === 'Nightlife'
            ? (rawCat as StampCategory)
            : undefined;
        const rawRole = String(data.authorRole || 'viewer');
        const authorRole: TripPodRole =
          rawRole === 'owner' || rawRole === 'editor' ? rawRole : 'viewer';
        return {
          id: d.id,
          podId: String(data.podId || safeId),
          itineraryId: String(data.itineraryId || ''),
          kind,
          status,
          authorId: String(data.authorId || ''),
          authorName: String(data.authorName || 'Explorer'),
          authorRole,
          targetDayNumber: Number(data.targetDayNumber) || 1,
          ...(typeof data.toDayNumber === 'number'
            ? { toDayNumber: data.toDayNumber }
            : {}),
          ...(typeof data.targetStopId === 'string' && data.targetStopId
            ? { targetStopId: data.targetStopId }
            : {}),
          ...(typeof data.targetStopTitle === 'string' && data.targetStopTitle
            ? { targetStopTitle: data.targetStopTitle }
            : {}),
          ...(Array.isArray(data.orderedStopIds)
            ? { orderedStopIds: data.orderedStopIds.map(String) }
            : {}),
          ...(typeof data.placeId === 'string' && data.placeId
            ? { placeId: data.placeId }
            : {}),
          ...(typeof data.placeName === 'string' && data.placeName
            ? { placeName: data.placeName }
            : {}),
          ...(placeCategory ? { placeCategory } : {}),
          ...(typeof data.placeCost === 'number'
            ? { placeCost: data.placeCost }
            : {}),
          ...(typeof data.placeCostEstimated === 'boolean'
            ? { placeCostEstimated: data.placeCostEstimated }
            : {}),
          ...(typeof data.placeDuration === 'string' && data.placeDuration
            ? { placeDuration: data.placeDuration }
            : {}),
          ...(typeof data.placeDurationEstimated === 'boolean'
            ? { placeDurationEstimated: data.placeDurationEstimated }
            : {}),
          ...(typeof data.placeLat === 'number' ? { placeLat: data.placeLat } : {}),
          ...(typeof data.placeLng === 'number' ? { placeLng: data.placeLng } : {}),
          ...(typeof data.placeIndoor === 'boolean'
            ? { placeIndoor: data.placeIndoor }
            : {}),
          ...(typeof data.placeImage === 'string' && data.placeImage
            ? { placeImage: data.placeImage }
            : {}),
          ...(typeof data.placeImageCredit === 'string' && data.placeImageCredit
            ? { placeImageCredit: data.placeImageCredit }
            : {}),
          ...(typeof data.placeImageLicense === 'string' && data.placeImageLicense
            ? { placeImageLicense: data.placeImageLicense }
            : {}),
          ...(typeof data.placeImagePage === 'string' && data.placeImagePage
            ? { placeImagePage: data.placeImagePage }
            : {}),
          ...(typeof data.proposedTime === 'string' && data.proposedTime
            ? { proposedTime: data.proposedTime }
            : {}),
          explanation: String(data.explanation || ''),
          votesByUser,
          ...(typeof data.decisionNote === 'string' && data.decisionNote
            ? { decisionNote: data.decisionNote }
            : {}),
          ...(typeof data.reviewedBy === 'string' && data.reviewedBy
            ? { reviewedBy: data.reviewedBy }
            : {}),
          ...(typeof data.reviewedByName === 'string' && data.reviewedByName
            ? { reviewedByName: data.reviewedByName }
            : {}),
          ...(data.reviewedAt ? { reviewedAtMillis: toMillis(data.reviewedAt) } : {}),
          ...(typeof data.appliedBy === 'string' && data.appliedBy
            ? { appliedBy: data.appliedBy }
            : {}),
          ...(data.appliedAt ? { appliedAtMillis: toMillis(data.appliedAt) } : {}),
          createdAtMillis: toMillis(data.createdAt),
          updatedAtMillis: toMillis(data.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      console.error(`Firestore listener error at ${path}:`, error);
      onError(error);
    }
  );
}

export async function votePodSuggestionDoc(
  podId: string,
  suggestionId: string,
  uid: string,
  vote: boolean
): Promise<void> {
  const safePodId = sanitizeId(podId);
  const safeSugId = sanitizeId(suggestionId);
  const path = `tribes/${safePodId}/suggestions/${safeSugId}`;
  try {
    await updateDoc(doc(db, 'tribes', safePodId, 'suggestions', safeSugId), {
      [`votesByUser.${uid}`]: vote ? true : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePodSuggestionDoc(
  podId: string,
  suggestionId: string
): Promise<void> {
  const safePodId = sanitizeId(podId);
  const safeSugId = sanitizeId(suggestionId);
  const path = `tribes/${safePodId}/suggestions/${safeSugId}`;
  try {
    await deleteDoc(doc(db, 'tribes', safePodId, 'suggestions', safeSugId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribePodActivity(
  podId: string,
  onData: (items: PodActivityItem[]) => void,
  onError: (err: unknown) => void
): () => void {
  const safeId = sanitizeId(podId);
  const path = `tribes/${safeId}/activity`;
  const q = query(
    collection(db, 'tribes', safeId, 'activity'),
    orderBy('createdAt', 'desc'),
    limit(80)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: PodActivityItem[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          podId: String(data.podId || safeId),
          actorId: String(data.actorId || ''),
          actorName: String(data.actorName || 'Explorer'),
          ...(typeof data.actorPhotoURL === 'string' && data.actorPhotoURL
            ? { actorPhotoURL: data.actorPhotoURL }
            : {}),
          actionType: String(data.actionType || 'suggestion_created') as PodActivityActionType,
          summary: String(data.summary || ''),
          ...(typeof data.suggestionId === 'string' && data.suggestionId
            ? { suggestionId: data.suggestionId }
            : {}),
          ...(typeof data.stopId === 'string' && data.stopId
            ? { stopId: data.stopId }
            : {}),
          ...(typeof data.placeId === 'string' && data.placeId
            ? { placeId: data.placeId }
            : {}),
          createdAtMillis: toMillis(data.createdAt),
        };
      });
      onData(items);
    },
    (error) => {
      console.error(`Firestore listener error at ${path}:`, error);
      onError(error);
    }
  );
}

export async function addPodActivityDoc(
  podId: string,
  actor: { uid: string; displayName: string; photoURL?: string },
  entry: {
    actionType: PodActivityActionType;
    summary: string;
    suggestionId?: string;
    stopId?: string;
    placeId?: string;
  }
): Promise<void> {
  const safeId = sanitizeId(podId);
  const payload: Record<string, unknown> = {
    podId: safeId,
    actorId: actor.uid,
    actorName: (actor.displayName || 'Explorer').trim().slice(0, 80) || 'Explorer',
    actionType: entry.actionType,
    summary: entry.summary.trim().slice(0, 240),
    createdAt: serverTimestamp(),
  };
  if (actor.photoURL?.trim()) {
    payload.actorPhotoURL = actor.photoURL.trim().slice(0, 500);
  }
  if (entry.suggestionId) payload.suggestionId = sanitizeId(entry.suggestionId);
  if (entry.stopId) payload.stopId = sanitizeId(entry.stopId);
  if (entry.placeId) payload.placeId = sanitizeId(entry.placeId);

  try {
    await addDoc(collection(db, 'tribes', safeId, 'activity'), payload);
  } catch {
    // Best-effort non-blocking activity audit trail for direct owner edits
  }
}

// ---------- Notifications ----------

export function subscribeUserNotifications(
  uid: string,
  onData: (items: AppNotification[]) => void,
  onError: (err: unknown) => void
): () => void {
  if (!uid) {
    onData([]);
    return () => {};
  }
  const path = 'notifications';
  const q = query(
    collection(db, path),
    where('recipientUid', '==', uid),
    limit(40)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: AppNotification[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const targetTab: TribesWorkspaceTab =
          data.targetTab === 'buddies' || data.targetTab === 'meetups'
            ? data.targetTab
            : 'tribes';
        return {
          id: d.id,
          recipientUid: String(data.recipientUid || uid),
          actorUid: String(data.actorUid || ''),
          actorName: String(data.actorName || 'Explorer'),
          type: String(data.type || 'tribe_post') as AppNotificationType,
          title: String(data.title || 'Karvaan Update'),
          body: String(data.body || ''),
          targetTab,
          ...(typeof data.relatedId === 'string' && data.relatedId
            ? { relatedId: data.relatedId }
            : {}),
          read: Boolean(data.read),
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

export async function createNotificationDoc(input: {
  recipientUid: string;
  actorUid: string;
  actorName: string;
  type: AppNotificationType;
  title: string;
  body: string;
  targetTab: TribesWorkspaceTab;
  relatedId?: string;
}): Promise<void> {
  if (!input.recipientUid || input.recipientUid === input.actorUid) return;
  const path = 'notifications';
  const payload: Record<string, unknown> = {
    recipientUid: sanitizeId(input.recipientUid),
    actorUid: sanitizeId(input.actorUid),
    actorName: (input.actorName || 'Explorer').trim().slice(0, 80) || 'Explorer',
    type: input.type,
    title: input.title.trim().slice(0, 100),
    body: input.body.trim().slice(0, 240),
    targetTab: input.targetTab,
    read: false,
    createdAt: serverTimestamp(),
  };
  if (input.relatedId) {
    payload.relatedId = sanitizeId(input.relatedId);
  }
  try {
    await addDoc(collection(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markNotificationReadDoc(notificationId: string): Promise<void> {
  const safeId = sanitizeId(notificationId);
  const path = `notifications/${safeId}`;
  try {
    await updateDoc(doc(db, 'notifications', safeId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsReadDoc(
  notifications: readonly AppNotification[]
): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    unread.slice(0, 40).forEach((item) => {
      batch.update(doc(db, 'notifications', sanitizeId(item.id)), { read: true });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export async function deleteNotificationDoc(notificationId: string): Promise<void> {
  const safeId = sanitizeId(notificationId);
  const path = `notifications/${safeId}`;
  try {
    await deleteDoc(doc(db, 'notifications', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Solo Buddy Matching ----------

function mapBuddyListingSnapshotDoc(
  docId: string,
  data: Record<string, unknown>
): BuddyListing {
  const rawScores = Array.isArray(data.blendedScores) ? data.blendedScores : [60, 60, 60, 60, 60];
  const blendedScores = [0, 1, 2, 3, 4].map((i) =>
    Number.isFinite(Number(rawScores[i])) ? Number(rawScores[i]) : 60
  ) as AxisScores;
  const pace: BuddyTravelPace =
    data.travelPace === 'Slow' || data.travelPace === 'Fast'
      ? data.travelPace
      : 'Balanced';
  return {
    id: docId,
    uid: String(data.uid || ''),
    displayName: String(data.displayName || 'Explorer'),
    ...(typeof data.photoURL === 'string' && data.photoURL
      ? { photoURL: data.photoURL }
      : {}),
    archetype: toArchetypeName(data.archetype),
    blendedScores,
    ...(typeof data.destinationId === 'string' && data.destinationId
      ? { destinationId: data.destinationId }
      : {}),
    destinationName: String(data.destinationName || ''),
    datesLabel: String(data.datesLabel || ''),
    travelPace: pace,
    vibeNote: String(data.vibeNote || ''),
    status: data.status === 'paused' ? 'paused' : 'open',
    createdAtMillis: toMillis(data.createdAt),
    updatedAtMillis: toMillis(data.updatedAt),
  };
}

export function subscribeBuddyListings(
  uid: string,
  onData: (listings: BuddyListing[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'buddyListings';
  const openMap = new Map<string, BuddyListing>();
  const ownMap = new Map<string, BuddyListing>();
  let openLoaded = false;
  let ownLoaded = !uid;

  const emitMerged = () => {
    if (!openLoaded && !ownLoaded) return;
    const merged = new Map<string, BuddyListing>();
    for (const [id, item] of openMap.entries()) merged.set(id, item);
    for (const [id, item] of ownMap.entries()) merged.set(id, item);
    const items = Array.from(merged.values());
    items.sort((a, b) => b.updatedAtMillis - a.updatedAtMillis);
    onData(items);
  };

  const unsubOpen = onSnapshot(
    query(collection(db, path), where('status', '==', 'open'), limit(50)),
    (snapshot) => {
      openMap.clear();
      snapshot.docs.forEach((d) => {
        openMap.set(d.id, mapBuddyListingSnapshotDoc(d.id, d.data() as Record<string, unknown>));
      });
      openLoaded = true;
      emitMerged();
    },
    (error) => {
      console.error(`Firestore listener error at ${path} (open):`, error);
      onError(error);
    }
  );

  let unsubOwn = () => {};
  if (uid) {
    unsubOwn = onSnapshot(
      query(collection(db, path), where('uid', '==', uid), limit(10)),
      (snapshot) => {
        ownMap.clear();
        snapshot.docs.forEach((d) => {
          ownMap.set(d.id, mapBuddyListingSnapshotDoc(d.id, d.data() as Record<string, unknown>));
        });
        ownLoaded = true;
        emitMerged();
      },
      (error) => {
        console.error(`Firestore listener error at ${path} (own):`, error);
        onError(error);
      }
    );
  }

  return () => {
    unsubOpen();
    unsubOwn();
  };
}

export async function upsertBuddyListingDoc(
  user: {
    uid: string;
    displayName: string;
    photoURL?: string;
    archetype: string;
    blendedScores: AxisScores;
  },
  input: {
    destinationId?: string;
    destinationName: string;
    datesLabel: string;
    travelPace: BuddyTravelPace;
    vibeNote: string;
    status: 'open' | 'paused';
  }
): Promise<string> {
  const listingId = sanitizeId(`buddy_${user.uid}`);
  const path = `buddyListings/${listingId}`;
  const ref = doc(db, 'buddyListings', listingId);

  try {
    const existingSnap = await getDoc(ref);
    const basePayload: Record<string, unknown> = {
      uid: user.uid,
      displayName: (user.displayName || 'Explorer').trim().slice(0, 80) || 'Explorer',
      archetype: (user.archetype || 'Culture Cartographer').trim().slice(0, 60),
      blendedScores: user.blendedScores.slice(0, 5).map((n) => Math.round(Number(n) || 60)),
      destinationName: input.destinationName.trim().slice(0, 100),
      datesLabel: input.datesLabel.trim().slice(0, 80),
      travelPace: input.travelPace,
      vibeNote: input.vibeNote.trim().slice(0, 280),
      status: input.status,
      updatedAt: serverTimestamp(),
    };
    if (user.photoURL?.trim()) {
      basePayload.photoURL = user.photoURL.trim().slice(0, 500);
    }
    if (input.destinationId?.trim()) {
      basePayload.destinationId = sanitizeId(input.destinationId).slice(0, 64);
    }

    if (existingSnap.exists()) {
      await updateDoc(ref, basePayload);
    } else {
      await setDoc(ref, {
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    }
    return listingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteBuddyListingDoc(listingId: string): Promise<void> {
  const safeId = sanitizeId(listingId);
  const path = `buddyListings/${safeId}`;
  try {
    await deleteDoc(doc(db, 'buddyListings', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeBuddyRequests(
  uid: string,
  onData: (requests: BuddyRequest[]) => void,
  onError: (err: unknown) => void
): () => void {
  if (!uid) {
    onData([]);
    return () => {};
  }
  const path = 'buddyRequests';
  const incomingMap = new Map<string, BuddyRequest>();
  const outgoingMap = new Map<string, BuddyRequest>();
  let inLoaded = false;
  let outLoaded = false;

  const mapReq = (docId: string, data: Record<string, unknown>): BuddyRequest => ({
    id: docId,
    listingId: String(data.listingId || ''),
    fromUid: String(data.fromUid || ''),
    fromName: String(data.fromName || 'Explorer'),
    ...(typeof data.fromPhotoURL === 'string' && data.fromPhotoURL
      ? { fromPhotoURL: data.fromPhotoURL }
      : {}),
    fromArchetype: toArchetypeName(data.fromArchetype),
    toUid: String(data.toUid || ''),
    toName: String(data.toName || 'Explorer'),
    destinationName: String(data.destinationName || ''),
    message: String(data.message || ''),
    status:
      data.status === 'accepted' || data.status === 'declined'
        ? data.status
        : 'pending',
    createdAtMillis: toMillis(data.createdAt),
    updatedAtMillis: toMillis(data.updatedAt),
  });

  const emitMerged = () => {
    if (!inLoaded && !outLoaded) return;
    const merged = new Map<string, BuddyRequest>();
    for (const [k, v] of incomingMap.entries()) merged.set(k, v);
    for (const [k, v] of outgoingMap.entries()) merged.set(k, v);
    const items = Array.from(merged.values());
    items.sort((a, b) => b.updatedAtMillis - a.updatedAtMillis);
    onData(items);
  };

  const unsubIn = onSnapshot(
    query(collection(db, path), where('toUid', '==', uid), limit(30)),
    (snap) => {
      incomingMap.clear();
      snap.docs.forEach((d) => incomingMap.set(d.id, mapReq(d.id, d.data() as Record<string, unknown>)));
      inLoaded = true;
      emitMerged();
    },
    (error) => {
      console.error(`Firestore listener error at ${path} (incoming):`, error);
      onError(error);
    }
  );

  const unsubOut = onSnapshot(
    query(collection(db, path), where('fromUid', '==', uid), limit(30)),
    (snap) => {
      outgoingMap.clear();
      snap.docs.forEach((d) => outgoingMap.set(d.id, mapReq(d.id, d.data() as Record<string, unknown>)));
      outLoaded = true;
      emitMerged();
    },
    (error) => {
      console.error(`Firestore listener error at ${path} (outgoing):`, error);
      onError(error);
    }
  );

  return () => {
    unsubIn();
    unsubOut();
  };
}

export async function sendBuddyRequestDoc(
  fromUser: {
    uid: string;
    displayName: string;
    photoURL?: string;
    archetype: string;
  },
  listing: BuddyListing,
  message: string
): Promise<string> {
  const reqId = sanitizeId(`breq_${fromUser.uid}_${listing.id}`);
  const path = `buddyRequests/${reqId}`;
  const notifId = sanitizeId(`notif_${Date.now()}_${fromUser.uid.slice(0, 6)}`);

  const reqPayload: Record<string, unknown> = {
    listingId: sanitizeId(listing.id),
    fromUid: fromUser.uid,
    fromName: (fromUser.displayName || 'Explorer').trim().slice(0, 80) || 'Explorer',
    fromArchetype: (fromUser.archetype || 'Culture Cartographer').trim().slice(0, 60),
    toUid: listing.uid,
    toName: listing.displayName.trim().slice(0, 80) || 'Explorer',
    destinationName: listing.destinationName.trim().slice(0, 100),
    message: message.trim().slice(0, 280),
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (fromUser.photoURL?.trim()) {
    reqPayload.fromPhotoURL = fromUser.photoURL.trim().slice(0, 500);
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'buddyRequests', reqId), reqPayload);
    batch.set(doc(db, 'notifications', notifId), {
      recipientUid: listing.uid,
      actorUid: fromUser.uid,
      actorName: reqPayload.fromName,
      type: 'buddy_request',
      title: `Buddy invite for ${listing.destinationName}`,
      body: `${reqPayload.fromName} sent a solo buddy match request.`,
      targetTab: 'buddies',
      relatedId: reqId,
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return reqId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function respondBuddyRequestDoc(
  requestItem: BuddyRequest,
  actorName: string,
  decision: 'accepted' | 'declined'
): Promise<void> {
  const safeId = sanitizeId(requestItem.id);
  const path = `buddyRequests/${safeId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'buddyRequests', safeId), {
      status: decision,
      updatedAt: serverTimestamp(),
    });
    if (decision === 'accepted' && requestItem.fromUid !== requestItem.toUid) {
      const notifId = sanitizeId(`notif_${Date.now()}_${requestItem.toUid.slice(0, 6)}`);
      batch.set(doc(db, 'notifications', notifId), {
        recipientUid: requestItem.fromUid,
        actorUid: requestItem.toUid,
        actorName: (actorName || requestItem.toName || 'Explorer').trim().slice(0, 80),
        type: 'buddy_accepted',
        title: `Buddy request accepted!`,
        body: `${actorName || requestItem.toName} accepted your match for ${requestItem.destinationName}.`,
        targetTab: 'buddies',
        relatedId: safeId,
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- Open Local Meetups ----------

function mapMeetupSnapshotDoc(
  docId: string,
  data: Record<string, unknown>
): Meetup {
  const validCategories: StampCategory[] = [
    'Food',
    'Nature',
    'Culture',
    'Adventure',
    'Nightlife',
  ];
  const category = validCategories.includes(data.category as StampCategory)
    ? (data.category as StampCategory)
    : 'Culture';
  const status =
    data.status === 'full' || data.status === 'cancelled' ? data.status : 'open';

  return {
    id: docId,
    hostId: String(data.hostId || ''),
    hostName: String(data.hostName || 'Explorer'),
    title: String(data.title || 'Traveler Meetup'),
    description: String(data.description || ''),
    ...(typeof data.groupLink === 'string' && data.groupLink
      ? { groupLink: data.groupLink }
      : {}),
    destinationName: String(data.destinationName || ''),
    spotName: String(data.spotName || ''),
    dateTimeLabel: String(data.dateTimeLabel || ''),
    category,
    maxAttendees: Number(data.maxAttendees) || 10,
    attendeeIds: Array.isArray(data.attendeeIds)
      ? data.attendeeIds.map(String).filter(Boolean)
      : [],
    status,
    createdAtMillis: toMillis(data.createdAt),
    updatedAtMillis: toMillis(data.updatedAt),
  };
}

export function subscribeMeetups(
  uid: string,
  onData: (meetups: Meetup[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'meetups';
  const openMap = new Map<string, Meetup>();
  const joinedMap = new Map<string, Meetup>();
  let openLoaded = false;
  let joinedLoaded = !uid;

  const emitMerged = () => {
    if (!openLoaded && !joinedLoaded) return;
    const merged = new Map<string, Meetup>();
    for (const [k, v] of openMap.entries()) merged.set(k, v);
    for (const [k, v] of joinedMap.entries()) merged.set(k, v);
    const items = Array.from(merged.values());
    items.sort((a, b) => b.createdAtMillis - a.createdAtMillis);
    onData(items);
  };

  const unsubOpen = onSnapshot(
    query(collection(db, path), where('status', 'in', ['open', 'full']), limit(40)),
    (snap) => {
      openMap.clear();
      snap.docs.forEach((d) =>
        openMap.set(d.id, mapMeetupSnapshotDoc(d.id, d.data() as Record<string, unknown>))
      );
      openLoaded = true;
      emitMerged();
    },
    (error) => {
      console.error(`Firestore listener error at ${path} (open):`, error);
      onError(error);
    }
  );

  let unsubJoined = () => {};
  if (uid) {
    unsubJoined = onSnapshot(
      query(collection(db, path), where('attendeeIds', 'array-contains', uid), limit(30)),
      (snap) => {
        joinedMap.clear();
        snap.docs.forEach((d) =>
          joinedMap.set(d.id, mapMeetupSnapshotDoc(d.id, d.data() as Record<string, unknown>))
        );
        joinedLoaded = true;
        emitMerged();
      },
      (error) => {
        console.error(`Firestore listener error at ${path} (joined):`, error);
        onError(error);
      }
    );
  }

  return () => {
    unsubOpen();
    unsubJoined();
  };
}

export function subscribeMeetupAttendees(
  meetupId: string,
  onData: (attendees: MeetupAttendee[]) => void,
  onError: (err: unknown) => void
): () => void {
  const safeId = sanitizeId(meetupId);
  const path = `meetups/${safeId}/attendees`;
  return onSnapshot(
    query(collection(db, 'meetups', safeId, 'attendees'), orderBy('joinedAt', 'asc'), limit(50)),
    (snapshot) => {
      const items: MeetupAttendee[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          uid: String(data.uid || d.id),
          displayName: String(data.displayName || 'Explorer'),
          ...(typeof data.photoURL === 'string' && data.photoURL
            ? { photoURL: data.photoURL }
            : {}),
          joinedAtMillis: toMillis(data.joinedAt),
        };
      });
      onData(items);
    },
    (error) => {
      console.error(`Firestore listener error at ${path}:`, error);
      onError(error);
    }
  );
}

export async function createMeetupDoc(
  host: { uid: string; displayName: string; photoURL?: string },
  input: {
    title: string;
    description: string;
    destinationName: string;
    spotName: string;
    dateTimeLabel: string;
    category: StampCategory;
    maxAttendees: number;
    groupLink?: string;
  }
): Promise<string> {
  const meetupId = `meetup_${Date.now()}`;
  const path = `meetups/${meetupId}`;
  const hostName = (host.displayName || 'Explorer').trim().slice(0, 80) || 'Explorer';
  const payload: Record<string, unknown> = {
    hostId: host.uid,
    hostName,
    title: input.title.trim().slice(0, 100),
    description: input.description.trim().slice(0, 500),
    destinationName: input.destinationName.trim().slice(0, 100),
    spotName: input.spotName.trim().slice(0, 120),
    dateTimeLabel: input.dateTimeLabel.trim().slice(0, 80),
    category: input.category,
    maxAttendees: Math.max(2, Math.min(50, Math.round(Number(input.maxAttendees) || 8))),
    attendeeIds: [host.uid],
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const linkCheck = normalizeSafeGroupLink(input.groupLink);
  if (!linkCheck.ok) {
    throw new Error(linkCheck.error);
  }
  if (linkCheck.value) {
    payload.groupLink = linkCheck.value;
  }

  const attendeePayload: Record<string, unknown> = {
    uid: host.uid,
    displayName: hostName,
    joinedAt: serverTimestamp(),
  };
  if (host.photoURL?.trim()) {
    attendeePayload.photoURL = host.photoURL.trim().slice(0, 500);
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'meetups', meetupId), payload);
    batch.set(doc(db, 'meetups', meetupId, 'attendees', host.uid), attendeePayload);
    await batch.commit();
    return meetupId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function rsvpMeetupDoc(
  meetup: Meetup,
  user: { uid: string; displayName: string; photoURL?: string }
): Promise<void> {
  const safeId = sanitizeId(meetup.id);
  const path = `meetups/${safeId}`;
  const nextCount = meetup.attendeeIds.length + 1;
  const nextStatus = nextCount >= meetup.maxAttendees ? 'full' : 'open';
  const displayName = (user.displayName || 'Explorer').trim().slice(0, 80) || 'Explorer';
  const attendeePayload: Record<string, unknown> = {
    uid: user.uid,
    displayName,
    joinedAt: serverTimestamp(),
  };
  if (user.photoURL?.trim()) {
    attendeePayload.photoURL = user.photoURL.trim().slice(0, 500);
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'meetups', safeId), {
      attendeeIds: arrayUnion(user.uid),
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'meetups', safeId, 'attendees', user.uid), attendeePayload);
    if (meetup.hostId !== user.uid) {
      const notifId = sanitizeId(`notif_${Date.now()}_${user.uid.slice(0, 6)}`);
      batch.set(doc(db, 'notifications', notifId), {
        recipientUid: meetup.hostId,
        actorUid: user.uid,
        actorName: displayName,
        type: 'meetup_rsvp',
        title: `New RSVP for ${meetup.title}`,
        body: `${displayName} is joining your ${meetup.destinationName} meetup.`,
        targetTab: 'meetups',
        relatedId: safeId,
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveMeetupDoc(meetup: Meetup, uid: string): Promise<void> {
  const safeId = sanitizeId(meetup.id);
  const path = `meetups/${safeId}`;
  const remainingCount = Math.max(1, meetup.attendeeIds.filter((id) => id !== uid).length);
  const nextStatus =
    meetup.status === 'cancelled'
      ? 'cancelled'
      : remainingCount >= meetup.maxAttendees
        ? 'full'
        : 'open';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'meetups', safeId), {
      attendeeIds: arrayRemove(uid),
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'meetups', safeId, 'attendees', uid));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelMeetupDoc(meetupId: string): Promise<void> {
  const safeId = sanitizeId(meetupId);
  const path = `meetups/${safeId}`;
  try {
    await updateDoc(doc(db, 'meetups', safeId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

