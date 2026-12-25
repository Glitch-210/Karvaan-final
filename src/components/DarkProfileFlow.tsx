import {
  Award,
  Bookmark,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileDown,
  Globe,
  LogOut,
  MapPin,
  Settings,
  Smartphone,
  Sparkles,
  Stamp,
  Trash2,
  Users,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getMapThemePreference,
  MAP_LEGAL_ATTRIBUTIONS,
  setMapThemePreference,
} from '../config/mapConfig';
import { ARCHETYPES, DESTINATIONS } from '../data/karvaanData';
import {
  deleteOfflineMapPack,
  listOfflineMapPacks,
  setOfflinePackKeepForever,
} from '../services/offlineMapManager';
import {
  Destination,
  FirestoreTribe,
  MapThemePreference,
  OfflineMapPack,
  PassportBadge,
  PassportStamp,
  SavedItinerary,
  UserSession,
} from '../types/karvaan';
import { exportItineraryToPdf } from '../utils/itineraryPdfExport';
import { formatMegabytes } from '../utils/mapGeometry';
import { SafeImage } from './SafeImage';
import { UserAvatar } from './UserAvatar';

type ProfileSubview = 'main' | 'settings' | 'edit';
type ProfileSectionTab =
  | 'My Itineraries'
  | 'Saved Trips'
  | 'My Tribes'
  | 'Vibe Profile'
  | 'Travel Badges';

const PROFILE_TABS: ProfileSectionTab[] = [
  'My Itineraries',
  'Saved Trips',
  'My Tribes',
  'Vibe Profile',
  'Travel Badges',
];

const VIBE_AXIS_LABELS = [
  'Adventure',
  'Social',
  'Budget',
  'Nature',
  'Culture',
] as const;

interface LocalProfilePrefs {
  fullName?: string;
  customPhotoURL?: string;
}

function getPrefsKey(uid: string): string {
  return `karvaan_profile_prefs_${uid || 'guest'}`;
}

