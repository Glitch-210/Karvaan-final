export type ScreenView =
  | 'welcome'
  | 'quiz'
  | 'archetype'
  | 'discover'
  | 'detail'
  | 'itinerary'
  | 'passport'
  | 'tribes'
  | 'profile';

export type ArchetypeName =
  | 'Culture Cartographer'
  | 'Solitude Seeker'
  | 'Adrenaline Nomad'
  | 'Slow Wanderer'
  | 'Social Explorer'
  | 'Luxury Escapist'
  | 'Flavour Pilgrim'
  | 'Surprise Me';

export type AxisScores = [number, number, number, number, number]; // [Adventure, Social, Budget, Nature, Culture]

export interface ArchetypeDefinition {
  name: ArchetypeName;
  emoji: string;
  tagline: string;
  scores: AxisScores;
}

export interface QuizOption {
  id: string;
  emoji: string;
  title: string;
  subtitle: string;
  scores: AxisScores;
  archetypeBoost: ArchetypeName;
}

export interface QuizQuestion {
  id: number;
  prompt: string;
  options: [QuizOption, QuizOption, QuizOption, QuizOption];
}

export type BudgetTier = 'Save' | 'Balanced' | 'Splurge';

export type KarvaanTravelMode = 'DRIVING' | 'WALKING' | 'CYCLING' | 'TWO_WHEELER';

export type MapThemePreference = 'auto' | 'light' | 'dark';

export type TravelMapMarkerState =
  | 'upcoming'
  | 'visited'
  | 'skipped'
  | 'closed'
  | 'tribe'
  | 'ghost';

export interface TravelMapMarker {
  id: string;
  lat: number;
  lng: number;
  category: StampCategory;
  state: TravelMapMarkerState;
  label?: string;
  title?: string;
  subtitle?: string;
  badgeCount?: number;
  selected?: boolean;
  pulsing?: boolean;
  opacity?: number;
}

export interface TravelMapRoute {
  coordinates: [number, number][]; // [lng, lat][]
  color?: string;
  casingColor?: string;
  dashed?: boolean;
}

export interface TribeMapPick {
  id: string;
  title: string;
  city: string;
  category: StampCategory;
  lat: number;
  lng: number;
  stampCount: number;
  tip: string;
  openingHours?: string;
  estimatedCost?: number;
  duration?: string;
  indoor?: boolean;
}

export interface OfflineMapPack {
  itineraryId: string;
  destinationName: string;
  bbox: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
  minZoom: number;
  maxZoom: number;
  tileCount: number;
  estimatedBytes: number;
  downloadedBytes: number;
  downloadedAtMs: number;
  expiresAtMs: number;
  keepForever: boolean;
  tileUrls: string[];
}

export interface PlaceAttribution {
  displayName: string;
  uri?: string;
}

export interface HighlightItem {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  image: string;
  lat?: number;
  lng?: number;
  placeId?: string;
}

export type DisruptionType = 'Rain' | 'Closed' | 'Late' | 'Other';

export interface RescueAlternative {
  id: string;
  title: string;
  category: string;
  matchPercent: number;
  indoor: boolean;
  costDelta: number;
  newCost: number;
  duration: string;
  durationEstimated?: boolean;
  costEstimated?: boolean;
  reason: string;
  disruptions: DisruptionType[];
  lat?: number;
  lng?: number;
  placeId?: string;
  source?: 'osm';
  image?: string;
  imageCredit?: string;
  imageLicense?: string;
  imagePage?: string;
  photoAttribution?: PlaceAttribution;
}

export type StopStatus = 'upcoming' | 'visited' | 'skipped';

export type StampShape = 'postmark' | 'immigration' | 'retro';

export type StampCategory =
  | 'Food'
  | 'Nature'
  | 'Culture'
  | 'Adventure'
  | 'Nightlife';

export type StampRarity = 'common' | 'rare';

export interface ItineraryStop {
  id: string;
  time: string;
  title: string;
  duration: string;
  durationEstimated?: boolean;
  cost: number;
  costEstimated?: boolean;
  tags: string[];
  image?: string;
  imageCredit?: string;
  imageLicense?: string;
  imagePage?: string;
  source?: 'osm';
  indoor?: boolean;
  rescuedFrom?: string;
  completed?: boolean;
  status?: StopStatus;
  checkedInAt?: string;
  verifiedCheckIn?: boolean;
  checkInMethod?: 'gps' | 'manual';
  checkInDistanceMeters?: number;
  checkInAccuracyMeters?: number;
  skippedReason?: 'skipped' | 'closed';
  lat?: number;
  lng?: number;
  placeId?: string;
  photoAttribution?: PlaceAttribution;
}

