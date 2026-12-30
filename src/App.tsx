import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteOfflineMapPack,
  pruneExpiredOfflineMapPacks,
} from './services/offlineMapManager';
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import { ArchetypeRevealScreen } from './components/ArchetypeRevealScreen';
import { AuthModal } from './components/AuthModal';
import { GuestPassportPreview } from './components/GuestPassportPreview';
import { BadgeMilestoneModal } from './components/BadgeMilestoneModal';
import { BadgeShareModal } from './components/BadgeShareModal';
import { BadgeUnlockSequence } from './components/BadgeUnlockSequence';
import { DestinationDetailScreen } from './components/DestinationDetailScreen';
import { DestinationsScreen } from './components/DestinationsScreen';
import { DarkProfileScreen } from './components/DarkProfileFlow';
import { DynamicIslandCompanion } from './components/DynamicIslandCompanion';
import { ItineraryRescueScreen } from './components/ItineraryRescueScreen';
import { LiveActivitySurfacesDrawer } from './components/LiveActivitySurfacesDrawer';
import {
  LiquidGlassBottomNav,
  SlimTopHeader,
} from './components/NavigationChrome';
import { JourneyCelebrationEvent, JourneyCelebrationKind, JourneyCelebrationToast } from './components/JourneyCelebrationToast';
import { PassportScreen } from './components/PassportScreen';
import { SurpriseMePassportSection } from './components/SurpriseMePassportSection';
import { PersonalityQuizScreen } from './components/PersonalityQuizScreen';
import { StampCheckInOverlay } from './components/StampCheckInOverlay';
import { TodayTripCard } from './components/TodayTripCard';
import { TripSummaryShareModal } from './components/TripSummaryShareModal';
import { TribesScreen } from './components/TribesAndProfileScreens';
import { WelcomeAuthScreen } from './components/WelcomeAuthScreen';
import {
  computeBadgeBackStats,
  generateUniqueBadgeSerial,
  getMilestoneConfigForBadge,
  MILESTONE_BADGE_CONFIGS,
  MilestoneTier,
} from './config/milestoneBadges';
import {
  ARCHETYPES,
  calculateArchetypeFromAnswers,
  createDefaultChecklist,
  DESTINATIONS,
} from './data/karvaanData';
import {
  buildPersonalizedItinerary,
  validateItineraryOnServer,
} from './services/aiPlannerService';
import { auth } from './firebase';
import {
  addPodActivityDoc,
  addTribePostDoc,
  createItineraryDoc,
  createTribeDoc,
  createTripPodFromItineraryDoc,
  deleteItineraryDoc,
  ensureArchetypeStatsSeeded,
  ensureUserProfile,
  getItineraryDoc,
  isItineraryConflictError,
  joinTribeDoc,
  leaveTribeDoc,
  removePodMemberDoc,
  saveVibeQuizToUser,
  subscribeArchetypeStats,
  subscribePublicItineraries,
  subscribeSavedDestinations,
  subscribeSharedItinerary,
  subscribeTribes,
  subscribeUserItineraries,
  subscribeUserNotifications,
  toggleSaveDestinationDoc,
  updateItineraryDoc,
  updatePodMemberRoleDoc,
} from './services/firestoreService';
import { deletePodViaServer } from './services/tripPodService';
import {
  createBadgeWithOfflineSupport,
  enqueueOfflineOp,
  enqueuePendingBadgeReveals,
  fetchPlaceStampStatsBatch,
  flushPassportOfflineQueue,
  hasSeenTierUnlock,
  incrementPlaceStampStatWithOfflineSupport,
  loadBadgeCaptionsEnabled,
  loadBadgeHapticsEnabled,
  loadCachedBadges,
  loadCachedStamps,
  loadDistanceUnit,
  loadOfflineQueue,
  loadPendingBadgeReveals,
  loadSkipRepeatBadgeAnimations,
  loadSoundEnabledPref,
  markBadgeSharedWithOfflineSupport,
  markSeenTierUnlock,
  saveBadgeCaptionsEnabled,
  saveBadgeHapticsEnabled,
  saveDistanceUnit,
  savePendingBadgeReveals,
  saveSkipRepeatBadgeAnimations,
  saveSoundEnabledPref,
  subscribeUserBadges,
  subscribeUserStamps,
  updateStampMetaWithOfflineSupport,
  upsertStampWithOfflineSupport,
} from './services/passportService';
import {
  AppNotification,
  ArchetypeDistributionStats,
  ArchetypeName,
  AxisScores,
  BudgetTier,
  Destination,
  DistanceUnit,
  FirestoreTribe,
  ItineraryStop,
  PassportBadge,
  PassportStamp,
  SavedDestinationRecord,
  SavedItinerary,
  StopStatus,
  TripPodRole,
  UserSession,
} from './types/karvaan';
import {
  computeDayCompletionStats,
  parseGuestTripFromStorage,
} from './utils/aiItineraryHelpers';
import {
  buildCompatibilityItineraryCheckInPatch,
  isStopAlreadyVisited,
} from './utils/checkinVerification';
import {
  createCustomItinerary,
  normalizeAndValidateItinerary,
} from './utils/itineraryCrud';
import { sendBackgroundUnlockNotification } from './utils/badgeAudioHaptics';
import {
  addDaysYYYYMMDD,
  evaluateLiveActivityState,
  getDefaultLiveActivitySettings,
  LiveActivitySettings,
  loadLiveActivitySettings,
  loadTripSchedules,
  saveLiveActivitySettings,
  saveTripSchedules,
  TripScheduleOverride,
} from './utils/liveActivityEngine';
import { buildDirectionsUrl } from './utils/mapsUtils';
import {
  evaluateNewlyUnlockedBadges,
  evaluateRarityUnlock,
  formatStampDate,
  inferStopCategory,
  normalizePlaceId,
  pickStampShape,
  randomStampRotation,
} from './utils/passportUtils';
import { findExistingPodForItinerary } from './utils/tripPodUtils';