function loadLocalPrefs(uid: string): LocalProfilePrefs {
  try {
    const raw = localStorage.getItem(getPrefsKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<LocalProfilePrefs>;
    return {
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : undefined,
      customPhotoURL:
        typeof parsed.customPhotoURL === 'string'
          ? parsed.customPhotoURL
          : undefined,
    };
  } catch {
    return {};
  }
}

function formatBadgeUnlockDate(raw: string): string {
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return 'Unlocked';
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export interface DarkProfileScreenProps {
  session: UserSession;
  currentUid: string;
  savedDestinationIds: Set<string>;
  savedDestinationsLoading: boolean;
  myItineraries: SavedItinerary[];
  itinerariesLoading: boolean;
  tribes?: FirestoreTribe[];
  stamps?: PassportStamp[];
  badges?: PassportBadge[];
  onSelectDestination: (dest: Destination) => void;
  onUnsaveDestination: (destinationId: string) => void;
  onOpenArchetype: () => void;
  onRetakeQuiz: () => void;
  onOpenTribes?: () => void;
  onOpenPassport?: () => void;
  onOpenItinerary: (itin: SavedItinerary) => void;
  onDeleteItinerary: (id: string) => void;
  onSignOut: () => void;
  onUpdateProfilePreview?: (patch: {
    name?: string;
    photoURL?: string;
  }) => void;
  onEditingModeChange?: (isEditing: boolean) => void;
  liveActivityEnabled?: boolean;
  morningStartHour?: number;
  onToggleLiveActivity?: () => void;
  onChangeMorningStartHour?: (hour: number) => void;
  onOpenLiveActivityStudio?: () => void;
}

export const DarkProfileScreen: React.FC<DarkProfileScreenProps> = ({
  session,
  currentUid,
  savedDestinationIds,
  savedDestinationsLoading,
  myItineraries,
  itinerariesLoading,
  tribes = [],
  stamps = [],
  badges = [],
  onSelectDestination,
  onUnsaveDestination,
  onOpenArchetype,
  onRetakeQuiz,
  onOpenTribes,
  onOpenPassport,
  onOpenItinerary,
  onDeleteItinerary,
  onSignOut,
  onUpdateProfilePreview,
  onEditingModeChange,
  liveActivityEnabled = true,
  morningStartHour = 8,
  onToggleLiveActivity,
  onChangeMorningStartHour,
  onOpenLiveActivityStudio,
}) => {
  const [subview, setSubview] = useState<ProfileSubview>('main');
  const [navDirection, setNavDirection] = useState<'forward' | 'back'>(
    'forward'
  );
  const [activeTab, setActiveTab] =
    useState<ProfileSectionTab>('My Itineraries');
  const [prefs, setPrefs] = useState<LocalProfilePrefs>(() =>
    loadLocalPrefs(currentUid)
  );
  const [confirmDeleteItineraryId, setConfirmDeleteItineraryId] = useState<
    string | null
  >(null);

  // Edit profile form state (Full name + Photo only)
  const [draftName, setDraftName] = useState('');
  const [draftPhotoURL, setDraftPhotoURL] = useState<string | undefined>(
    undefined
  );
  const [isEditingName, setIsEditingName] = useState(false);
  const [saveToast, setSaveToast] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [exportedItineraryId, setExportedItineraryId] = useState<string | null>(
    null
  );
  const [mapThemePref, setMapThemePrefState] = useState<MapThemePreference>(() =>
    getMapThemePreference()
  );
  const [offlinePacks, setOfflinePacks] = useState<OfflineMapPack[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (subview !== 'settings') return;
    let mounted = true;
    void listOfflineMapPacks().then((packs) => {
      if (mounted) setOfflinePacks(packs);
    });
    return () => {
      mounted = false;
    };
  }, [subview]);

  useEffect(() => {
    setPrefs(loadLocalPrefs(currentUid));
  }, [currentUid]);

  useEffect(() => {
    try {
      localStorage.setItem(getPrefsKey(currentUid), JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [currentUid, prefs]);

  const onEditingModeChangeRef = useRef(onEditingModeChange);
  onEditingModeChangeRef.current = onEditingModeChange;

  useEffect(() => {
    onEditingModeChangeRef.current?.(subview === 'edit');
    return () => {
      onEditingModeChangeRef.current?.(false);
    };
  }, [subview]);

  const effectiveName = prefs.fullName?.trim() || session.name || 'Explorer';
  const effectiveEmail = session.email || 'Signed in';
  const effectivePhoto = prefs.customPhotoURL || session.photoURL;
  const arch = ARCHETYPES[session.primaryArchetype];

  const savedDestinations = useMemo(
    () => DESTINATIONS.filter((d) => savedDestinationIds.has(d.id)),
    [savedDestinationIds]
  );

  const joinedTribes = useMemo(
    () =>
      currentUid
        ? tribes.filter((tribe) => tribe.memberIds.includes(currentUid))
        : [],
    [tribes, currentUid]
  );

  const visitedStamps = useMemo(
    () => stamps.filter((stamp) => stamp.status !== 'skipped'),
    [stamps]
  );

  const rareStampsCount = useMemo(
    () => visitedStamps.filter((stamp) => stamp.rarity === 'rare').length,
    [visitedStamps]
  );

  const navigateSubview = (
    target: ProfileSubview,
    direction: 'forward' | 'back'
  ) => {
    setNavDirection(direction);
    setConfirmDeleteItineraryId(null);
    if (target === 'edit') {
      setDraftName(effectiveName);
      setDraftPhotoURL(effectivePhoto);
      setIsEditingName(false);
      setAvatarError(null);
    }
    setSubview(target);
  };

  const handleExportItinerary = (itinerary: SavedItinerary) => {
    exportItineraryToPdf(itinerary);
    setExportedItineraryId(itinerary.id);
    window.setTimeout(() => {
      setExportedItineraryId((prev) =>
        prev === itinerary.id ? null : prev
      );
    }, 2200);
  };

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAvatarError('Please select a valid image file (PNG, JPG, or WebP).');
      return;
    }
    setAvatarError(null);
    const reader = new FileReader();
    reader.onerror = () => {
      setAvatarError('Could not read the selected image file. Please try another.');
    };
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setAvatarError('Could not read the selected image file.');
        return;
      }
      const img = new Image();
      img.onerror = () => {
        setAvatarError('Unsupported or corrupted image file. Please choose another.');
      };
      img.onload = () => {
        try {
          const size = 240;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            setAvatarError('Unable to process image in this browser.');
            return;
          }
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          setDraftPhotoURL(canvas.toDataURL('image/jpeg', 0.82));
        } catch {
          setAvatarError('Could not process this image. Please try another.');
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfileChanges = () => {
    const cleanName = draftName.trim() || effectiveName;
    setPrefs({
      fullName: cleanName,
      customPhotoURL: draftPhotoURL,
    });

    onUpdateProfilePreview?.({
      name: cleanName,
      photoURL: draftPhotoURL,
    });

    setSaveToast(true);
    window.setTimeout(() => setSaveToast(false), 2200);
    navigateSubview('settings', 'back');
  };

  const slideAnimClass =
    navDirection === 'forward' ? 'karvaan-slide-right' : 'karvaan-slide-back';

  // ---------------------------------------------------------------------------
  // 3) EDIT PROFILE SCREEN (Photo + Full name only, bottom nav hidden)
  // ---------------------------------------------------------------------------
  if (subview === 'edit') {
    return (
      <div className="min-h-screen bg-[#0B0B0C] text-white pb-10">
        <div
          key="edit-view"
          className={`max-w-[460px] md:max-w-2xl mx-auto px-4 pt-5 space-y-6 ${slideAnimClass}`}
        >
          {/* Top Bar */}
          <header className="flex items-center justify-between">
            <button
              type="button"
              aria-label="Back to Settings"
              onClick={() => navigateSubview('settings', 'back')}
              className="w-11 h-11 rounded-full bg-[#1C1C1E] border border-white/[0.06] flex items-center justify-center text-white transition-transform duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]"
            >
              <ChevronLeft size={20} />
            </button>
            <h1 className="font-display text-[18px] font-bold tracking-tight text-white">
              Edit Profile
            </h1>
            <span className="w-11" aria-hidden="true" />
          </header>

          {/* Centered 96px Avatar + Camera Badge */}
          <div className="flex flex-col items-center pt-1">
            <div className="relative">
              <div className="w-24 h-24 rounded-full p-[2px] bg-[#EA580C]/80 shadow-[0_0_24px_rgba(234,88,12,0.22)]">
                <UserAvatar
                  name={draftName || effectiveName}
                  photoURL={draftPhotoURL}
                  sizeClass="w-full h-full"
                  textClass="text-3xl"
                />
              </div>
              <button
                type="button"
                aria-label="Choose profile photo"
                onClick={() => fileInputRef.current?.click()}
                className="absolute -bottom-1 -right-1 w-9 h-9 rounded-full bg-[#EA580C] text-[#0B0B0C] border-2 border-[#0B0B0C] flex items-center justify-center shadow-lg transition-transform duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]"
              >
                <Camera size={16} strokeWidth={2.3} />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarFileChange}
                className="hidden"
              />
            </div>
            <p className="text-[12px] text-white/55 mt-3 text-center">
              Tap camera to update photo or tap Full name to edit
            </p>
            {avatarError && (
              <p
                role="alert"
                className="text-[12px] text-red-400 mt-1.5 text-center"
              >
                {avatarError}
              </p>
            )}
          </div>

          {/* Single Editable Row Card: Full name */}
          <section className="rounded-[20px] bg-[#161618] border border-white/[0.06] overflow-hidden">
            <div
              onClick={() => setIsEditingName(true)}
              className="min-h-[56px] px-4 py-3 flex items-center justify-between gap-4 cursor-pointer hover:bg-white/[0.02] transition-colors"
            >
              <label
                htmlFor="edit-full-name"
                className="text-[14px] text-white/55 shrink-0 cursor-pointer"
              >
                Full name
              </label>
              {isEditingName ? (
                <input
                  id="edit-full-name"
                  type="text"
                  value={draftName}
                  autoFocus
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={() => setIsEditingName(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setIsEditingName(false);
                    }
                  }}
                  className="flex-1 min-w-0 text-right bg-transparent text-[14px] font-medium text-white focus:outline-none border-b border-[#EA580C]/70 pb-0.5"
                />
              ) : (
                <span className="text-[14px] font-medium text-white truncate text-right">
                  {draftName || 'Tap to add'}
                </span>
              )}
            </div>
          </section>

          {/* Primary Save Changes */}
          <div className="pt-2">
            <button
              type="button"
              onClick={handleSaveProfileChanges}
              className="w-full h-[56px] rounded-full bg-[#EA580C] hover:bg-[#f97316] text-[#0B0B0C] text-[15px] font-bold transition-transform duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              Save Changes
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2) SETTINGS SCREEN (Account row -> Edit Profile + Log Out)
  // ---------------------------------------------------------------------------
  if (subview === 'settings') {
    return (
      <div className="min-h-screen bg-[#0B0B0C] text-white pb-[100px]">
        <div
          key="settings-view"
          className={`max-w-[460px] md:max-w-2xl mx-auto px-4 pt-5 space-y-4 ${slideAnimClass}`}
        >
          {/* Top Bar */}
          <header className="flex items-center justify-between pb-1">
            <button
              type="button"
              aria-label="Back to My Profile"
              onClick={() => navigateSubview('main', 'back')}
              className="w-11 h-11 rounded-full bg-[#1C1C1E] border border-white/[0.06] flex items-center justify-center text-white transition-transform duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]"
            >
              <ChevronLeft size={20} />
            </button>
            <h1 className="font-display text-[18px] font-bold tracking-tight text-white">
              Settings
            </h1>
            <span className="w-11" aria-hidden="true" />
          </header>

          {saveToast && (
            <div className="rounded-[16px] bg-[#EA580C]/15 border border-[#EA580C]/40 px-4 py-2.5 text-[13px] text-[#fdba74] font-medium flex items-center gap-2">
              <Check size={16} className="text-[#EA580C] shrink-0" />
              <span>Profile updated for this session.</span>
            </div>
          )}

          {/* User Row Card -> Opens Edit Profile */}
          <button
            type="button"
            onClick={() => navigateSubview('edit', 'forward')}
            className="w-full rounded-[20px] bg-[#161618] border border-white/[0.06] px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-transform duration-150 active:scale-[0.97] cursor-pointer hover:bg-[#1b1b1e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <UserAvatar
                name={effectiveName}
                photoURL={effectivePhoto}
                sizeClass="w-12 h-12"
                textClass="text-lg"
              />
              <div className="min-w-0">
                <p className="font-display text-[16px] font-bold text-white truncate">
                  {effectiveName}
                </p>
                <p className="text-[13px] text-white/55 truncate">
                  {effectiveEmail}
                </p>
              </div>
            </div>
            <ChevronRight size={18} className="text-white/45 shrink-0" />
          </button>

          {/* Dynamic Island & Today Companion Settings */}
          {onToggleLiveActivity && (
            <section className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-[#EA580C]/20 text-[#EA580C] flex items-center justify-center shrink-0">
                    <Smartphone size={17} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-white">
                      Show trip on Dynamic Island
                    </p>
                    <p className="text-[12px] text-white/55">
                      Live companion pill during active trip days
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={liveActivityEnabled}
                  aria-label="Show trip on Dynamic Island"
                  onClick={onToggleLiveActivity}
                  className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                    liveActivityEnabled ? 'bg-[#EA580C]' : 'bg-[#2C2C2E]'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                      liveActivityEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {onChangeMorningStartHour && (
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                  <span className="text-[13px] text-white/75">
                    Morning start time (local)
                  </span>
                  <select
                    aria-label="Morning start time"
                    value={morningStartHour}
                    onChange={(e) =>
                      onChangeMorningStartHour(Number(e.target.value))
                    }
                    className="h-9 px-3 rounded-xl bg-[#1C1C1E] border border-white/[0.08] text-[12px] font-semibold text-white"
                  >
                    <option value={6}>6:00 AM</option>
                    <option value={7}>7:00 AM</option>
                    <option value={8}>8:00 AM</option>
                    <option value={9}>9:00 AM</option>
                    <option value={10}>10:00 AM</option>
                  </select>
                </div>
              )}

              {onOpenLiveActivityStudio && (
                <button
                  type="button"
                  onClick={onOpenLiveActivityStudio}
                  className="w-full h-10 rounded-full bg-[#1C1C1E] hover:bg-[#242427] border border-white/[0.08] text-[12px] font-semibold text-white/85 cursor-pointer"
                >
                  Preview Dynamic Island &amp; Widgets
                </button>
              )}
            </section>
          )}

          {/* Map Appearance (Auto OS / Light / Dark) */}
          <section className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-full bg-[#EA580C]/20 text-[#EA580C] flex items-center justify-center shrink-0">
                <Globe size={17} />
              </span>
              <div>
                <p className="text-[14px] font-semibold text-white">
                  Map Appearance
                </p>
                <p className="text-[12px] text-white/55">
                  Auto follows system theme or lock Light / Dark basemap
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'auto', label: 'Auto (OS)' },
                  { id: 'light', label: 'Light' },
                  { id: 'dark', label: 'Dark' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setMapThemePrefState(opt.id);
                    setMapThemePreference(opt.id);
                  }}
                  className={`h-9 rounded-full text-[12px] font-semibold cursor-pointer transition-colors ${
                    mapThemePref === opt.id
                      ? 'bg-[#EA580C] text-[#0B0B0C]'
                      : 'bg-[#1C1C1E] text-white/75 border border-white/[0.08]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          {/* Offline Map Packs Management */}
          <section className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[14px] font-semibold text-white">
                  Offline Map Packs
                </p>
                <p className="text-[12px] text-white/55">
                  Cached trip tiles (zooms 10–16, auto-removed after trip)
                </p>
              </div>
              <span className="text-[11px] font-semibold text-white/55 tabular-nums">
                {offlinePacks.length} saved
              </span>
            </div>

            {offlinePacks.length === 0 ? (
              <p className="text-[12px] text-white/50">
                No offline packs downloaded yet. Open an itinerary to download tiles for offline travel.
              </p>
            ) : (
              <div className="space-y-2">
                {offlinePacks.map((pack) => (
                  <div
                    key={pack.itineraryId}
                    className="rounded-2xl bg-[#1C1C1E] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-white truncate">
                        {pack.destinationName}
                      </p>
                      <p className="text-[11px] text-white/55 tabular-nums">
                        {formatMegabytes(pack.downloadedBytes)} · {pack.tileCount} tiles
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          void setOfflinePackKeepForever(
                            pack.itineraryId,
                            !pack.keepForever
                          ).then((updated) => {
                            if (updated) {
                              setOfflinePacks((prev) =>
                                prev.map((p) =>
                                  p.itineraryId === updated.itineraryId
                                    ? updated
                                    : p
                                )
                              );
                            }
                          });
                        }}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                          pack.keepForever
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-white/10 text-white/75'
                        }`}
                      >
                        {pack.keepForever ? 'Kept' : 'Auto-clean'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${pack.destinationName} offline map`}
                        onClick={() => {
                          void deleteOfflineMapPack(pack.itineraryId).then(() =>
                            setOfflinePacks((prev) =>
                              prev.filter(
                                (p) => p.itineraryId !== pack.itineraryId
                              )
                            )
                          );
                        }}
                        className="w-8 h-8 rounded-full bg-white/10 hover:bg-red-500/20 text-white/70 hover:text-red-300 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Licenses & Map Attributions */}
          <section className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-4 space-y-2.5">
            <p className="text-[14px] font-semibold text-white">
              Licenses &amp; Map Attributions
            </p>
            <div className="space-y-2">
              {MAP_LEGAL_ATTRIBUTIONS.map((item) => (
                <div
                  key={item.name}
                  className="text-[12px] border-t border-white/[0.06] pt-2 first:border-t-0 first:pt-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#fb923c] hover:underline"
                    >
                      {item.name}
                    </a>
                    <span className="text-[10px] text-white/50">
                      {item.license}
                    </span>
                  </div>
                  <p className="text-[11px] text-white/55 mt-0.5">
                    {item.role}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Log Out White Pill */}
          <div className="pt-2">
            <button
              type="button"
              onClick={onSignOut}
              className="w-full h-[56px] rounded-full bg-white hover:bg-white/95 text-[#DC2626] text-[15px] font-bold flex items-center justify-center gap-2 transition-transform duration-150 active:scale-[0.97] cursor-pointer shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]"
            >
              <LogOut size={20} />
              <span>Log Out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 1) PROFILE SCREEN (main)
  // ---------------------------------------------------------------------------
  return (
    <div className="min-h-screen bg-[#0B0B0C] text-white pb-[100px]">
      <div
        key="main-profile"
        className={`max-w-[460px] md:max-w-2xl mx-auto px-4 pt-5 space-y-5 ${
          navDirection === 'back' ? 'karvaan-slide-back' : ''
        }`}
      >
        {/* Header Row: "My profile" left; Settings button right */}
        <header className="flex items-center justify-between gap-3">
          <h1 className="font-display text-[24px] font-bold tracking-tight text-white">
            My profile
          </h1>

          <button
            type="button"
            aria-label="Open Settings"
            onClick={() => navigateSubview('settings', 'forward')}
            className="w-10 h-10 rounded-full bg-[#1C1C1E] border border-white/[0.06] flex items-center justify-center text-white transition-transform duration-150 active:scale-[0.97] cursor-pointer hover:bg-[#242427] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]"
          >
            <Settings size={19} />
          </button>
        </header>

        {/* Centered 112px Avatar + Name + Clean Unboxed Karvaan Travel Summary */}
        <section className="flex flex-col items-center text-center pt-1">
          <div
            className="w-[112px] h-[112px] rounded-full p-[2px]"
            style={{
              background: '#EA580C',
              boxShadow: '0 0 32px rgba(234, 88, 12, 0.32)',
            }}
          >
            <UserAvatar
              name={effectiveName}
              photoURL={effectivePhoto}
              sizeClass="w-full h-full"
              textClass="text-4xl"
            />
          </div>

          <h2 className="mt-3.5 font-display text-[24px] font-bold text-white max-w-full truncate">
            {effectiveName}
          </h2>

          <p className="text-[13px] text-white/55 mt-1 tabular-nums">
            {session.primaryArchetype} · {myItineraries.length}{' '}
            {myItineraries.length === 1 ? 'itinerary' : 'itineraries'} ·{' '}
            {savedDestinations.length} saved
          </p>
        </section>

        {/* Horizontally Scrollable Karvaan Section Tabs */}
        <div
          role="tablist"
          aria-label="Profile sections"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
        >
          {PROFILE_TABS.map((tab) => {
            const isActive = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setActiveTab(tab);
                  setConfirmDeleteItineraryId(null);
                }}
                className={`h-9 px-4 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 transition-transform duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C] ${
                  isActive
                    ? 'bg-[#EA580C] text-[#0B0B0C]'
                    : 'bg-[#1C1C1E] text-white border border-white/[0.06] hover:bg-[#242427]'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {/* 1. MY ITINERARIES */}
        {activeTab === 'My Itineraries' && (
          <section className="space-y-3" aria-label="My Itineraries">
            {itinerariesLoading && myItineraries.length === 0 ? (
              <div className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-6 text-center space-y-2">
                <p className="text-[14px] font-medium text-white">
                  Loading your itineraries...
                </p>
                <p className="text-[12px] text-white/55">
                  Fetching synced routes from your Karvaan account.
                </p>
              </div>
            ) : myItineraries.length === 0 ? (
              <div className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-6 text-center space-y-3">
                <div className="w-11 h-11 mx-auto rounded-full bg-[#1C1C1E] flex items-center justify-center text-[#EA580C]">
                  <MapPin size={20} />
                </div>
                <div>
                  <h3 className="font-display text-[16px] font-bold text-white">
                    No itineraries built yet
                  </h3>
                  <p className="text-[13px] text-white/55 mt-1">
                    Pick a destination in Discover to build a day-by-day trip
                    route.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenArchetype}
                  className="h-10 px-5 rounded-full bg-[#EA580C] text-[#0B0B0C] text-[13px] font-bold transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                >
                  Explore Destinations
                </button>
              </div>
            ) : (
              myItineraries.map((itin) => {
                const dest =
                  DESTINATIONS.find((d) => d.id === itin.destinationId) ||
                  DESTINATIONS[0];
                const stopsCount = itin.days.reduce(
                  (acc, day) => acc + day.stops.length,
                  0
                );
                const isExported = exportedItineraryId === itin.id;
                const isConfirmingDelete =
                  confirmDeleteItineraryId === itin.id;

                return (
                  <article
                    key={itin.id}
                    className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-4 space-y-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenItinerary(itin)}
                      className="block w-full rounded-[16px] overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]"
                    >
                      <SafeImage
                        src={dest.heroImage}
                        alt={itin.destinationName}
                        fallbackLabel={itin.destinationName}
                        className="w-full h-44 object-cover"
                      />
                    </button>

                    <div className="space-y-1">
                      <h3 className="font-display text-[16px] font-bold text-white">
                        {itin.title ||
                          `${itin.destinationName} · ${itin.daysCount} Days`}
                      </h3>
                      <p className="text-[12px] text-white/55 tabular-nums">
                        {itin.budgetTier} pace · {stopsCount}{' '}
                        {stopsCount === 1 ? 'stop' : 'stops'} ·{' '}
                        {itin.isPublic ? 'Public' : 'Private'}
                        {itin.lastSyncedAt ? ` · ${itin.lastSyncedAt}` : ''}
                      </p>
                      {itin.subtitle && (
                        <p className="text-[14px] text-white/80 leading-relaxed pt-0.5">
                          {itin.subtitle}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenItinerary(itin)}
                          className="h-9 px-4 rounded-full bg-[#EA580C] text-[#0B0B0C] text-[12px] font-bold whitespace-nowrap transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                        >
                          Open Route
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportItinerary(itin)}
                          className={`h-9 px-3.5 rounded-full text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-transform duration-150 active:scale-[0.97] cursor-pointer ${
                            isExported
                              ? 'bg-[#EA580C]/20 text-[#fb923c] border border-[#EA580C]/40'
                              : 'bg-[#1C1C1E] hover:bg-[#242427] text-white border border-white/[0.08]'
                          }`}
                        >
                          {isExported ? (
                            <>
                              <Check size={14} strokeWidth={2.5} />
                              <span>PDF Saved</span>
                            </>
                          ) : (
                            <>
                              <FileDown size={14} className="text-[#EA580C]" />
                              <span>Export PDF</span>
                            </>
                          )}
                        </button>
                      </div>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteItineraryId(null)}
                            className="h-9 px-3 rounded-full bg-[#1C1C1E] text-white/75 text-[12px] font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteItineraryId(null);
                              onDeleteItinerary(itin.id);
                            }}
                            className="h-9 px-3 rounded-full bg-red-600 hover:bg-red-500 text-white text-[12px] font-semibold cursor-pointer"
                          >
                            Confirm
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete ${itin.destinationName} itinerary`}
                          onClick={() => setConfirmDeleteItineraryId(itin.id)}
                          className="w-9 h-9 rounded-full bg-[#1C1C1E] hover:bg-red-500/15 text-white/55 hover:text-red-400 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* 2. SAVED TRIPS */}
        {activeTab === 'Saved Trips' && (
          <section className="space-y-3" aria-label="Saved Trips">
            {savedDestinationsLoading && savedDestinations.length === 0 ? (
              <div className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-6 text-center space-y-2">
                <p className="text-[14px] font-medium text-white">
                  Loading saved destinations...
                </p>
                <p className="text-[12px] text-white/55">
                  Fetching your bookmarked destinations across India.
                </p>
              </div>
            ) : savedDestinations.length === 0 ? (
              <div className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-6 text-center space-y-3">
                <div className="w-11 h-11 mx-auto rounded-full bg-[#1C1C1E] flex items-center justify-center text-[#EA580C]">
                  <Bookmark size={20} />
                </div>
                <div>
                  <h3 className="font-display text-[16px] font-bold text-white">
                    No saved destinations yet
                  </h3>
                  <p className="text-[13px] text-white/55 mt-1">
                    Bookmark destinations in Discover to keep them handy here.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenArchetype}
                  className="h-10 px-5 rounded-full bg-[#EA580C] text-[#0B0B0C] text-[13px] font-bold transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                >
                  Browse Discover
                </button>
              </div>
            ) : (
              savedDestinations.map((dest) => (
                <article
                  key={dest.id}
                  className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-4 space-y-3"
                >
                  <button
                    type="button"
                    onClick={() => onSelectDestination(dest)}
                    className="block w-full rounded-[16px] overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]"
                  >
                    <SafeImage
                      src={dest.heroImage}
                      alt={dest.name}
                      fallbackLabel={dest.name}
                      className="w-full h-44 object-cover"
                    />
                  </button>

                  <div className="space-y-1">
                    <h3 className="font-display text-[16px] font-bold text-white">
                      {dest.name}, {dest.state}
                    </h3>
                    <p className="text-[12px] text-white/55 tabular-nums">
                      {dest.region} · Est. ₹
                      {dest.dailyBudget.Balanced.toLocaleString('en-IN')}/day ·{' '}
                      {dest.defaultDays} days
                    </p>
                    <p className="text-[14px] text-white/80 leading-relaxed pt-0.5">
                      {dest.subtitle}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onSelectDestination(dest)}
                      className="h-9 px-4 rounded-full bg-[#EA580C] text-[#0B0B0C] text-[12px] font-bold whitespace-nowrap transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                    >
                      View Destination
                    </button>
                    <button
                      type="button"
                      onClick={() => onUnsaveDestination(dest.id)}
                      className="h-9 px-3.5 rounded-full bg-[#1C1C1E] hover:bg-red-500/15 text-white/75 hover:text-red-400 border border-white/[0.06] text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </article>
              ))
            )}
          </section>
        )}

        {/* 3. MY TRIBES */}
        {activeTab === 'My Tribes' && (
          <section className="space-y-3" aria-label="My Tribes">
            {joinedTribes.length === 0 ? (
              <div className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-6 text-center space-y-3">
                <div className="w-11 h-11 mx-auto rounded-full bg-[#1C1C1E] flex items-center justify-center text-[#EA580C]">
                  <Users size={20} />
                </div>
                <div>
                  <h3 className="font-display text-[16px] font-bold text-white">
                    No tribes joined yet
                  </h3>
                  <p className="text-[13px] text-white/55 mt-1">
                    Join or create a travel tribe to coordinate routes with
                    like-minded explorers.
                  </p>
                </div>
                {onOpenTribes && (
                  <button
                    type="button"
                    onClick={onOpenTribes}
                    className="h-10 px-5 rounded-full bg-[#EA580C] text-[#0B0B0C] text-[13px] font-bold transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                  >
                    Explore Tribes
                  </button>
                )}
              </div>
            ) : (
              <>
                {joinedTribes.map((tribe) => (
                  <article
                    key={tribe.id}
                    className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display text-[16px] font-bold text-white truncate">
                          {tribe.name}
                        </h3>
                        <p className="text-[12px] text-white/55 mt-0.5 tabular-nums">
                          {tribe.destinationName
                            ? `${tribe.destinationName} · `
                            : ''}
                          {tribe.memberIds.length}{' '}
                          {tribe.memberIds.length === 1 ? 'member' : 'members'}{' '}
                          · {tribe.isPublic ? 'Public' : 'Private'}
                        </p>
                      </div>
                      {onOpenTribes && (
                        <button
                          type="button"
                          onClick={onOpenTribes}
                          className="h-9 px-3.5 rounded-full bg-[#1C1C1E] hover:bg-[#242427] border border-white/[0.08] text-white text-[12px] font-semibold whitespace-nowrap shrink-0 transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                        >
                          Open
                        </button>
                      )}
                    </div>
                    {tribe.description && (
                      <p className="text-[14px] text-white/80 leading-relaxed">
                        {tribe.description}
                      </p>
                    )}
                  </article>
                ))}

                {onOpenTribes && (
                  <button
                    type="button"
                    onClick={onOpenTribes}
                    className="w-full h-11 rounded-full bg-[#1C1C1E] hover:bg-[#242427] border border-white/[0.06] text-white text-[13px] font-semibold transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                  >
                    Manage All Tribes
                  </button>
                )}
              </>
            )}
          </section>
        )}

        {/* 4. VIBE PROFILE */}
        {activeTab === 'Vibe Profile' && (
          <section className="space-y-3" aria-label="Vibe Profile">
            <div className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-4 space-y-4">
              <div className="flex items-start gap-3.5">
                <span className="w-12 h-12 rounded-2xl bg-[#EA580C]/15 border border-[#EA580C]/30 flex items-center justify-center text-2xl shrink-0">
                  {arch.emoji}
                </span>
                <div className="min-w-0">
                  <p className="text-[12px] text-[#EA580C] font-semibold">
                    Primary Travel Archetype
                  </p>
                  <h3 className="font-display text-[18px] font-bold text-white">
                    {session.primaryArchetype}
                  </h3>
                  <p className="text-[13px] text-white/55 mt-0.5">
                    Secondary: {session.secondaryArchetype}
                  </p>
                </div>
              </div>

              <p className="text-[14px] text-white/85 leading-relaxed">
                {arch.tagline}
              </p>

              {/* 5-Axis Vibe Scores */}
              <div className="space-y-2.5 pt-1">
                {VIBE_AXIS_LABELS.map((axis, idx) => {
                  const rawScore = session.blendedScores?.[idx] ?? 0.5;
                  const normalizedScore =
                    rawScore <= 1 ? rawScore * 100 : rawScore;
                  const score = Math.max(
                    0,
                    Math.min(100, Math.round(normalizedScore))
                  );
                  return (
                    <div key={axis} className="space-y-1">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-white/75 font-medium">
                          {axis}
                        </span>
                        <span className="text-white/55 tabular-nums">
                          {score}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[#1C1C1E] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#EA580C]"
                          style={{ width: `${score}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onRetakeQuiz}
                  className="flex-1 h-11 px-4 rounded-full bg-[#EA580C] hover:bg-[#f97316] text-[#0B0B0C] text-[13px] font-bold inline-flex items-center justify-center gap-2 transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                >
                  <Sparkles size={16} />
                  <span>
                    {session.hasCompletedQuiz
                      ? 'Retake Vibe Quiz'
                      : 'Take Vibe Quiz'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onOpenArchetype}
                  className="flex-1 h-11 px-4 rounded-full bg-[#1C1C1E] hover:bg-[#242427] border border-white/[0.08] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                >
                  <Compass size={16} />
                  <span>Matched Destinations</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* 5. TRAVEL BADGES */}
        {activeTab === 'Travel Badges' && (
          <section className="space-y-3" aria-label="Travel Badges">
            {/* Real Passport Stamp & Badge Summary */}
            <div className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-4 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-[16px] font-bold text-white">
                    Passport Progress
                  </h3>
                  <p className="text-[12px] text-white/55 mt-0.5 tabular-nums">
                    {visitedStamps.length}{' '}
                    {visitedStamps.length === 1 ? 'stamp' : 'stamps'} collected
                    · {rareStampsCount} rare · {badges.length}{' '}
                    {badges.length === 1 ? 'badge' : 'badges'}
                  </p>
                </div>
                {onOpenPassport && (
                  <button
                    type="button"
                    onClick={onOpenPassport}
                    className="h-9 px-4 rounded-full bg-[#EA580C] text-[#0B0B0C] text-[12px] font-bold whitespace-nowrap shrink-0 transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                  >
                    Open Passport
                  </button>
                )}
              </div>
            </div>

            {badges.length === 0 ? (
              <div className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-6 text-center space-y-3">
                <div className="w-11 h-11 mx-auto rounded-full bg-[#1C1C1E] flex items-center justify-center text-[#EA580C]">
                  <Stamp size={20} />
                </div>
                <div>
                  <h3 className="font-display text-[16px] font-bold text-white">
                    No travel badges unlocked yet
                  </h3>
                  <p className="text-[13px] text-white/55 mt-1">
                    Check in at itinerary stops to earn City Explorer badges (5
                    stamps in one city) and Wanderer (50), Ranger (100), and
                    Legend (200) milestones.
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {badges.map((badge) => (
                  <article
                    key={badge.id}
                    className="rounded-[20px] bg-[#161618] border border-white/[0.06] p-4 flex items-start gap-3"
                  >
                    <span className="w-10 h-10 rounded-full bg-[#EA580C]/20 text-[#EA580C] flex items-center justify-center shrink-0">
                      <Award size={19} />
                    </span>
                    <div className="min-w-0">
                      <h4 className="font-display text-[14px] font-bold text-white truncate">
                        {badge.name || badge.title}
                      </h4>
                      <p className="text-[12px] text-white/55 mt-0.5 tabular-nums">
                        {badge.city
                          ? `${badge.city} · `
                          : badge.threshold || badge.milestone_count
                            ? `${badge.threshold || badge.milestone_count} stamps · `
                            : ''}
                        {badge.serial_number ? `${badge.serial_number} · ` : ''}
                        {formatBadgeUnlockDate(badge.unlocked_at)}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