export interface PassportStamp {
  id: string;
  user_id: string;
  place_id: string;
  place_name: string;
  city: string;
  timestamp: string;
  verified: boolean;
  stamp_type: StampShape;
  rarity: StampRarity;
  rarity_title?: string;
  category: StampCategory;
  rotation: number;
  note?: string;
  photo_url?: string;
  status?: 'visited' | 'skipped';
  itinerary_id?: string;
  day_number?: number;
  synced?: boolean;
}

export type DistanceUnit = 'km' | 'mi';

export interface PassportBadge {
  id: string;
  user_id: string;
  badge_type: 'city_explorer' | 'wanderer' | 'ranger' | 'legend';
  title: string;
  tier?: 1 | 2 | 3;
  name?: string;
  threshold?: number;
  city?: string;
  milestone_count?: number;
  unlocked_at: string;
  serial_number?: string;
  shared?: boolean;
  synced?: boolean;
}

export interface ItineraryDay {
  dayNumber: number;
  title: string;
  stops: ItineraryStop[];
}

export interface Destination {
  id: string;
  name: string;
  state: string;
  region: string;
  subtitle: string;
  description: string;
  heroImage: string;
  carouselTagline: string;
  carouselIcon: string;
  weather: string;
  weatherIcon: string;
  defaultDays: number;
  dailyBudget: Record<BudgetTier, number>;
  vibes: string[];
  axes: AxisScores;
  localIntel: string;
  highlights: {
    spots: HighlightItem[];
    food: HighlightItem[];
    stays: HighlightItem[];
  };
  dayTemplates: ItineraryDay[];
  rescuePool: RescueAlternative[];
}

export type ChecklistCategory = 'Essential' | 'Destination' | 'Custom';

export interface ChecklistItem {
  id: string;
  label: string;
  category: ChecklistCategory;
  checked: boolean;
}

export interface SavedItinerary {
  id: string;
  ownerId?: string;
  destinationId: string;
  destinationName: string;
  title?: string;
  daysCount: number;
  budgetTier: BudgetTier;
  budgetCap: number;
  subtitle: string;
  days: ItineraryDay[];
  preTripChecklist: ChecklistItem[];
  isOfflineSaved: boolean;
  isPublic?: boolean;
  startDate?: string;
  endDate?: string;
  timezone?: string;
  personalizationNote?: string;
  aiGenerated?: boolean;
  updatedAtMillis?: number;
  lastSyncedAt: string;
  syncError: boolean;
}

export interface VibeQuizResult {
  primaryArchetype: ArchetypeName;
  secondaryArchetype: ArchetypeName;
  blendedScores: AxisScores;
  quizAnswers: Record<string, string>;
}

export interface FirestoreUserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  vibeQuizResult?: VibeQuizResult | null;
  travelStyle: string;
  budget: BudgetTier;
}

export interface ArchetypeDistributionStats {
  counts: Record<ArchetypeName, number>;
  totalCount: number;
  updatedAtMillis: number;
}

export interface SavedDestinationRecord {
  id: string;
  uid: string;
  destinationId: string;
  savedAtMillis: number;
}

export type TripPodRole = 'owner' | 'editor' | 'viewer';

export type TripPodInvitationStatus = 'active' | 'accepted' | 'revoked' | 'expired';

export interface TripPodMemberProfile {
  displayName: string;
  photoURL?: string;
}

export interface TripPodInvitation {
  id: string; // SHA-256 tokenHash
  podId: string;
  role: Exclude<TripPodRole, 'owner'>;
  status: TripPodInvitationStatus;
  createdBy: string;
  createdByName?: string;
  invitedEmailHint?: string;
  invitedEmailHash?: string;
  createdAtMillis: number;
  expiresAtMillis: number;
  acceptedBy?: string;
  acceptedAtMillis?: number;
  revokedBy?: string;
  revokedAtMillis?: number;
}

export interface FirestoreTribe {
  id: string;
  name: string;
  description: string;
  groupLink?: string;
  destinationName?: string;
  ownerId: string;
  memberIds: string[];
  isPublic: boolean;
  createdAtMillis: number;
  // Phase 7A Trip Pod extensions (optional for legacy Tribe compatibility)
  isTripPod?: boolean;
  itineraryId?: string;
  destinationId?: string;
  datesLabel?: string;
  roles?: Record<string, TripPodRole>;
  memberProfiles?: Record<string, TripPodMemberProfile>;
  lastInviteId?: string;
  lastUpdatedMemberUid?: string;
  updatedAtMillis?: number;
}