const GUEST_VIBE_STORAGE_KEY = 'karvaan_guest_vibe_v1';
const GUEST_ITINERARY_STORAGE_KEY = 'karvaan_guest_itinerary_v1';
const GUEST_STAMPS_STORAGE_KEY = 'karvaan_guest_stamps_v1';
const REDUCED_MOTION_STORAGE_KEY = 'karvaan_reduced_motion_v1';
const BADGE_CATCHUP_PREFIX = 'karvaan_badge_catchup_v3_';
const PENDING_INVITE_STORAGE_KEY = 'karvaan_pending_invite';
// Testing toggles (UI-only, never mutates Firestore):
const TEMP_UNLOCK_ALL_MILESTONES_FOR_TESTING = false;
const TEMP_UNLOCK_LEGEND_FOR_TESTING = true;
const PROTECTED_PATH_PREFIXES = [
  '/tribes',
  '/profile',
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function loadGuestStampsFromStorage(): PassportStamp[] {
  try {
    const raw = localStorage.getItem(GUEST_STAMPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PassportStamp[]) : [];
  } catch {
    return [];
  }
}

function createGuestSession(): UserSession {
  try {
    const raw = localStorage.getItem(GUEST_VIBE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserSession>;
      if (
        parsed.primaryArchetype &&
        parsed.primaryArchetype in ARCHETYPES &&
        Array.isArray(parsed.blendedScores)
      ) {
        return {
          name: 'Explorer',
          authMethod: 'guest',
          quizAnswers: parsed.quizAnswers || {},
          primaryArchetype: parsed.primaryArchetype,
          secondaryArchetype:
            parsed.secondaryArchetype &&
            parsed.secondaryArchetype in ARCHETYPES
              ? parsed.secondaryArchetype
              : parsed.primaryArchetype,
          blendedScores: parsed.blendedScores as AxisScores,
          hasCompletedQuiz: Boolean(parsed.hasCompletedQuiz),
        };
      }
    }
  } catch {
    // Ignore localStorage read errors
  }
  return {
    name: 'Explorer',
    authMethod: 'guest',
    quizAnswers: {},
    primaryArchetype: 'Culture Cartographer',
    secondaryArchetype: 'Culture Cartographer',
    blendedScores: ARCHETYPES['Culture Cartographer'].scores,
    hasCompletedQuiz: false,
  };
}

interface DestinationDetailRouteProps {
  userScores: AxisScores;
  primaryArchetype: ArchetypeName;
  isBuildingItinerary: boolean;
  savedDestinationIds: Set<string>;
  onToggleSave: (destinationId: string) => void;
  onBack: () => void;
  onBuildItinerary: (
    destination: Destination,
    daysCount: number,
    budgetTier: BudgetTier,
    customNote?: string
  ) => void;
}

const DestinationDetailRoute: React.FC<DestinationDetailRouteProps> = ({
  userScores,
  primaryArchetype,
  isBuildingItinerary,
  savedDestinationIds,
  onToggleSave,
  onBack,
  onBuildItinerary,
}) => {
  const { destinationId } = useParams<{ destinationId: string }>();
  const destination =
    DESTINATIONS.find((d) => d.id === destinationId) || DESTINATIONS[0];

  return (
    <DestinationDetailScreen
      destination={destination}
      userScores={userScores}
      primaryArchetype={primaryArchetype}
      isBuildingItinerary={isBuildingItinerary}
      isSaved={savedDestinationIds.has(destination.id)}
      onToggleSave={onToggleSave}
      onBack={onBack}
      onBuildItinerary={onBuildItinerary}
    />
  );
};

interface ProtectedRouteGateProps {
  firebaseUser: User | null;
  onOpenAuthModal: () => void;
  children: React.ReactNode;
}

const ProtectedRouteGate: React.FC<ProtectedRouteGateProps> = ({
  firebaseUser,
  onOpenAuthModal,
  children,
}) => {
  if (firebaseUser) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-[#fef8f4] pb-[108px] flex items-center justify-center px-5">
      <div className="max-w-md w-full rounded-3xl bg-white p-8 border border-[#e0c0b1]/30 ambient-shadow text-center space-y-4">
        <span className="w-12 h-12 mx-auto rounded-full bg-[#ffdbca] text-[#9c4500] flex items-center justify-center">
          <span className="material-symbols-outlined text-2xl">lock</span>
        </span>
        <div className="space-y-1.5">
          <h1 className="font-display text-xl font-bold text-[#1d1b19]">
            Sign in to continue
          </h1>
          <p className="text-sm text-[#584236]">
            Sign in with Google or Email to view your synced itineraries, travel
            tribes, and explorer profile.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAuthModal}
          className="px-6 h-11 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-sm font-semibold spring-tap cursor-pointer"
        >
          Sign In
        </button>
      </div>
    </div>
  );
};

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [session, setSession] = useState<UserSession>(() =>
    createGuestSession()
  );

  const [savedRecords, setSavedRecords] = useState<SavedDestinationRecord[]>(
    []
  );
  const [savedLoading, setSavedLoading] = useState(false);

  const [myItineraries, setMyItineraries] = useState<SavedItinerary[]>([]);
  const [guestItinerary, setGuestItinerary] = useState<SavedItinerary | null>(
    () => {
      try {
        return parseGuestTripFromStorage(
          localStorage.getItem(GUEST_ITINERARY_STORAGE_KEY)
        );
      } catch {
        return null;
      }
    }
  );
  const [guestStamps, setGuestStamps] = useState<PassportStamp[]>(() =>
    loadGuestStampsFromStorage()
  );
  const [publicItineraries, setPublicItineraries] = useState<SavedItinerary[]>(
    []
  );
  const [sharedPodItineraries, setSharedPodItineraries] = useState<
    Record<string, SavedItinerary>
  >({});
  const [itinerariesLoading, setItinerariesLoading] = useState(false);
  const [itinerariesError, setItinerariesError] = useState<string | null>(null);
  const [activeItineraryId, setActiveItineraryId] = useState<string>('');
  const [isBuildingItinerary, setIsBuildingItinerary] = useState(false);

  const [tribes, setTribes] = useState<FirestoreTribe[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [tribesLoading, setTribesLoading] = useState(false);
  const [tribesError, setTribesError] = useState<string | null>(null);
  const [focusedPodId, setFocusedPodId] = useState<string | null>(null);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const inv = params.get('invite')?.trim();
    const podId = params.get('podId')?.trim();
    const fromUrl = podId && inv ? `${podId}.${inv}` : inv || null;
    if (fromUrl) {
      try {
        window.sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, fromUrl);
      } catch {
        // Ignore storage errors
      }
      return fromUrl;
    }
    try {
      return window.sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalReason, setAuthModalReason] = useState<string | undefined>(
    undefined
  );
  const [archetypeRevealTrigger, setArchetypeRevealTrigger] = useState(0);
  const [archetypeStats, setArchetypeStats] =
    useState<ArchetypeDistributionStats | null>(null);
  const [archetypeStatsLoading, setArchetypeStatsLoading] = useState(true);
  const [justBuiltItineraryId, setJustBuiltItineraryId] = useState<string | null>(null);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [celebrationEvent, setCelebrationEvent] =
    useState<JourneyCelebrationEvent | null>(null);
  const [shareTripSummaryTarget, setShareTripSummaryTarget] =
    useState<SavedItinerary | null>(null);

  // Quick Check-ins & Passport Stamps State
  const [stamps, setStamps] = useState<PassportStamp[]>([]);
  const [badges, setBadges] = useState<PassportBadge[]>([]);
  const [placeStampCounts, setPlaceStampCounts] = useState<
    Record<string, number>
  >({});
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncingPassport, setSyncingPassport] = useState(false);
  const [reducedMotionOverride, setReducedMotionOverride] = useState<boolean>(
    () => {
      try {
        return localStorage.getItem(REDUCED_MOTION_STORAGE_KEY) === 'true';
      } catch {
        return false;
      }
    }
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    loadSoundEnabledPref()
  );
  const [hapticsEnabled, setHapticsEnabled] = useState<boolean>(() =>
    loadBadgeHapticsEnabled()
  );
  const [captionsEnabled, setCaptionsEnabled] = useState<boolean>(() =>
    loadBadgeCaptionsEnabled()
  );
  const [distanceUnit, setDistanceUnit] = useState<DistanceUnit>(() =>
    loadDistanceUnit()
  );
  const [skipRepeatAnimations, setSkipRepeatAnimations] = useState<boolean>(() =>
    loadSkipRepeatBadgeAnimations()
  );
  const [stampsSyncedOnce, setStampsSyncedOnce] = useState(false);
  const [badgesSyncedOnce, setBadgesSyncedOnce] = useState(false);
  const [pendingOverlayStamp, setPendingOverlayStamp] =
    useState<PassportStamp | null>(null);
  const [unlockedBadgeQueue, setUnlockedBadgeQueue] = useState<PassportBadge[]>(
    []
  );
  const [milestoneQueue, setMilestoneQueue] = useState<
    { badge: PassportBadge; isReplay?: boolean; isCatchUp?: boolean }[]
  >([]);
  const [shareMilestoneBadge, setShareMilestoneBadge] =
    useState<PassportBadge | null>(null);
  const [rerouteFocus, setRerouteFocus] = useState<{
    itineraryId: string;
    dayNumber: number;
    stopId: string;
  } | null>(null);

  // Dynamic Island & Today Live Activity State
  const [liveActivitySettings, setLiveActivitySettings] =
    useState<LiveActivitySettings>(() => loadLiveActivitySettings('guest'));
  const [tripSchedules, setTripSchedules] = useState<
    Record<string, TripScheduleOverride>
  >(() => loadTripSchedules('guest'));
  const [surfacesDrawerOpen, setSurfacesDrawerOpen] = useState(false);
  const [heroHandoffActive, setHeroHandoffActive] = useState(false);
  const [liveNowMs, setLiveNowMs] = useState<number>(() => Date.now());
  const [liveUserCoords, setLiveUserCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  const pendingActionRef = useRef<((user: User) => void) | null>(null);
  const pathnameRef = useRef<string>(location.pathname);
  const sessionRef = useRef<UserSession>(session);
  const authModalOpenRef = useRef<boolean>(authModalOpen);
  const pendingInviteCodeRef = useRef<string | null>(pendingInviteCode);
  const catchUpRunningForUidRef = useRef<string | null>(null);
  const catchUpAttemptedUidsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    pathnameRef.current = location.pathname;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location.pathname]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    authModalOpenRef.current = authModalOpen;
  }, [authModalOpen]);

  useEffect(() => {
    pendingInviteCodeRef.current = pendingInviteCode;
  }, [pendingInviteCode]);

  const triggerCelebration = useCallback(
    (
      kind: JourneyCelebrationKind,
      title: string,
      subtitle: string,
      accentText?: string
    ) => {
      setCelebrationEvent({
        id: `cel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind,
        title,
        subtitle,
        accentText,
      });
    },
    []
  );

  // Persist guest quiz progress locally until signed in
  useEffect(() => {
    if (firebaseUser) return;
    try {
      localStorage.setItem(
        GUEST_VIBE_STORAGE_KEY,
        JSON.stringify({
          quizAnswers: session.quizAnswers,
          primaryArchetype: session.primaryArchetype,
          secondaryArchetype: session.secondaryArchetype,
          blendedScores: session.blendedScores,
          hasCompletedQuiz: session.hasCompletedQuiz,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }, [firebaseUser, session]);

  // Persist single free guest itinerary and local stamps until signed in
  useEffect(() => {
    if (firebaseUser) return;
    try {
      if (guestItinerary) {
        localStorage.setItem(
          GUEST_ITINERARY_STORAGE_KEY,
          JSON.stringify(guestItinerary)
        );
      } else {
        localStorage.removeItem(GUEST_ITINERARY_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [firebaseUser, guestItinerary]);

  useEffect(() => {
    if (firebaseUser) return;
    try {
      localStorage.setItem(
        GUEST_STAMPS_STORAGE_KEY,
        JSON.stringify(guestStamps)
      );
    } catch {
      // Ignore storage errors
    }
  }, [firebaseUser, guestStamps]);

  useEffect(() => {
    void pruneExpiredOfflineMapPacks();
  }, []);

  // Open auth modal if guest navigates directly to a protected route URL
  useEffect(() => {
    if (!authReady || firebaseUser) return;
    if (isProtectedPath(location.pathname) && !authModalOpenRef.current) {
      pendingActionRef.current = null;
      setAuthModalReason(
        'Sign in with Google or Email to access your itineraries, travel tribes, and profile.'
      );
      setAuthModalOpen(true);
    }
  }, [authReady, firebaseUser, location.pathname]);

  // Firebase Auth Session Listener + Profile Bootstrap + Quiz Skip on Return Visits
  useEffect(() => {
    let isMounted = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!isMounted) return;
      setFirebaseUser(user);

      if (!user) {
        setSavedRecords([]);
        setMyItineraries([]);
        setPublicItineraries([]);
        setSharedPodItineraries({});
        setTribes([]);
        setNotifications([]);
        setStamps([]);
        setBadges([]);
        setStampsSyncedOnce(false);
        setBadgesSyncedOnce(false);
        setPendingSyncCount(0);
        setPendingOverlayStamp(null);
        setUnlockedBadgeQueue([]);
        setMilestoneQueue([]);
        setShareMilestoneBadge(null);
        setRerouteFocus(null);
        setActiveItineraryId('');
        setItinerariesError(null);
        setTribesError(null);
        setSavedLoading(false);
        setItinerariesLoading(false);
        setTribesLoading(false);
        setSession(createGuestSession());

        if (isProtectedPath(pathnameRef.current)) {
          navigate('/', { replace: true });
        }
        setAuthReady(true);
        return;
      }

      const authMethod: 'google' | 'email' = user.providerData.some(
        (p) => p.providerId === 'google.com'
      )
        ? 'google'
        : 'email';
      const currentSess = sessionRef.current;

      // Migrate any local guest itinerary & guest stamps into the signed-in account
      try {
        const pendingGuestTrip = parseGuestTripFromStorage(
          localStorage.getItem(GUEST_ITINERARY_STORAGE_KEY)
        );
        const pendingGuestStamps = loadGuestStampsFromStorage();
        if (pendingGuestTrip) {
          localStorage.removeItem(GUEST_ITINERARY_STORAGE_KEY);
          const migrated: SavedItinerary = {
            ...pendingGuestTrip,
            ownerId: user.uid,
            isPublic: false,
          };
          setGuestItinerary(null);
          setMyItineraries((prev) => [
            migrated,
            ...prev.filter((it) => it.id !== migrated.id),
          ]);
          setActiveItineraryId(migrated.id);
          void createItineraryDoc(user.uid, migrated).catch((err) => {
            console.error('Failed to migrate guest itinerary:', err);
          });
        }
        if (pendingGuestStamps.length > 0) {
          localStorage.removeItem(GUEST_STAMPS_STORAGE_KEY);
          setGuestStamps([]);
          for (const gs of pendingGuestStamps) {
            const migratedStamp: PassportStamp = {
              ...gs,
              user_id: user.uid,
              id: normalizePlaceId(
                `stamp_${user.uid}_${gs.itinerary_id || 'guest'}_d${gs.day_number || 1}_${gs.place_id}`
              ),
            };
            void upsertStampWithOfflineSupport(user.uid, migratedStamp).catch(
              (err) => console.error('Failed to migrate guest stamp:', err)
            );
          }
        }
      } catch {
        // Ignore guest migration storage errors
      }

      try {
        const profile = await ensureUserProfile(
          user,
          currentSess.primaryArchetype,
          'Balanced'
        );
        if (!isMounted) return;

        if (profile.vibeQuizResult) {
          const qr = profile.vibeQuizResult;
          const numericAnswers: Record<number, string> = {};
          if (qr.quizAnswers && typeof qr.quizAnswers === 'object') {
            Object.entries(qr.quizAnswers).forEach(([k, v]) => {
              const num = Number(k);
              if (!Number.isNaN(num)) {
                numericAnswers[num] = String(v);
              }
            });
          }
          const primary: ArchetypeName =
            qr.primaryArchetype in ARCHETYPES
              ? qr.primaryArchetype
              : 'Culture Cartographer';
          const secondary: ArchetypeName =
            qr.secondaryArchetype in ARCHETYPES
              ? qr.secondaryArchetype
              : primary;
          const scores: AxisScores =
            Array.isArray(qr.blendedScores) && qr.blendedScores.length === 5
              ? (qr.blendedScores as AxisScores)
              : ARCHETYPES[primary].scores;

          setSession({
            name: profile.displayName,
            email: profile.email || user.email || undefined,
            photoURL: profile.photoURL || user.photoURL || undefined,
            authMethod,
            quizAnswers: numericAnswers,
            primaryArchetype: primary,
            secondaryArchetype: secondary,
            blendedScores: scores,
            hasCompletedQuiz: true,
          });
          void ensureArchetypeStatsSeeded(primary);

          if (pendingActionRef.current) {
            const action = pendingActionRef.current;
            pendingActionRef.current = null;
            setAuthModalOpen(false);
            action(user);
          } else if (pendingInviteCodeRef.current) {
            setAuthModalOpen(false);
            if (!pathnameRef.current.startsWith('/tribes')) {
              navigate('/tribes', { replace: true });
            }
          } else if (pathnameRef.current === '/') {
            // Skip quiz on return visits
            navigate('/destinations', { replace: true });
          } else {
            setAuthModalOpen(false);
          }
        } else {
          const nextSession: UserSession = {
            ...currentSess,
            name: profile.displayName,
            email: profile.email || user.email || undefined,
            photoURL: profile.photoURL || user.photoURL || undefined,
            authMethod,
          };
          setSession(nextSession);

          if (currentSess.hasCompletedQuiz) {
            void saveVibeQuizToUser(
              user.uid,
              currentSess.quizAnswers,
              currentSess.primaryArchetype,
              currentSess.secondaryArchetype,
              currentSess.blendedScores
            ).catch((err) => console.error('Failed to sync guest quiz:', err));

            if (pendingActionRef.current) {
              const action = pendingActionRef.current;
              pendingActionRef.current = null;
              setAuthModalOpen(false);
              action(user);
            } else if (pendingInviteCodeRef.current) {
              setAuthModalOpen(false);
              if (!pathnameRef.current.startsWith('/tribes')) {
                navigate('/tribes', { replace: true });
              }
            } else if (pathnameRef.current === '/') {
              navigate('/destinations', { replace: true });
            } else {
              setAuthModalOpen(false);
            }
          } else if (pendingActionRef.current) {
            const action = pendingActionRef.current;
            pendingActionRef.current = null;
            setAuthModalOpen(false);
            action(user);
          } else if (pendingInviteCodeRef.current) {
            setAuthModalOpen(false);
            if (!pathnameRef.current.startsWith('/tribes')) {
              navigate('/tribes', { replace: true });
            }
          } else if (
            pathnameRef.current === '/' ||
            authModalOpenRef.current
          ) {
            setAuthModalOpen(false);
            if (pathnameRef.current === '/') {
              navigate('/quiz', { replace: true });
            }
          }
        }
      } catch (err) {
        console.error('Failed to load user profile:', err);
        setSession((prev) => ({
          ...prev,
          name: user.displayName || user.email?.split('@')[0] || 'Explorer',
          email: user.email || undefined,
          photoURL: user.photoURL || undefined,
          authMethod,
        }));
        if (pendingActionRef.current) {
          const action = pendingActionRef.current;
          pendingActionRef.current = null;
          setAuthModalOpen(false);
          action(user);
        } else if (pendingInviteCodeRef.current) {
          setAuthModalOpen(false);
          if (!pathnameRef.current.startsWith('/tribes')) {
            navigate('/tribes', { replace: true });
          }
        } else if (pathnameRef.current === '/') {
          navigate('/destinations', { replace: true });
        } else {
          setAuthModalOpen(false);
        }
      } finally {
        if (isMounted) {
          setAuthReady(true);
        }
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [navigate]);

  // Real-time Firestore Subscriptions (gated strictly by authReady && firebaseUser)
  useEffect(() => {
    const uid = firebaseUser?.uid;
    if (!authReady || !uid) return;

    setSavedLoading(true);
    setItinerariesLoading(true);
    setTribesLoading(true);
    setItinerariesError(null);
    setTribesError(null);

    const unsubSaved = subscribeSavedDestinations(
      uid,
      (records) => {
        setSavedRecords(records);
        setSavedLoading(false);
      },
      () => {
        setSavedLoading(false);
      }
    );

    const unsubMyItins = subscribeUserItineraries(
      uid,
      (items) => {
        setMyItineraries(items);
        setItinerariesLoading(false);
      },
      () => {
        setItinerariesError(
          'Could not sync your itineraries. Check your connection.'
        );
        setItinerariesLoading(false);
      }
    );

    const unsubPublicItins = subscribePublicItineraries(
      (items) => {
        setPublicItineraries(items);
      },
      () => {
        // Non-blocking if public routes fail
      }
    );

    const unsubTribes = subscribeTribes(
      uid,
      (items) => {
        setTribes(items);
        setTribesLoading(false);
      },
      () => {
        setTribesError('Could not load travel tribes & Trip Pods.');
        setTribesLoading(false);
      }
    );

    const unsubNotifications = subscribeUserNotifications(
      uid,
      (items) => {
        setNotifications(items);
      },
      () => {
        // Non-blocking if notifications listener fails
      }
    );

    // Load offline-cached passport stamps & badges immediately, then attach live listeners
    setStamps(loadCachedStamps(uid));
    setBadges(loadCachedBadges(uid));
    setStampsSyncedOnce(false);
    setBadgesSyncedOnce(false);
    setPendingSyncCount(loadOfflineQueue(uid).length);

    const unsubStamps = subscribeUserStamps(
      uid,
      (nextStamps) => {
        setStamps(nextStamps);
        setStampsSyncedOnce(true);
      },
      () => {
        setStampsSyncedOnce(true);
      }
    );

    const unsubBadges = subscribeUserBadges(
      uid,
      (nextBadges) => {
        setBadges(nextBadges);
        setBadgesSyncedOnce(true);
      },
      () => {
        setBadgesSyncedOnce(true);
      }
    );

    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      void flushPassportOfflineQueue(uid).then((res) => {
        setPendingSyncCount(res.remainingCount);
      });

      const pendingReveals = loadPendingBadgeReveals(uid);
      if (pendingReveals.length > 0) {
        savePendingBadgeReveals(uid, []);
        setMilestoneQueue((prev) => {
          const existingIds = new Set(prev.map((i) => i.badge.id));
          const merged = [
            ...prev,
            ...pendingReveals
              .filter((r) => !existingIds.has(r.badge.id))
              .map((r) => ({
                badge: r.badge,
                isReplay: hasSeenTierUnlock(uid, r.badge.tier || 1),
                isCatchUp: Boolean(r.isCatchUp),
              })),
          ];
          return merged;
        });
      }
    }

    return () => {
      unsubSaved();
      unsubMyItins();
      unsubPublicItins();
      unsubTribes();
      unsubNotifications();
      unsubStamps();
      unsubBadges();
    };
  }, [authReady, firebaseUser?.uid]);

  // Real-time shared itinerary subscriptions for active Trip Pod memberships
  useEffect(() => {
    const uid = firebaseUser?.uid;
    if (!authReady || !uid) {
      setSharedPodItineraries({});
      return;
    }

    const activeSharedItinIds = Array.from(
      new Set(
        tribes
          .filter(
            (t) =>
              t.isTripPod &&
              t.itineraryId &&
              t.ownerId !== uid &&
              t.memberIds.includes(uid)
          )
          .map((t) => t.itineraryId!)
      )
    );

    const activeSet = new Set(activeSharedItinIds);
    setSharedPodItineraries((prev) => {
      let changed = false;
      const next: Record<string, SavedItinerary> = {};
      for (const [id, itin] of Object.entries(prev)) {
        if (activeSet.has(id)) {
          next[id] = itin;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    const unsubs = activeSharedItinIds.map((itinId) =>
      subscribeSharedItinerary(
        itinId,
        (item) => {
          setSharedPodItineraries((prev) => {
            if (!item) {
              if (!(itinId in prev)) return prev;
              const copy = { ...prev };
              delete copy[itinId];
              return copy;
            }
            return { ...prev, [itinId]: item };
          });
        },
        () => {
          setSharedPodItineraries((prev) => {
            if (!(itinId in prev)) return prev;
            const copy = { ...prev };
            delete copy[itinId];
            return copy;
          });
        }
      )
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, firebaseUser?.uid, tribes]);

  // One-time catch-up migration: evaluate existing stamp counts against 50/100/200 tiers
  useEffect(() => {
    const uid = firebaseUser?.uid;
    if (!authReady || !uid || !stampsSyncedOnce || !badgesSyncedOnce) return;
    if (catchUpRunningForUidRef.current === uid) return;
    if (catchUpAttemptedUidsRef.current.has(uid)) return;

    const catchupKey = `${BADGE_CATCHUP_PREFIX}${uid}`;
    let alreadyRan = false;
    try {
      alreadyRan = localStorage.getItem(catchupKey) === 'true';
    } catch {
      alreadyRan = false;
    }
    if (alreadyRan) {
      catchUpAttemptedUidsRef.current.add(uid);
      return;
    }

    catchUpAttemptedUidsRef.current.add(uid);
    try {
      localStorage.setItem(catchupKey, 'true');
    } catch {
      // Ignore storage errors
    }

    const catchUpBadges = evaluateNewlyUnlockedBadges(stamps, badges, '', uid).filter(
      (b) => b.badge_type !== 'city_explorer'
    );
    if (catchUpBadges.length === 0) {
      return;
    }

    catchUpRunningForUidRef.current = uid;
    setBadges((prev) => [...catchUpBadges, ...prev]);

    void (async () => {
      try {
        for (const b of catchUpBadges) {
          await createBadgeWithOfflineSupport(uid, b);
        }
      } catch (err) {
        console.error('Milestone catch-up sync failed:', err);
      } finally {
        if (catchUpRunningForUidRef.current === uid) {
          catchUpRunningForUidRef.current = null;
        }
        setPendingSyncCount(loadOfflineQueue(uid).length);
      }
    })();

    const onlineNow =
      isOnline && (typeof navigator === 'undefined' || navigator.onLine !== false);
    if (!onlineNow) {
      enqueuePendingBadgeReveals(
        uid,
        catchUpBadges.map((badge) => ({ badge, isCatchUp: true }))
      );
      return;
    }

    setMilestoneQueue((prev) => {
      const existingIds = new Set(prev.map((i) => i.badge.id));
      const added = catchUpBadges
        .filter((b) => !existingIds.has(b.id))
        .map((badge) => ({
          badge,
          isReplay: false,
          isCatchUp: true,
        }));
      return [...prev, ...added];
    });
  }, [authReady, firebaseUser?.uid, stampsSyncedOnce, badgesSyncedOnce, stamps, badges, isOnline]);

  // Monitor connectivity and auto-sync offline check-ins when back online
  useEffect(() => {
    const uid = firebaseUser?.uid;
    const handleOnline = () => {
      setIsOnline(true);
      if (uid) {
        setSyncingPassport(true);
        void flushPassportOfflineQueue(uid)
          .then((res) => {
            setPendingSyncCount(res.remainingCount);
            setStamps(loadCachedStamps(uid));
            setBadges(loadCachedBadges(uid));
          })
          .finally(() => setSyncingPassport(false));

        const pendingReveals = loadPendingBadgeReveals(uid);
        if (pendingReveals.length > 0) {
          savePendingBadgeReveals(uid, []);
          setMilestoneQueue((prev) => {
            const existingIds = new Set(prev.map((i) => i.badge.id));
            return [
              ...prev,
              ...pendingReveals
                .filter((r) => !existingIds.has(r.badge.id))
                .map((r) => ({
                  badge: r.badge,
                  isReplay: hasSeenTierUnlock(uid, r.badge.tier || 1),
                  isCatchUp: Boolean(r.isCatchUp),
                })),
            ];
          });
        }
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [firebaseUser?.uid]);

  // Live Firestore Archetype Distribution for Rarity Badge (public non-PII aggregate doc)
  useEffect(() => {
    if (!authReady) return;
    setArchetypeStatsLoading(true);
    const unsubStats = subscribeArchetypeStats(
      (stats) => {
        setArchetypeStats(stats);
        setArchetypeStatsLoading(false);
      },
      () => {
        setArchetypeStatsLoading(false);
      }
    );
    return () => unsubStats();
  }, [authReady]);

  const savedDestinationIds = useMemo(
    () => new Set(savedRecords.map((r) => r.destinationId)),
    [savedRecords]
  );

  const sharedItinerariesById = useMemo(() => {
    const map: Record<string, SavedItinerary> = { ...sharedPodItineraries };
    myItineraries.forEach((it) => {
      map[it.id] = it;
    });
    return map;
  }, [myItineraries, sharedPodItineraries]);

  const allAvailableItineraries = useMemo(() => {
    const map = new Map<string, SavedItinerary>();
    if (!firebaseUser && guestItinerary) {
      map.set(guestItinerary.id, guestItinerary);
    }
    myItineraries.forEach((it) => map.set(it.id, it));
    Object.values(sharedPodItineraries).forEach((it) => {
      if (!map.has(it.id)) {
        map.set(it.id, it);
      }
    });
    publicItineraries.forEach((it) => {
      if (!map.has(it.id)) {
        map.set(it.id, it);
      }
    });
    return Array.from(map.values());
  }, [firebaseUser, guestItinerary, myItineraries, sharedPodItineraries, publicItineraries]);

  const activeItinerary = useMemo(() => {
    if (allAvailableItineraries.length === 0) return null;
    return (
      allAvailableItineraries.find((it) => it.id === activeItineraryId) ||
      (!firebaseUser ? guestItinerary : null) ||
      myItineraries[0] ||
      allAvailableItineraries[0]
    );
  }, [
    allAvailableItineraries,
    activeItineraryId,
    firebaseUser,
    guestItinerary,
    myItineraries,
  ]);

  useEffect(() => {
    if (!activeItinerary || !isOnline) return;
    const stopIds = activeItinerary.days.flatMap((d) =>
      d.stops.map((st) => st.placeId || st.id)
    );
    if (stopIds.length === 0) return;
    void fetchPlaceStampStatsBatch(stopIds).then((counts) => {
      if (Object.keys(counts).length > 0) {
        setPlaceStampCounts((prev) => ({ ...prev, ...counts }));
      }
    });
  }, [activeItinerary, isOnline]);

  const primaryScores = useMemo(
    () => calculateArchetypeFromAnswers(session.quizAnswers).scores,
    [session.quizAnswers]
  );

  // Load/save per-user Live Activity preferences & trip schedule overrides
  const liveUid = firebaseUser?.uid || 'guest';
  useEffect(() => {
    setLiveActivitySettings(loadLiveActivitySettings(liveUid));
    setTripSchedules(loadTripSchedules(liveUid));
  }, [liveUid]);

  const updateLiveActivitySettings = useCallback(
    (patch: Partial<LiveActivitySettings>) => {
      setLiveActivitySettings((prev) => {
        const next = { ...prev, ...patch };
        saveLiveActivitySettings(liveUid, next);
        return next;
      });
    },
    [liveUid]
  );

  // Silent geolocation listener when permission is already granted
  useEffect(() => {
    if (
      !liveActivitySettings.locationEnabled ||
      typeof navigator === 'undefined' ||
      !('permissions' in navigator) ||
      !('geolocation' in navigator)
    ) {
      return;
    }
    let mounted = true;
    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((res) => {
        if (!mounted || res.state !== 'granted') return;
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (!mounted) return;
            setLiveUserCoords({
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            });
          },
          () => {
            // Keep null gracefully
          },
          { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 }
        );
      })
      .catch(() => {
        // Permissions API unsupported
      });
    return () => {
      mounted = false;
    };
  }, [liveActivitySettings.locationEnabled]);

  const liveActivityEvaluation = useMemo(
    () =>
      evaluateLiveActivityState({
        itineraries: allAvailableItineraries,
        tripSchedules,
        settings: liveActivitySettings,
        primaryArchetype: session.primaryArchetype,
        isOnline,
        userCoords: liveUserCoords,
        nowMs: liveNowMs,
      }),
    [
      allAvailableItineraries,
      tripSchedules,
      liveActivitySettings,
      session.primaryArchetype,
      isOnline,
      liveUserCoords,
      liveNowMs,
    ]
  );

  // Periodic tick: 1s during End-of-Day 2-minute countdown, 30s otherwise
  useEffect(() => {
    const intervalMs =
      liveActivityEvaluation.phase === 'day_complete' ? 1000 : 30000;
    const timer = window.setInterval(() => {
      setLiveNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [liveActivityEvaluation.phase]);

  // Track End-of-Day 2-minute countdown start & proactive 8h ActivityKit renewal
  useEffect(() => {
    if (
      liveActivityEvaluation.phase === 'day_complete' &&
      !liveActivitySettings.endOfDayCompletedAtMs
    ) {
      updateLiveActivitySettings({ endOfDayCompletedAtMs: Date.now() });
    } else if (
      liveActivityEvaluation.phase !== 'day_complete' &&
      liveActivitySettings.endOfDayCompletedAtMs
    ) {
      updateLiveActivitySettings({ endOfDayCompletedAtMs: null });
    }
  }, [
    liveActivityEvaluation.phase,
    liveActivitySettings.endOfDayCompletedAtMs,
    updateLiveActivitySettings,
  ]);

  useEffect(() => {
    if (
      liveActivityEvaluation.islandVisible &&
      !liveActivitySettings.eightHourSessionStartedAt
    ) {
      updateLiveActivitySettings({ eightHourSessionStartedAt: Date.now() });
    } else if (
      liveActivityEvaluation.islandVisible &&
      liveActivityEvaluation.contentState?.needsEightHourRestart
    ) {
      // Automatically renew before 8-hour ActivityKit OS termination limit
      updateLiveActivitySettings({ eightHourSessionStartedAt: Date.now() });
    }
  }, [
    liveActivityEvaluation.islandVisible,
    liveActivityEvaluation.contentState?.needsEightHourRestart,
    liveActivitySettings.eightHourSessionStartedAt,
    updateLiveActivitySettings,
  ]);

  const requireAuth = (reason: string, action: (user: User) => void) => {
    if (firebaseUser) {
      action(firebaseUser);
      return;
    }
    pendingActionRef.current = action;
    setAuthModalReason(reason);
    setAuthModalOpen(true);
  };

  const handleProtectedRouteNavigate = (targetPath: string) => {
    if (firebaseUser) {
      navigate(targetPath);
      return;
    }
    requireAuth(
      'Sign in with Google or Email to access your itineraries, travel tribes, and profile.',
      () => navigate(targetPath)
    );
  };

  const handleCompleteQuiz = (answers: Record<number, string>) => {
    const { primary, scores } = calculateArchetypeFromAnswers(answers);
    setSession((prev) => ({
      ...prev,
      quizAnswers: answers,
      primaryArchetype: primary,
      secondaryArchetype: primary,
      blendedScores: scores,
      hasCompletedQuiz: true,
    }));

    if (firebaseUser) {
      void saveVibeQuizToUser(
        firebaseUser.uid,
        answers,
        primary,
        primary,
        scores
      ).catch((err) => console.error('Failed to save Vibe Quiz:', err));
    }
    setArchetypeRevealTrigger((prev) => prev + 1);
    navigate('/discover');
  };

  const handleSelectDestination = (dest: Destination) => {
    navigate(`/destinations/${dest.id}`);
  };

  const handleToggleSaveDestination = (destinationId: string) => {
    requireAuth('Sign in to bookmark destinations to your profile.', (user) => {
      const currentlySaved = savedDestinationIds.has(destinationId);
      void toggleSaveDestinationDoc(
        user.uid,
        destinationId,
        currentlySaved
      ).catch((err) => console.error('Save toggle failed:', err));
    });
  };

  const executeBuildItinerary = async (
    user: User | null,
    destination: Destination,
    daysCount: number,
    budgetTier: BudgetTier,
    customNote?: string
  ) => {
    if (isBuildingItinerary) return;
    setIsBuildingItinerary(true);
    setItinerariesError(null);

    try {
      const result = await buildPersonalizedItinerary({
        destination,
        daysCount,
        budgetTier,
        primaryArchetype: session.primaryArchetype,
        secondaryArchetype: session.secondaryArchetype,
        blendedScores: session.blendedScores,
        customNote,
      });

      const newItin: SavedItinerary = {
        ...result.itinerary,
        ownerId: user ? user.uid : 'guest',
        title: `${destination.name} · ${daysCount} Days`,
        isPublic: false,
      };

      if (!user) {
        setGuestItinerary(newItin);
        setActiveItineraryId(newItin.id);
        setJustBuiltItineraryId(newItin.id);
        navigate('/itineraries');
        triggerCelebration(
          'trip_built',
          result.aiGenerated ? 'AI Itinerary Crafted!' : 'Itinerary Built!',
          result.fallbackNotice ||
            `${destination.name} · ${daysCount} days tuned for ${session.primaryArchetype}`,
          'Guest Preview'
        );
        return;
      }

      setMyItineraries((prev) => [
        newItin,
        ...prev.filter((it) => it.id !== newItin.id),
      ]);
      setActiveItineraryId(newItin.id);
      setJustBuiltItineraryId(newItin.id);
      navigate('/itineraries');
      triggerCelebration(
        'trip_built',
        result.aiGenerated ? 'AI Itinerary Crafted!' : 'Itinerary Built!',
        result.fallbackNotice ||
          `${destination.name} · ${daysCount} days tuned for ${session.primaryArchetype}`,
        `${daysCount} Days`
      );

      void createItineraryDoc(user.uid, newItin).catch((err) => {
        console.error('Create itinerary failed:', err);
        setMyItineraries((prev) =>
          prev.map((it) =>
            it.id === newItin.id
              ? { ...it, syncError: true, lastSyncedAt: 'Not synced' }
              : it
          )
        );
        enqueueOfflineOp(user.uid, {
          id: `itin_${newItin.id}`,
          type: 'update_itinerary',
          payload: newItin,
        });
        setPendingSyncCount(loadOfflineQueue(user.uid).length);
        setItinerariesError(
          'Could not save new itinerary to cloud. Tap Retry Sync to try again.'
        );
      });
    } finally {
      setIsBuildingItinerary(false);
    }
  };

  const handleBuildItinerary = (
    destination: Destination,
    daysCount: number,
    budgetTier: BudgetTier,
    customNote?: string
  ) => {
    if (!firebaseUser) {
      if (!guestItinerary) {
        void executeBuildItinerary(
          null,
          destination,
          daysCount,
          budgetTier,
          customNote
        );
        return;
      }
      requireAuth(
        "You've built your free guest trip! Sign in with Google or Email to create unlimited trips and sync across devices.",
        (user) => {
          void executeBuildItinerary(
            user,
            destination,
            daysCount,
            budgetTier,
            customNote
          );
        }
      );
      return;
    }

    void executeBuildItinerary(
      firebaseUser,
      destination,
      daysCount,
      budgetTier,
      customNote
    );
  };

  const handleCreateCustomItinerary = (params: {
    destinationId: string;
    destinationName: string;
    title?: string;
    subtitle?: string;
    daysCount: number;
    budgetTier: BudgetTier;
    startDate?: string;
    endDate?: string;
  }) => {
    const destObj = DESTINATIONS.find((d) => d.id === params.destinationId);
    const budgetCap =
      (destObj?.dailyBudget?.[params.budgetTier] || 3500) * params.daysCount;

    const createForUser = (user: User | null) => {
      const created = createCustomItinerary({
        ownerId: user ? user.uid : 'guest',
        destinationId: params.destinationId,
        destinationName: params.destinationName,
        title: params.title,
        subtitle: params.subtitle,
        daysCount: params.daysCount,
        budgetTier: params.budgetTier,
        budgetCap,
        startDate: params.startDate,
        endDate: params.endDate,
        checklist: createDefaultChecklist(params.destinationId),
      });
      if (!created.ok) {
        setItinerariesError(created.error);
        return;
      }

      const newItin = created.itinerary;
      setItinerariesError(null);

      if (!user) {
        setGuestItinerary(newItin);
        setActiveItineraryId(newItin.id);
        navigate('/itineraries');
        return;
      }

      setMyItineraries((prev) => [
        newItin,
        ...prev.filter((it) => it.id !== newItin.id),
      ]);
      setActiveItineraryId(newItin.id);
      navigate('/itineraries');

      void (async () => {
        try {
          const validation = await validateItineraryOnServer(newItin);
          if (!validation.valid) {
            setItinerariesError(
              validation.error || 'Could not validate new itinerary.'
            );
            setMyItineraries((prev) => prev.filter((it) => it.id !== newItin.id));
            return;
          }
          await createItineraryDoc(user.uid, validation.itinerary);
        } catch (err) {
          console.error('Create custom itinerary failed:', err);
          setMyItineraries((prev) =>
            prev.map((it) =>
              it.id === newItin.id
                ? { ...it, syncError: true, lastSyncedAt: 'Not synced' }
                : it
            )
          );
          enqueueOfflineOp(user.uid, {
            id: `itin_${newItin.id}`,
            type: 'update_itinerary',
            payload: newItin,
          });
          setPendingSyncCount(loadOfflineQueue(user.uid).length);
          setItinerariesError(
            'Could not save new trip to cloud. Tap Retry Sync to try again.'
          );
        }
      })();
    };

    if (!firebaseUser) {
      if (!guestItinerary) {
        createForUser(null);
        return;
      }
      requireAuth(
        "You've built your free guest trip! Sign in with Google or Email to create unlimited custom trips and sync across devices.",
        (user) => createForUser(user)
      );
      return;
    }

    createForUser(firebaseUser);
  };

  const handleUpdateItinerary = (updated: SavedItinerary) => {
    const validatedLocal = normalizeAndValidateItinerary(updated);
    if (!validatedLocal.ok) {
      setItinerariesError(validatedLocal.error);
      return;
    }
    const cleanUpdated = validatedLocal.itinerary;

    if (!firebaseUser) {
      if (guestItinerary && cleanUpdated.id === guestItinerary.id) {
        setItinerariesError(null);
        setGuestItinerary({
          ...cleanUpdated,
          ownerId: 'guest',
          isPublic: false,
          syncError: false,
          lastSyncedAt: 'Saved locally on this device',
        });
      }
      return;
    }

    const uid = firebaseUser.uid;
    const prevItin = myItineraries.find((it) => it.id === cleanUpdated.id);
    setItinerariesError(null);
    setMyItineraries((prev) =>
      prev.map((it) =>
        it.id === cleanUpdated.id ? { ...cleanUpdated, syncError: false } : it
      )
    );
    if (!isOnline) {
      setMyItineraries((prev) =>
        prev.map((it) =>
          it.id === cleanUpdated.id
            ? { ...cleanUpdated, syncError: true, lastSyncedAt: 'Sync paused' }
            : it
        )
      );
      enqueueOfflineOp(uid, {
        id: `itin_${cleanUpdated.id}`,
        type: 'update_itinerary',
        payload: cleanUpdated,
      });
      setPendingSyncCount(loadOfflineQueue(uid).length);
      return;
    }

    void (async () => {
      try {
        const serverCheck = await validateItineraryOnServer(cleanUpdated);
        if (!serverCheck.valid) {
          const serverError =
            serverCheck.error || 'Could not validate itinerary changes.';
          const latest = await getItineraryDoc(cleanUpdated.id).catch(() => null);
          if (latest) {
            setMyItineraries((prev) =>
              prev.map((it) => (it.id === latest.id ? latest : it))
            );
          }
          setItinerariesError(serverError);
          return;
        }

        const hydrated = {
          ...serverCheck.itinerary,
          updatedAtMillis: cleanUpdated.updatedAtMillis,
        };
        await updateItineraryDoc(hydrated);

        const linkedPod = findExistingPodForItinerary(tribes, hydrated.id);
        if (linkedPod && linkedPod.ownerId === uid && prevItin) {
          const prevStops = prevItin.days.flatMap((d) =>
            d.stops.map((s) => ({ day: d.dayNumber, stop: s }))
          );
          const nextStops = hydrated.days.flatMap((d) =>
            d.stops.map((s) => ({ day: d.dayNumber, stop: s }))
          );
          const prevIds = new Set(prevStops.map((x) => x.stop.id));
          const nextIds = new Set(nextStops.map((x) => x.stop.id));
          const added = nextStops.find((x) => !prevIds.has(x.stop.id));
          const removed = prevStops.find((x) => !nextIds.has(x.stop.id));
          const actor = {
            uid,
            displayName: session.name,
            photoURL: session.photoURL,
          };
          if (added) {
            void addPodActivityDoc(linkedPod.id, actor, {
              actionType: 'stop_added',
              summary: `${session.name} added "${added.stop.title}" to Day ${added.day}`,
              stopId: added.stop.id,
              placeId: added.stop.placeId,
            });
          } else if (removed) {
            void addPodActivityDoc(linkedPod.id, actor, {
              actionType: 'stop_removed',
              summary: `${session.name} removed "${removed.stop.title}" from Day ${removed.day}`,
              stopId: removed.stop.id,
              placeId: removed.stop.placeId,
            });
          } else {
            const moved = nextStops.find((n) => {
              const old = prevStops.find((p) => p.stop.id === n.stop.id);
              return old && old.day !== n.day;
            });
            if (moved) {
              void addPodActivityDoc(linkedPod.id, actor, {
                actionType: 'stop_moved',
                summary: `${session.name} moved "${moved.stop.title}" to Day ${moved.day}`,
                stopId: moved.stop.id,
              });
            } else {
              const reorderedDay = hydrated.days.find((nextDay) => {
                const prevDay = prevItin.days.find(
                  (d) => d.dayNumber === nextDay.dayNumber
                );
                if (!prevDay || prevDay.stops.length !== nextDay.stops.length) {
                  return false;
                }
                const prevOrder = prevDay.stops.map((s) => s.id).join(',');
                const nextOrder = nextDay.stops.map((s) => s.id).join(',');
                return prevOrder !== nextOrder;
              });
              if (reorderedDay) {
                void addPodActivityDoc(linkedPod.id, actor, {
                  actionType: 'stops_reordered',
                  summary: `${session.name} reordered stops on Day ${reorderedDay.dayNumber}`,
                });
              } else {
                const timeChanged = nextStops.find((n) => {
                  const old = prevStops.find((p) => p.stop.id === n.stop.id);
                  return old && old.day === n.day && old.stop.time !== n.stop.time;
                });
                if (timeChanged) {
                  void addPodActivityDoc(linkedPod.id, actor, {
                    actionType: 'stop_time_updated',
                    summary: `${session.name} rescheduled "${timeChanged.stop.title}" to ${timeChanged.stop.time}`,
                    stopId: timeChanged.stop.id,
                  });
                }
              }
            }
          }
        }
      } catch (err) {
        if (isItineraryConflictError(err)) {
          const latest =
            err.latest ||
            (await getItineraryDoc(cleanUpdated.id).catch(() => null));
          if (latest) {
            setMyItineraries((prev) =>
              prev.map((it) => (it.id === latest.id ? latest : it))
            );
          }
          setItinerariesError(err.message);
          return;
        }
        console.error('Update itinerary failed:', err);
        setMyItineraries((prev) =>
          prev.map((it) =>
            it.id === cleanUpdated.id
              ? { ...cleanUpdated, syncError: true, lastSyncedAt: 'Sync paused' }
              : it
          )
        );
        enqueueOfflineOp(uid, {
          id: `itin_${cleanUpdated.id}`,
          type: 'update_itinerary',
          payload: cleanUpdated,
        });
        setPendingSyncCount(loadOfflineQueue(uid).length);
      }
    })();
  };

  const handleToggleReducedMotion = () => {
    setReducedMotionOverride((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(REDUCED_MOTION_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      saveSoundEnabledPref(next);
      return next;
    });
  };

  const handleToggleHaptics = () => {
    setHapticsEnabled((prev) => {
      const next = !prev;
      saveBadgeHapticsEnabled(next);
      return next;
    });
  };

  const handleToggleCaptions = () => {
    setCaptionsEnabled((prev) => {
      const next = !prev;
      saveBadgeCaptionsEnabled(next);
      return next;
    });
  };

  const handleToggleDistanceUnit = () => {
    setDistanceUnit((prev) => {
      const next: DistanceUnit = prev === 'km' ? 'mi' : 'km';
      saveDistanceUnit(next);
      return next;
    });
  };

  const handleToggleSkipRepeat = () => {
    setSkipRepeatAnimations((prev) => {
      const next = !prev;
      saveSkipRepeatBadgeAnimations(next);
      return next;
    });
  };

  const handleReplayMilestoneBadge = (badge: PassportBadge) => {
    setMilestoneQueue((prev) => {
      if (prev.some((item) => item.badge.id === badge.id)) return prev;
      return [...prev, { badge, isReplay: true, isCatchUp: false }];
    });
  };

  const handleMarkBadgeShared = (badgeId: string) => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    setBadges((prev) =>
      prev.map((b) => (b.id === badgeId ? { ...b, shared: true } : b))
    );
    if (badgeId.startsWith('temp_test_badge_')) {
      return;
    }
    void markBadgeSharedWithOfflineSupport(uid, badgeId).finally(() => {
      setPendingSyncCount(loadOfflineQueue(uid).length);
    });
  };

  const handleCheckInStop = ({
    itinerary,
    dayNumber,
    stop,
    verified,
    checkedInAt,
    distanceMeters,
    accuracyMeters,
  }: {
    itinerary: SavedItinerary;
    dayNumber: number;
    stop: ItineraryStop;
    verified: boolean;
    checkedInAt?: string;
    distanceMeters?: number;
    accuracyMeters?: number;
  }) => {
    const uid = firebaseUser?.uid || 'guest';
    const liveStop =
      itinerary.days
        .find((d) => d.dayNumber === dayNumber)
        ?.stops.find((s) => s.id === stop.id) || stop;

    if (isStopAlreadyVisited(liveStop)) {
      return;
    }

    const isVerifiedGps = Boolean(firebaseUser && verified && checkedInAt);
    const nowIso = checkedInAt || new Date().toISOString();
    const patched = buildCompatibilityItineraryCheckInPatch({
      itinerary,
      dayNumber,
      stopId: stop.id,
      verified: isVerifiedGps,
      checkedInAt: nowIso,
      distanceMeters,
      accuracyMeters,
    });
    if (!patched.updated || patched.alreadyVisited) {
      return;
    }

    const activeStampsList = firebaseUser ? stamps : guestStamps;
    const category = inferStopCategory(liveStop);
    const safePlaceId = normalizePlaceId(liveStop.placeId || liveStop.id);
    const stampId = normalizePlaceId(
      `stamp_${uid}_${itinerary.id}_d${dayNumber}_${liveStop.id}`
    );
    const stampType = pickStampShape(safePlaceId, category);
    const rotation = randomStampRotation();
    const { rarity, rarity_title } = evaluateRarityUnlock({
      category,
      stopTime: liveStop.time,
      timestampIso: nowIso,
      existingStamps: activeStampsList,
    });

    const draftStamp: PassportStamp = {
      id: stampId,
      user_id: uid,
      place_id: safePlaceId,
      place_name: liveStop.title,
      city: itinerary.destinationName,
      timestamp: nowIso,
      verified: isVerifiedGps,
      stamp_type: stampType,
      rarity,
      rarity_title,
      category,
      rotation,
      status: 'visited',
      itinerary_id: itinerary.id,
      day_number: dayNumber,
      synced: false,
    };

    handleUpdateItinerary(patched.updated);
    setPendingOverlayStamp(draftStamp);
  };

  const postTribeActivity = async (uid: string, text: string) => {
    const joinedTribes = tribes
      .filter((t) => !t.isTripPod && t.memberIds.includes(uid))
      .slice(0, 3);
    if (joinedTribes.length === 0) return;

    const userMeta = {
      uid,
      displayName: session.name,
      photoURL: session.photoURL,
    };

    for (const tribe of joinedTribes) {
      if (!isOnline) {
        enqueueOfflineOp(uid, {
          id: `tribe_${tribe.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          type: 'tribe_post',
          tribeId: tribe.id,
          user: userMeta,
          text,
        });
      } else {
        try {
          await addTribePostDoc(tribe.id, userMeta, text);
        } catch {
          enqueueOfflineOp(uid, {
            id: `tribe_${tribe.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: 'tribe_post',
            tribeId: tribe.id,
            user: userMeta,
            text,
          });
        }
      }
    }
  };

  const handleSaveStampToPassport = (
    stamp: PassportStamp,
    extra: { note: string; photo_url?: string }
  ) => {
    const finalStamp: PassportStamp = {
      ...stamp,
      note: extra.note || undefined,
      photo_url: extra.photo_url || undefined,
      status: 'visited',
    };

    const targetItin = allAvailableItineraries.find(
      (it) => it.id === finalStamp.itinerary_id
    );
    const completionStats =
      targetItin && finalStamp.day_number
        ? computeDayCompletionStats(targetItin.days, finalStamp.day_number)
        : null;

    if (!firebaseUser) {
      const nextGuestStamps = [
        finalStamp,
        ...guestStamps.filter((s) => s.id !== finalStamp.id),
      ];
      setGuestStamps(nextGuestStamps);
      setPendingOverlayStamp(null);

      const visitedCount = nextGuestStamps.filter(
        (s) => s.status !== 'skipped'
      ).length;
      if (completionStats?.isTripComplete) {
        triggerCelebration(
          'trip_complete',
          'Full Trip Completed!',
          `Every stop in ${finalStamp.city} visited. Sign in to preserve your Passport.`,
          '100%'
        );
      } else if (completionStats?.isDayComplete) {
        triggerCelebration(
          'day_complete',
          `Day ${finalStamp.day_number} Wrapped!`,
          `All stops on Day ${finalStamp.day_number} in ${finalStamp.city} completed.`,
          '100%'
        );
      } else if (visitedCount === 1) {
        triggerCelebration(
          'first_stamp',
          'First Travel Stamp!',
          `${finalStamp.place_name} stamped locally. Sign in anytime to sync.`,
          finalStamp.city
        );
      }
      return;
    }

    const uid = firebaseUser.uid;
    const nextStamps = [
      finalStamp,
      ...stamps.filter((s) => s.id !== finalStamp.id),
    ];
    setStamps(nextStamps);
    setPendingOverlayStamp(null);

    const visitedCount = nextStamps.filter(
      (s) => s.status !== 'skipped'
    ).length;
    if (completionStats?.isTripComplete) {
      triggerCelebration(
        'trip_complete',
        'Full Trip Completed!',
        `Every stop in ${finalStamp.city} is now stamped in your Passport.`,
        '100%'
      );
    } else if (completionStats?.isDayComplete) {
      triggerCelebration(
        'day_complete',
        `Day ${finalStamp.day_number} Complete!`,
        `You wrapped up Day ${finalStamp.day_number} in ${finalStamp.city}.`,
        '100%'
      );
    } else if (visitedCount === 1) {
      triggerCelebration(
        'first_stamp',
        'First Passport Stamp!',
        `${finalStamp.place_name} is now stamped in your Karvaan Passport.`,
        finalStamp.city
      );
    }

    const safePlaceId = normalizePlaceId(finalStamp.place_id);
    setPlaceStampCounts((prev) => ({
      ...prev,
      [safePlaceId]: (prev[safePlaceId] || 0) + 1,
    }));

    const newlyUnlocked = evaluateNewlyUnlockedBadges(
      nextStamps,
      badges,
      finalStamp.city,
      uid
    );
    if (newlyUnlocked.length > 0) {
      setBadges((prev) => [...newlyUnlocked, ...prev]);

      const cityBadges = newlyUnlocked.filter(
        (b) => b.badge_type === 'city_explorer'
      );
      if (cityBadges.length > 0) {
        setUnlockedBadgeQueue((prev) => [...prev, ...cityBadges]);
      }

      const milestoneBadges = newlyUnlocked
        .filter((b) => b.badge_type !== 'city_explorer')
        .sort((a, b) => (a.tier || 9) - (b.tier || 9));

      if (milestoneBadges.length > 0) {
        const onlineNow =
          isOnline &&
          (typeof navigator === 'undefined' || navigator.onLine !== false);
        if (!onlineNow) {
          enqueuePendingBadgeReveals(
            uid,
            milestoneBadges.map((badge) => ({ badge, isCatchUp: false }))
          );
        } else {
          setMilestoneQueue((prev) => {
            const existingIds = new Set(prev.map((i) => i.badge.id));
            const nextItems = milestoneBadges
              .filter((b) => !existingIds.has(b.id))
              .map((badge) => ({
                badge,
                isReplay: hasSeenTierUnlock(uid, badge.tier || 1),
                isCatchUp: false,
              }));
            return [...prev, ...nextItems];
          });

          if (
            typeof document !== 'undefined' &&
            document.visibilityState === 'hidden'
          ) {
            const topBadge = milestoneBadges[milestoneBadges.length - 1];
            sendBackgroundUnlockNotification(topBadge.name || topBadge.title);
          }
        }
      }
    }

    void (async () => {
      try {
        await upsertStampWithOfflineSupport(uid, finalStamp);
        await incrementPlaceStampStatWithOfflineSupport(
          uid,
          safePlaceId,
          finalStamp.city
        );
        for (const badge of newlyUnlocked) {
          await createBadgeWithOfflineSupport(uid, badge);
        }

        const stampFeedText =
          finalStamp.rarity === 'rare' && finalStamp.rarity_title
            ? `${session.name} earned the ${finalStamp.rarity_title} stamp at ${finalStamp.place_name} (${finalStamp.city}).`
            : `${session.name} stamped ${finalStamp.place_name} in ${finalStamp.city}.`;
        await postTribeActivity(uid, stampFeedText);

        for (const badge of newlyUnlocked) {
          await postTribeActivity(
            uid,
            `${session.name} unlocked the ${badge.title} badge!`
          );
        }
      } catch (err) {
        console.error('Failed to sync stamp to Firestore:', err);
      } finally {
        setPendingSyncCount(loadOfflineQueue(uid).length);
      }
    })();
  };

  const handleShareStampFromOverlay = async (
    stamp: PassportStamp,
    note: string
  ) => {
    const shareText = `${session.name} earned a Karvaan Passport stamp at ${stamp.place_name} in ${stamp.city} on ${formatStampDate(
      stamp.timestamp
    )}${stamp.rarity_title ? ` (${stamp.rarity_title})` : ''}!${
      note ? ` "${note}"` : ''
    }`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Karvaan Stamp: ${stamp.place_name}`,
          text: shareText,
        });
        return;
      }
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareText);
      }
    } catch {
      // Ignore canceled shares
    }
  };

  const handleSkipStop = ({
    itinerary,
    dayNumber,
    stop,
  }: {
    itinerary: SavedItinerary;
    dayNumber: number;
    stop: ItineraryStop;
  }) => {
    const uid = firebaseUser?.uid || 'guest';
    const nowIso = new Date().toISOString();
    const category = inferStopCategory(stop);
    const safePlaceId = normalizePlaceId(stop.placeId || stop.id);
    const stampId = normalizePlaceId(
      `stamp_${uid}_${itinerary.id}_d${dayNumber}_${stop.id}`
    );

    const skippedStamp: PassportStamp = {
      id: stampId,
      user_id: uid,
      place_id: safePlaceId,
      place_name: stop.title,
      city: itinerary.destinationName,
      timestamp: nowIso,
      verified: false,
      stamp_type: pickStampShape(safePlaceId, category),
      rarity: 'common',
      category,
      rotation: randomStampRotation(),
      status: 'skipped',
      itinerary_id: itinerary.id,
      day_number: dayNumber,
      synced: false,
    };

    const nextDays = itinerary.days.map((d) =>
      d.dayNumber !== dayNumber
        ? d
        : {
            ...d,
            stops: d.stops.map((st) =>
              st.id === stop.id
                ? {
                    ...st,
                    status: 'skipped' as StopStatus,
                    completed: false,
                    skippedReason: 'skipped' as const,
                  }
                : st
            ),
          }
    );
    handleUpdateItinerary({ ...itinerary, days: nextDays });
    if (!firebaseUser) {
      setGuestStamps((prev) => [
        skippedStamp,
        ...prev.filter((s) => s.id !== skippedStamp.id),
      ]);
      return;
    }
    setStamps((prev) => [
      skippedStamp,
      ...prev.filter((s) => s.id !== skippedStamp.id),
    ]);
    void upsertStampWithOfflineSupport(uid, skippedStamp)
      .catch((err) => {
        console.error('Failed to sync skipped stamp:', err);
      })
      .finally(() => {
        setPendingSyncCount(loadOfflineQueue(uid).length);
      });
  };

  const handleReopenSkippedStop = ({
    itinerary,
    dayNumber,
    stop,
  }: {
    itinerary: SavedItinerary;
    dayNumber: number;
    stop: ItineraryStop;
  }) => {
    const nextDays = itinerary.days.map((d) =>
      d.dayNumber !== dayNumber
        ? d
        : {
            ...d,
            stops: d.stops.map((st) =>
              st.id === stop.id
                ? {
                    ...st,
                    status: 'upcoming' as StopStatus,
                    completed: false,
                    skippedReason: undefined,
                  }
                : st
            ),
          }
    );
    handleUpdateItinerary({ ...itinerary, days: nextDays });
  };

  const handleRearrangeUnvisitedStops = (
    itinerary: SavedItinerary,
    dayNumber: number
  ) => {
    const nextDays = itinerary.days.map((d) => {
      if (d.dayNumber !== dayNumber) return d;
      const isVisited = (st: ItineraryStop) =>
        st.status === 'visited' || Boolean(st.completed);

      const unvisited = d.stops.filter((st) => !isVisited(st));
      if (unvisited.length < 2) return d;

      // Prioritize upcoming indoor/outdoor balance & place skipped stops at the end
      const upcoming = unvisited.filter((st) => st.status !== 'skipped');
      const skipped = unvisited.filter((st) => st.status === 'skipped');
      const rotatedUpcoming =
        upcoming.length >= 2 ? [...upcoming.slice(1), upcoming[0]] : upcoming;
      const rearrangedPool = [...rotatedUpcoming, ...skipped];

      let poolIdx = 0;
      const mergedStops = d.stops.map((st) => {
        if (isVisited(st)) return st;
        const replacement = rearrangedPool[poolIdx++];
        return replacement
          ? { ...replacement, time: st.time }
          : st;
      });

      return { ...d, stops: mergedStops };
    });

    handleUpdateItinerary({ ...itinerary, days: nextDays });
  };

  const handleUpdateStampMeta = (
    stampId: string,
    patch: { note?: string; photo_url?: string }
  ) => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    setStamps((prev) =>
      prev.map((s) => (s.id === stampId ? { ...s, ...patch } : s))
    );
    void updateStampMetaWithOfflineSupport(uid, stampId, patch).finally(() => {
      setPendingSyncCount(loadOfflineQueue(uid).length);
    });
  };

  const handleTriggerRerouteFromStamp = (stamp: PassportStamp) => {
    if (stamp.itinerary_id) {
      setActiveItineraryId(stamp.itinerary_id);
      const targetItin = allAvailableItineraries.find(
        (it) => it.id === stamp.itinerary_id
      );
      const targetDayNum = stamp.day_number || 1;
      const targetDay = targetItin?.days.find(
        (d) => d.dayNumber === targetDayNum
      );
      const matchedStop = targetDay?.stops.find(
        (st) =>
          st.id === stamp.place_id ||
          normalizePlaceId(st.placeId || st.id) === stamp.place_id ||
          st.title === stamp.place_name
      );
      setRerouteFocus({
        itineraryId: stamp.itinerary_id,
        dayNumber: targetDayNum,
        stopId: matchedStop?.id || stamp.place_id,
      });
    }
    navigate('/itineraries');
  };

  const handleSyncPassportNow = () => {
    const uid = firebaseUser?.uid;
    if (!uid || syncingPassport || !isOnline) return;
    setSyncingPassport(true);
    void flushPassportOfflineQueue(uid)
      .then((res) => {
        setPendingSyncCount(res.remainingCount);
        setStamps(loadCachedStamps(uid));
        setBadges(loadCachedBadges(uid));
      })
      .finally(() => setSyncingPassport(false));
  };

  const handleDeleteItinerary = (id: string) => {
    if (!firebaseUser) {
      if (guestItinerary && guestItinerary.id === id) {
        setGuestItinerary(null);
        setActiveItineraryId('');
        void deleteOfflineMapPack(id).catch(() => {});
      }
      return;
    }
    setItinerariesError(null);
    const removedItin = myItineraries.find((it) => it.id === id);
    if (removedItin) {
      setMyItineraries((prev) => prev.filter((it) => it.id !== id));
    }
    if (activeItineraryId === id) {
      const next = allAvailableItineraries.find((it) => it.id !== id);
      setActiveItineraryId(next?.id || '');
    }
    void deleteItineraryDoc(id)
      .then(() => {
        void deleteOfflineMapPack(id).catch(() => {});
      })
      .catch((err) => {
        console.error('Delete itinerary failed:', err);
        if (removedItin) {
          setMyItineraries((prev) => [removedItin, ...prev]);
        }
        setItinerariesError('Could not delete itinerary. Please try again.');
      });
  };

  useEffect(() => {
    if (!location.search) return;
    const params = new URLSearchParams(location.search);
    const inv = params.get('invite')?.trim();
    const podId = params.get('podId')?.trim();
    const code = podId && inv ? `${podId}.${inv}` : inv || '';
    if (code) {
      setPendingInviteCode(code);
      try {
        window.sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, code);
      } catch {
        // Ignore storage errors
      }
    }
  }, [location.search]);

  const handleCreateTripPod = (itin: SavedItinerary) => {
    if (
      itin.ownerId &&
      itin.ownerId !== 'guest' &&
      firebaseUser &&
      itin.ownerId !== firebaseUser.uid
    ) {
      setItinerariesError(
        'Only the itinerary owner can convert this trip into a Trip Pod.'
      );
      return;
    }
    requireAuth('Sign in to turn your route into a private Trip Pod with friends.', (user) => {
      setTribesError(null);
      const existingPod = findExistingPodForItinerary(tribes, itin.id);
      if (existingPod) {
        setFocusedPodId(existingPod.id);
        navigate('/tribes');
        return;
      }
      navigate('/tribes');
      void createTripPodFromItineraryDoc(
        {
          uid: user.uid,
          displayName: session.name,
          photoURL: session.photoURL,
        },
        itin
      )
        .then((res) => {
          setFocusedPodId(res.podId);
        })
        .catch((err) => {
          console.error('Create Trip Pod from itinerary failed:', err);
          setTribesError(
            err instanceof Error && err.message
              ? err.message
              : 'Could not create Trip Pod from itinerary. Make sure the trip is synced and try again.'
          );
        });
    });
  };

  const handleCreateTribe = async (input: {
    name: string;
    description: string;
    destinationName?: string;
    groupLink?: string;
  }) => {
    if (!firebaseUser) return;
    await createTribeDoc(firebaseUser.uid, {
      ...input,
      creatorProfile: {
        displayName: session.name,
        photoURL: session.photoURL,
      },
    });
  };

  const handleJoinTribe = async (tribeId: string) => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    const previous = tribes;
    setTribes((prev) =>
      prev.map((t) =>
        t.id === tribeId && !t.memberIds.includes(uid)
          ? { ...t, memberIds: [...t.memberIds, uid] }
          : t
      )
    );
    try {
      await joinTribeDoc(tribeId, uid, {
        displayName: session.name,
        photoURL: session.photoURL,
      });
    } catch (err) {
      setTribes(previous);
      throw err;
    }
  };

  const handleLeaveTribe = async (tribeId: string) => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    const previous = tribes;
    setTribes((prev) =>
      prev.map((t) =>
        t.id === tribeId
          ? { ...t, memberIds: t.memberIds.filter((id) => id !== uid) }
          : t
      )
    );
    try {
      await leaveTribeDoc(tribeId, uid);
    } catch (err) {
      setTribes(previous);
      throw err;
    }
  };

  const handleChangePodMemberRole = async (
    podId: string,
    targetUid: string,
    nextRole: Exclude<TripPodRole, 'owner'>
  ) => {
    if (!firebaseUser) return;
    await updatePodMemberRoleDoc(podId, targetUid, nextRole);
  };

  const handleRemovePodMember = async (podId: string, targetUid: string) => {
    if (!firebaseUser) return;
    await removePodMemberDoc(podId, targetUid);
  };

  const handleDeletePod = async (podId: string) => {
    if (!firebaseUser) return;
    const previous = tribes;
    setTribesError(null);
    setTribes((prev) => prev.filter((t) => t.id !== podId));
    if (focusedPodId === podId) {
      setFocusedPodId(null);
    }
    try {
      await deletePodViaServer(podId);
    } catch (err) {
      setTribes(previous);
      setTribesError(
        err instanceof Error ? err.message : 'Could not delete Trip Pod.'
      );
      throw err;
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      localStorage.removeItem(GUEST_VIBE_STORAGE_KEY);
      navigate('/', { replace: true });
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  const handleSetItineraryDates = (
    itineraryId: string,
    startDate: string,
    endDate: string,
    timezone: string
  ) => {
    const nextSchedules = {
      ...tripSchedules,
      [itineraryId]: { startDate, endDate, timezone },
    };
    setTripSchedules(nextSchedules);
    saveTripSchedules(liveUid, nextSchedules);

    const target = allAvailableItineraries.find((it) => it.id === itineraryId);
    if (target && (!target.ownerId || target.ownerId === firebaseUser?.uid)) {
      handleUpdateItinerary({
        ...target,
        startDate,
        endDate,
        timezone,
      });
    }
  };

  const handleActivateTripToday = (itin: SavedItinerary) => {
    const start = liveActivityEvaluation.todayLocalDateDefault;
    const end = addDaysYYYYMMDD(start, Math.max(0, itin.daysCount - 1));
    handleSetItineraryDates(
      itin.id,
      start,
      end,
      itin.timezone || 'Asia/Kolkata'
    );
    updateLiveActivitySettings({
      enabled: true,
      hiddenForDate: null,
      dayStartedForDate: start,
      simulatedDateOffsetDays: 0,
      eightHourSessionStartedAt: Date.now(),
    });
  };

  const handleLiveNavigateStop = () => {
    const st = liveActivityEvaluation.contentState?.nextStop;
    const destName = liveActivityEvaluation.contentState?.destinationName;
    if (!st || !destName) return;
    const url = buildDirectionsUrl({
      destinationName: destName,
      title: st.title,
      lat: st.lat,
      lng: st.lng,
      travelMode: 'DRIVING',
    });
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleLiveCheckInStop = () => {
    const itin = liveActivityEvaluation.activeItinerary;
    const cs = liveActivityEvaluation.contentState;
    if (!itin || !cs?.nextStop) return;
    handleCheckInStop({
      itinerary: itin,
      dayNumber: cs.dayNumber,
      stop: cs.nextStop,
      verified: false,
    });
  };

  const handleLiveSkipStop = () => {
    const itin = liveActivityEvaluation.activeItinerary;
    const cs = liveActivityEvaluation.contentState;
    if (!itin || !cs?.nextStop) return;
    handleSkipStop({
      itinerary: itin,
      dayNumber: cs.dayNumber,
      stop: cs.nextStop,
    });
  };

  const handleLiveSeeAlternatives = (stopId?: string) => {
    const itin = liveActivityEvaluation.activeItinerary;
    const cs = liveActivityEvaluation.contentState;
    if (itin && cs) {
      setActiveItineraryId(itin.id);
      setRerouteFocus({
        itineraryId: itin.id,
        dayNumber: cs.dayNumber,
        stopId: stopId || cs.nextStop?.id || '',
      });
    }
    updateLiveActivitySettings({ simulatedAlertStopId: null });
    navigate('/itineraries');
  };

  const handleOpenTodayCardHandoff = () => {
    setHeroHandoffActive(true);
    navigate('/destinations');
    window.setTimeout(() => {
      const card = document.getElementById('karvaan-today-card');
      card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    window.setTimeout(() => {
      setHeroHandoffActive(false);
    }, 950);
  };

  const visitedStamps = useMemo(
    () => stamps.filter((s) => s.status !== 'skipped'),
    [stamps]
  );

  const badgeBackStats = useMemo(
    () =>
      computeBadgeBackStats(stamps, session.primaryArchetype, {
        tribeName: tribes[0]?.name,
        tribeContributionCount: stamps.length,
        tripsCompleted: myItineraries.length,
      }),
    [stamps, session.primaryArchetype, tribes, myItineraries.length]
  );

  const displayBadges = useMemo(() => {
    const unlockAll = TEMP_UNLOCK_ALL_MILESTONES_FOR_TESTING;
    const unlockLegendOnly = TEMP_UNLOCK_LEGEND_FOR_TESTING;
    if ((!unlockAll && !unlockLegendOnly) || !firebaseUser?.uid) {
      return badges;
    }
    const uid = firebaseUser.uid;
    const testUnlocked: PassportBadge[] = [];
    MILESTONE_BADGE_CONFIGS.forEach((cfg) => {
      if (!unlockAll && unlockLegendOnly && cfg.tier !== 3) return;
      const exists = badges.some(
        (b) => b.badge_type === cfg.badgeType || b.tier === cfg.tier
      );
      if (!exists) {
        testUnlocked.push({
          id: `temp_test_badge_${uid}_${cfg.badgeType}`,
          user_id: uid,
          badge_type: cfg.badgeType,
          title: cfg.name,
          tier: cfg.tier,
          name: cfg.name,
          threshold: cfg.threshold,
          milestone_count: cfg.threshold,
          serial_number: generateUniqueBadgeSerial(uid, cfg.tier),
          shared: false,
          unlocked_at: new Date().toISOString(),
          synced: true,
        });
      }
    });
    return [...badges, ...testUnlocked];
  }, [badges, firebaseUser?.uid]);

  const activeMilestoneReveal = milestoneQueue[0] || null;
  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const showTopHeader =
    location.pathname !== '/' &&
    location.pathname !== '/quiz' &&
    !location.pathname.startsWith('/profile');

  const showBottomNav =
    location.pathname !== '/' &&
    location.pathname !== '/quiz' &&
    !(location.pathname.startsWith('/profile') && isEditingProfile);

  return (
      <div className="min-h-screen bg-[#fef8f4] text-[#1d1b19]">

        {!authReady ? (
          <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-6">
            <span className="w-11 h-11 rounded-full bg-[#ff7a1a] flex items-center justify-center text-white shadow-md">
              <span className="material-symbols-outlined material-symbols-filled text-2xl animate-pulse">
                explore
              </span>
            </span>
            <p className="font-display text-lg font-bold text-[#1d1b19]">
              Loading Karvaan...
            </p>
          </div>
        ) : (
          <>
            {showTopHeader && (
              <SlimTopHeader
                isAuthenticated={Boolean(firebaseUser)}
                onOpenAuthModal={() => {
                  pendingActionRef.current = null;
                  setAuthModalReason(undefined);
                  setAuthModalOpen(true);
                }}
              />
            )}

            <DynamicIslandCompanion
              visible={liveActivityEvaluation.islandVisible}
              contentState={liveActivityEvaluation.contentState}
              reducedMotionOverride={reducedMotionOverride}
              onNavigateStop={handleLiveNavigateStop}
              onCheckInStop={handleLiveCheckInStop}
              onSkipStop={handleLiveSkipStop}
              onSeeAlternatives={handleLiveSeeAlternatives}
              onExploreNearby={() => {
                const destId =
                  liveActivityEvaluation.contentState?.destinationId;
                navigate(
                  destId ? `/destinations/${destId}` : '/destinations'
                );
              }}
              onOpenTodayCardHandoff={handleOpenTodayCardHandoff}
              onOpenSurfacesPreview={() => setSurfacesDrawerOpen(true)}
              onViewPassport={() => navigate('/passport')}
              onHideForToday={() => {
                const dateStr =
                  liveActivityEvaluation.contentState?.localDateStr ||
                  liveActivityEvaluation.todayLocalDateDefault;
                updateLiveActivitySettings({ hiddenForDate: dateStr });
              }}
              onDismissAlert={() =>
                updateLiveActivitySettings({ simulatedAlertStopId: null })
              }
            />

            <Routes>
              <Route
                path="/"
                element={
                  <WelcomeAuthScreen
                    onSkipToDiscover={() => navigate('/destinations')}
                    onStartQuizGuest={() => navigate('/quiz')}
                  />
                }
              />

              <Route
                path="/quiz"
                element={
                  <PersonalityQuizScreen
                    initialAnswers={session.quizAnswers}
                    onBackToWelcome={() =>
                      navigate(firebaseUser ? '/destinations' : '/')
                    }
                    onCompleteQuiz={handleCompleteQuiz}
                  />
                }
              />

              <Route
                path="/discover"
                element={
                  <ArchetypeRevealScreen
                    primaryArchetype={session.primaryArchetype}
                    primaryScores={primaryScores}
                    rarityStats={archetypeStats}
                    rarityLoading={archetypeStatsLoading}
                    userName={session.name}
                    userPhotoURL={session.photoURL}
                    userId={firebaseUser?.uid}
                    firstRevealTrigger={archetypeRevealTrigger}
                    onRetakeQuiz={() => navigate('/quiz')}
                    onExploreMatches={() => navigate('/destinations')}
                  />
                }
              />

              <Route
                path="/destinations"
                element={
                  <DestinationsScreen
                    userScores={session.blendedScores}
                    savedDestinationIds={savedDestinationIds}
                    todayCardSlot={
                      firebaseUser || guestItinerary ? (
                        <TodayTripCard
                          evaluation={liveActivityEvaluation}
                          heroHandoffActive={heroHandoffActive}
                          reducedMotionOverride={reducedMotionOverride}
                          onStartDay={() => {
                            const dateStr =
                              liveActivityEvaluation.contentState
                                ?.localDateStr ||
                              liveActivityEvaluation.todayLocalDateDefault;
                            updateLiveActivitySettings({
                              dayStartedForDate: dateStr,
                              eightHourSessionStartedAt: Date.now(),
                            });
                          }}
                          onNavigateStop={handleLiveNavigateStop}
                          onCheckInStop={handleLiveCheckInStop}
                          onSkipStop={handleLiveSkipStop}
                          onSeeAlternatives={handleLiveSeeAlternatives}
                          onExploreNearby={() => {
                            const destId =
                              liveActivityEvaluation.contentState
                                ?.destinationId;
                            navigate(
                              destId
                                ? `/destinations/${destId}`
                                : '/destinations'
                            );
                          }}
                          onHideForToday={() => {
                            const dateStr =
                              liveActivityEvaluation.contentState
                                ?.localDateStr ||
                              liveActivityEvaluation.todayLocalDateDefault;
                            updateLiveActivitySettings({
                              hiddenForDate: dateStr,
                            });
                          }}
                          onDismissAlert={() =>
                            updateLiveActivitySettings({
                              simulatedAlertStopId: null,
                            })
                          }
                          onEnableLiveActivities={() =>
                            updateLiveActivitySettings({
                              iosLiveActivitiesAllowed: true,
                              liveActivityPromptDismissed: true,
                            })
                          }
                          onDismissLiveActivityPrompt={() =>
                            updateLiveActivitySettings({
                              liveActivityPromptDismissed: true,
                            })
                          }
                          onOpenSurfacesDrawer={() =>
                            setSurfacesDrawerOpen(true)
                          }
                          onOpenPassport={() => navigate('/passport')}
                          onOpenInteractiveMap={() => {
                            const itin = liveActivityEvaluation.activeItinerary;
                            if (itin) setActiveItineraryId(itin.id);
                            navigate('/itineraries');
                          }}
                          onShareTripSummary={() => {
                            const target =
                              liveActivityEvaluation.activeItinerary ||
                              allAvailableItineraries.find(
                                (it) =>
                                  it.id ===
                                  liveActivityEvaluation.afterTripRecap?.tripId
                              ) ||
                              null;
                            if (target) setShareTripSummaryTarget(target);
                          }}
                          onDismissAfterTripRecap={(tripId) =>
                            updateLiveActivitySettings({
                              afterTripRecapShownForTripId: tripId,
                            })
                          }
                        />
                      ) : undefined
                    }
                    onSelectDestination={handleSelectDestination}
                    onToggleSaveDestination={handleToggleSaveDestination}
                  />
                }
              />

              <Route
                path="/destinations/:destinationId"
                element={
                  <DestinationDetailRoute
                    userScores={session.blendedScores}
                    primaryArchetype={session.primaryArchetype}
                    isBuildingItinerary={isBuildingItinerary}
                    savedDestinationIds={savedDestinationIds}
                    onToggleSave={handleToggleSaveDestination}
                    onBack={() => navigate('/destinations')}
                    onBuildItinerary={handleBuildItinerary}
                  />
                }
              />

              <Route
                path="/itineraries"
                element={
                  <ItineraryRescueScreen
                    itineraries={allAvailableItineraries}
                    activeItinerary={activeItinerary}
                    currentUid={firebaseUser?.uid || 'guest'}
                    loading={itinerariesLoading}
                    error={itinerariesError}
                    placeStampCounts={placeStampCounts}
                    rerouteFocus={rerouteFocus}
                    onClearRerouteFocus={() => setRerouteFocus(null)}
                    onSelectItinerary={(id) => setActiveItineraryId(id)}
                    onCreateCustomTrip={handleCreateCustomItinerary}
                    onUpdateItinerary={handleUpdateItinerary}
                    onDeleteItinerary={handleDeleteItinerary}
                    onCreateTripPod={handleCreateTripPod}
                    onBackToDestinations={() => navigate('/destinations')}
                    onCheckInStop={handleCheckInStop}
                    onSkipStop={handleSkipStop}
                    onReopenSkippedStop={handleReopenSkippedStop}
                    onRearrangeUnvisitedStops={handleRearrangeUnvisitedStops}
                    onActivateTripToday={handleActivateTripToday}
                    onOpenTodayWidgetStudio={() => setSurfacesDrawerOpen(true)}
                    justBuiltItineraryId={justBuiltItineraryId}
                    onClearJustBuiltItinerary={() => setJustBuiltItineraryId(null)}
                    reducedMotion={reducedMotionOverride}
                    isGuestMode={!firebaseUser}
                    primaryArchetype={session.primaryArchetype}
                    travelerName={session.name}
                    onRequestSignIn={(reason) => {
                      pendingActionRef.current = null;
                      setAuthModalReason(reason);
                      setAuthModalOpen(true);
                    }}
                    onChecklistComplete={() =>
                      triggerCelebration(
                        'checklist_ready',
                        '100% Packed & Ready!',
                        'Every item on your pre-trip checklist is checked off.',
                        'All Set'
                      )
                    }
                    onRouteRescued={(fromTitle, toTitle) =>
                      triggerCelebration(
                        'route_rescued',
                        'Route Rescued!',
                        `Swapped "${fromTitle}" → "${toTitle}" seamlessly.`,
                        'AI Reroute'
                      )
                    }
                  />
                }
              />

              <Route
                path="/passport"
                element={
                  firebaseUser ? (
                    <PassportScreen
                      session={session}
                      stamps={stamps}
                      badges={displayBadges}
                      pendingSyncCount={pendingSyncCount}
                      isOnline={isOnline}
                      syncing={syncingPassport}
                      reducedMotionOverride={reducedMotionOverride}
                      soundEnabled={soundEnabled}
                      hapticsEnabled={hapticsEnabled}
                      captionsEnabled={captionsEnabled}
                      distanceUnit={distanceUnit}
                      skipRepeatAnimations={skipRepeatAnimations}
                      onToggleReducedMotion={handleToggleReducedMotion}
                      onToggleSound={handleToggleSound}
                      onToggleHaptics={handleToggleHaptics}
                      onToggleCaptions={handleToggleCaptions}
                      onToggleDistanceUnit={handleToggleDistanceUnit}
                      onToggleSkipRepeat={handleToggleSkipRepeat}
                      onSyncNow={handleSyncPassportNow}
                      onUpdateStampMeta={handleUpdateStampMeta}
                      onTriggerRerouteFromStamp={handleTriggerRerouteFromStamp}
                      onReplayMilestoneBadge={handleReplayMilestoneBadge}
                      onMarkBadgeShared={handleMarkBadgeShared}
                      onNavigateItineraries={() => navigate('/itineraries')}
                      savedDestinationIds={savedDestinationIds}
                      isBuildingItinerary={isBuildingItinerary}
                      onToggleSaveDestination={handleToggleSaveDestination}
                      onBuildItinerary={handleBuildItinerary}
                    />
                  ) : (
                    <GuestPassportPreview
                      session={session}
                      reducedMotionOverride={reducedMotionOverride}
                      soundEnabled={soundEnabled}
                      savedDestinationIds={savedDestinationIds}
                      isBuildingItinerary={isBuildingItinerary}
                      onToggleReducedMotion={handleToggleReducedMotion}
                      onToggleSound={handleToggleSound}
                      onToggleSaveDestination={handleToggleSaveDestination}
                      onBuildItinerary={handleBuildItinerary}
                      onNavigateItineraries={() => navigate('/itineraries')}
                      onRequestAuth={(reason) => {
                        pendingActionRef.current = null;
                        setAuthModalReason(reason);
                        setAuthModalOpen(true);
                      }}
                    />
                  )
                }
              />

              <Route
                path="/tribes"
                element={
                  <ProtectedRouteGate
                    firebaseUser={firebaseUser}
                    onOpenAuthModal={() => {
                      pendingActionRef.current = null;
                      setAuthModalReason(
                        'Sign in with Google or Email to join travel tribes.'
                      );
                      setAuthModalOpen(true);
                    }}
                  >
                    <TribesScreen
                      currentUser={{
                        uid: firebaseUser?.uid || '',
                        displayName: session.name,
                        photoURL: session.photoURL,
                      }}
                      userArchetype={session.primaryArchetype}
                      userBlendedScores={session.blendedScores}
                      tribes={tribes}
                      notifications={notifications}
                      loading={tribesLoading}
                      error={tribesError}
                      focusedTribeId={focusedPodId}
                      initialInviteCode={pendingInviteCode}
                      accessibleItineraryIds={allAvailableItineraries.map((it) => it.id)}
                      sharedItinerariesById={sharedItinerariesById}
                      onClearFocusedTribe={() => setFocusedPodId(null)}
                      onClearInitialInviteCode={() => {
                        setPendingInviteCode(null);
                        try {
                          window.sessionStorage.removeItem(
                            PENDING_INVITE_STORAGE_KEY
                          );
                        } catch {
                          // Ignore storage errors
                        }
                      }}
                      onOpenLinkedItinerary={(itineraryId) => {
                        setActiveItineraryId(itineraryId);
                        navigate('/itineraries');
                      }}
                      onCreateTribe={handleCreateTribe}
                      onJoinTribe={handleJoinTribe}
                      onLeaveTribe={handleLeaveTribe}
                      onChangeMemberRole={handleChangePodMemberRole}
                      onRemoveMember={handleRemovePodMember}
                      onDeletePod={handleDeletePod}
                    />
                  </ProtectedRouteGate>
                }
              />

              <Route
                path="/profile"
                element={
                  <ProtectedRouteGate
                    firebaseUser={firebaseUser}
                    onOpenAuthModal={() => {
                      pendingActionRef.current = null;
                      setAuthModalReason(
                        'Sign in with Google or Email to view your explorer profile.'
                      );
                      setAuthModalOpen(true);
                    }}
                  >
                    <DarkProfileScreen
                      session={session}
                      currentUid={firebaseUser?.uid || ''}
                      savedDestinationIds={savedDestinationIds}
                      savedDestinationsLoading={savedLoading}
                      myItineraries={myItineraries}
                      itinerariesLoading={itinerariesLoading}
                      tribes={tribes}
                      stamps={stamps}
                      badges={displayBadges}
                      archetypeStats={archetypeStats}
                      onSelectDestination={handleSelectDestination}
                      onUnsaveDestination={handleToggleSaveDestination}
                      onOpenArchetype={() => navigate('/discover')}
                      onRetakeQuiz={() => navigate('/quiz')}
                      onOpenTribes={() => navigate('/tribes')}
                      onOpenPassport={() => navigate('/passport')}
                      onOpenItinerary={(itin) => {
                        setActiveItineraryId(itin.id);
                        navigate('/itineraries');
                      }}
                      onDeleteItinerary={handleDeleteItinerary}
                      onSignOut={() => {
                        setIsEditingProfile(false);
                        void handleSignOut();
                      }}
                      onUpdateProfilePreview={(patch) =>
                        setSession((prev) => ({
                          ...prev,
                          ...patch,
                        }))
                      }
                      onEditingModeChange={setIsEditingProfile}
                      liveActivityEnabled={liveActivitySettings.enabled}
                      morningStartHour={liveActivitySettings.morningStartHour}
                      onToggleLiveActivity={() =>
                        updateLiveActivitySettings({
                          enabled: !liveActivitySettings.enabled,
                        })
                      }
                      onChangeMorningStartHour={(hour) =>
                        updateLiveActivitySettings({ morningStartHour: hour })
                      }
                      onOpenLiveActivityStudio={() =>
                        setSurfacesDrawerOpen(true)
                      }
                    />
                  </ProtectedRouteGate>
                }
              />

              <Route
                path="*"
                element={<Navigate to="/destinations" replace />}
              />
            </Routes>

            {showBottomNav && (
              <LiquidGlassBottomNav
                isAuthenticated={Boolean(firebaseUser)}
                userName={session.name}
                userPhotoURL={session.photoURL}
                unreadNotificationsCount={unreadNotificationsCount}
                onProtectedNavigate={handleProtectedRouteNavigate}
              />
            )}
          </>
        )}

        <LiveActivitySurfacesDrawer
          open={surfacesDrawerOpen}
          evaluation={liveActivityEvaluation}
          settings={liveActivitySettings}
          itineraries={allAvailableItineraries}
          onClose={() => setSurfacesDrawerOpen(false)}
          onUpdateSettings={updateLiveActivitySettings}
          onSetItineraryDates={handleSetItineraryDates}
          onNavigateStop={handleLiveNavigateStop}
          onCheckInStop={handleLiveCheckInStop}
          onSkipStop={handleLiveSkipStop}
          onSeeAlternatives={handleLiveSeeAlternatives}
          onOpenPlanTrip={() => navigate('/destinations')}
        />

        <AuthModal
          open={authModalOpen}
          reason={authModalReason}
          onClose={() => {
            pendingActionRef.current = null;
            setAuthModalOpen(false);
            if (!firebaseUser && isProtectedPath(location.pathname)) {
              navigate('/destinations', { replace: true });
            }
          }}
        />

        <StampCheckInOverlay
          open={Boolean(pendingOverlayStamp)}
          stamp={pendingOverlayStamp}
          reducedMotionOverride={reducedMotionOverride}
          onSaveToPassport={handleSaveStampToPassport}
          onShare={(st, note) => {
            void handleShareStampFromOverlay(st, note);
          }}
          onClose={() => setPendingOverlayStamp(null)}
        />

        <BadgeMilestoneModal
          badge={unlockedBadgeQueue[0] || null}
          userName={session.name}
          topTag={session.primaryArchetype}
          totalStamps={visitedStamps.length}
          reducedMotionOverride={reducedMotionOverride}
          onClose={() => setUnlockedBadgeQueue((prev) => prev.slice(1))}
        />

        <BadgeUnlockSequence
          badge={activeMilestoneReveal?.badge || null}
          isReplay={Boolean(activeMilestoneReveal?.isReplay)}
          isCatchUp={Boolean(activeMilestoneReveal?.isCatchUp)}
          userName={session.name}
          totalStamps={stamps.length}
          stats={badgeBackStats}
          soundEnabled={soundEnabled}
          hapticsEnabled={hapticsEnabled}
          captionsEnabled={captionsEnabled}
          distanceUnit={distanceUnit}
          onToggleSound={handleToggleSound}
          reducedMotionOverride={
            reducedMotionOverride ||
            Boolean(activeMilestoneReveal?.isReplay && skipRepeatAnimations)
          }
          onFirstUnlockSeen={(tier: MilestoneTier) => {
            if (firebaseUser?.uid) {
              markSeenTierUnlock(firebaseUser.uid, tier);
            }
          }}
          onShareBadge={(b) => setShareMilestoneBadge(b)}
          onViewInPassport={() => {
            if (activeMilestoneReveal && firebaseUser?.uid) {
              const cfg = getMilestoneConfigForBadge(activeMilestoneReveal.badge);
              if (cfg) {
                markSeenTierUnlock(firebaseUser.uid, cfg.tier);
              }
            }
            setMilestoneQueue((prev) => prev.slice(1));
            navigate('/passport');
          }}
          onClose={() => {
            if (activeMilestoneReveal && firebaseUser?.uid) {
              const cfg = getMilestoneConfigForBadge(activeMilestoneReveal.badge);
              if (cfg) {
                markSeenTierUnlock(firebaseUser.uid, cfg.tier);
              }
            }
            setMilestoneQueue((prev) => prev.slice(1));
          }}
        />

        <BadgeShareModal
          badge={shareMilestoneBadge}
          userName={session.name}
          topTag={session.primaryArchetype}
          totalStamps={visitedStamps.length}
          stats={badgeBackStats}
          onMarkShared={handleMarkBadgeShared}
          onClose={() => setShareMilestoneBadge(null)}
        />

        <TripSummaryShareModal
          itinerary={shareTripSummaryTarget}
          travelerName={session.name}
          archetypeLabel={session.primaryArchetype}
          onClose={() => setShareTripSummaryTarget(null)}
        />

        <JourneyCelebrationToast
          event={celebrationEvent}
          soundEnabled={soundEnabled}
          reducedMotionOverride={reducedMotionOverride}
          onDismiss={() => setCelebrationEvent(null)}
        />
      </div>
  );
}