export interface TribeMemberProfileDoc {
  uid: string;
  displayName: string;
  photoURL?: string;
  joinedAtMillis: number;
}

export interface TribePost {
  id: string;
  authorId: string;
  authorName: string;
  authorPhotoURL?: string;
  text: string;
  createdAtMillis: number;
}

export type PodSuggestionKind =
  | 'add_stop'
  | 'remove_stop'
  | 'reorder_stops'
  | 'update_time'
  | 'move_stop';

export type PodSuggestionStatus = 'pending' | 'approved' | 'rejected' | 'applied';

export interface PodSuggestion {
  id: string;
  podId: string;
  itineraryId: string;
  kind: PodSuggestionKind;
  status: PodSuggestionStatus;
  authorId: string;
  authorName: string;
  authorRole: TripPodRole;
  targetDayNumber: number;
  toDayNumber?: number;
  targetStopId?: string;
  targetStopTitle?: string;
  orderedStopIds?: string[];
  placeId?: string;
  placeName?: string;
  placeCategory?: StampCategory;
  placeCost?: number;
  placeCostEstimated?: boolean;
  placeDuration?: string;
  placeDurationEstimated?: boolean;
  placeLat?: number;
  placeLng?: number;
  placeIndoor?: boolean;
  placeImage?: string;
  placeImageCredit?: string;
  placeImageLicense?: string;
  placeImagePage?: string;
  proposedTime?: string;
  explanation: string;
  votesByUser: Record<string, boolean>;
  decisionNote?: string;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAtMillis?: number;
  appliedBy?: string;
  appliedAtMillis?: number;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export type PodActivityActionType =
  | 'member_joined'
  | 'suggestion_created'
  | 'suggestion_approved'
  | 'suggestion_rejected'
  | 'suggestion_applied'
  | 'stop_added'
  | 'stop_removed'
  | 'stop_moved'
  | 'stops_reordered'
  | 'stop_time_updated';

export interface PodActivityItem {
  id: string;
  podId: string;
  actorId: string;
  actorName: string;
  actorPhotoURL?: string;
  actionType: PodActivityActionType;
  summary: string;
  suggestionId?: string;
  stopId?: string;
  placeId?: string;
  createdAtMillis: number;
}

export type BuddyTravelPace = 'Slow' | 'Balanced' | 'Fast';

export interface BuddyListing {
  id: string;
  uid: string;
  displayName: string;
  photoURL?: string;
  archetype: ArchetypeName;
  blendedScores: AxisScores;
  destinationId?: string;
  destinationName: string;
  datesLabel: string;
  travelPace: BuddyTravelPace;
  vibeNote: string;
  status: 'open' | 'paused';
  createdAtMillis: number;
  updatedAtMillis: number;
}

export type BuddyRequestStatus = 'pending' | 'accepted' | 'declined';

export interface BuddyRequest {
  id: string;
  listingId: string;
  fromUid: string;
  fromName: string;
  fromPhotoURL?: string;
  fromArchetype: ArchetypeName;
  toUid: string;
  toName: string;
  destinationName: string;
  message: string;
  status: BuddyRequestStatus;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface Meetup {
  id: string;
  hostId: string;
  hostName: string;
  title: string;
  description: string;
  groupLink?: string;
  destinationName: string;
  spotName: string;
  dateTimeLabel: string;
  category: StampCategory;
  maxAttendees: number;
  attendeeIds: string[];
  status: 'open' | 'full' | 'cancelled';
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface MeetupAttendee {
  uid: string;
  displayName: string;
  photoURL?: string;
  joinedAtMillis: number;
}

export type AppNotificationType =
  | 'pod_invite'
  | 'pod_suggestion'
  | 'suggestion_decision'
  | 'buddy_request'
  | 'buddy_accepted'
  | 'meetup_rsvp'
  | 'tribe_post';

export type TribesWorkspaceTab = 'tribes' | 'buddies' | 'meetups';

export interface AppNotification {
  id: string;
  recipientUid: string;
  actorUid: string;
  actorName: string;
  type: AppNotificationType;
  title: string;
  body: string;
  targetTab: TribesWorkspaceTab;
  relatedId?: string;
  read: boolean;
  createdAtMillis: number;
}

export interface UserSession {
  name: string;
  email?: string;
  photoURL?: string;
  phone?: string;
  authMethod: 'email' | 'phone' | 'google' | 'guest';
  quizAnswers: Record<number, string>;
  primaryArchetype: ArchetypeName;
  secondaryArchetype: ArchetypeName;
  blendedScores: AxisScores;
  hasCompletedQuiz?: boolean;
}
