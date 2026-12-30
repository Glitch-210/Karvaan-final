import {
  Award,
  Bell,
  Compass,
  ExternalLink,
  HeartHandshake,
  KeyRound,
  Link2,
  Lock,
  MapPin,
  Stamp as StampIcon,
  Users,
} from 'lucide-react';
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  addTribePostDoc,
  deleteTribePostDoc,
  subscribeTribeMembers,
  subscribeTribePosts,
  updateTribeMetaDoc,
} from '../services/firestoreService';
import { acceptPodInvitation } from '../services/tripPodService';
import {
  AppNotification,
  ArchetypeName,
  AxisScores,
  FirestoreTribe,
  PodSuggestionKind,
  SavedItinerary,
  TribeMemberProfileDoc,
  TribePost,
  TribesWorkspaceTab,
  TripPodRole,
} from '../types/karvaan';
import { TribePoll } from '../utils/tribePlanningUtils';
import {
  normalizeSafeGroupLink,
  parseDescriptionWithLinks,
} from '../utils/tribesSocialUtils';
import {
  canParticipateInCollaboration,
  resolveMemberRole,
} from '../utils/tripPodUtils';
import { NotificationsDrawer } from './NotificationsDrawer';
import {
  TribeExpensesPanel,
  TribePollsPanel,
} from './TribeCollaborationPanels';
import {
  TripPodActivityPanel,
  TripPodSharedItineraryPanel,
  TripPodSuggestionsPanel,
} from './TripPodCollabPanels';
import { TripPodMembersPanel } from './TripPodMembersPanel';
import { UserAvatar } from './UserAvatar';

const BuddyMatchPanel = React.lazy(() =>
  import('./BuddyMatchPanel').then((m) => ({ default: m.BuddyMatchPanel }))
);
const MeetupsPanel = React.lazy(() =>
  import('./MeetupsPanel').then((m) => ({ default: m.MeetupsPanel }))
);

interface TribePostsPanelProps {
  tribeId: string;
  currentUser: {
    uid: string;
    displayName: string;
    photoURL?: string;
  };
}

const TribePostsPanel: React.FC<TribePostsPanelProps> = ({
  tribeId,
  currentUser,
}) => {
  const [posts, setPosts] = useState<TribePost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsubscribe = subscribeTribePosts(
      tribeId,
      (nextPosts) => {
        setPosts(nextPosts);
        setLoading(false);
      },
      () => {
        setError('Could not load tribe posts.');
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [tribeId]);

  const handleSubmitPost = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    try {
      await addTribePostDoc(tribeId, currentUser, trimmed);
      setDraft('');
    } catch {
      setError('Failed to send post. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    setError(null);
    try {
      await deleteTribePostDoc(tribeId, postId);
    } catch {
      setError('Could not delete post.');
    }
  };

  return (
    <div className="bg-[#f9f2ef] rounded-2xl p-4 space-y-3 border border-[#e0c0b1]/35">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[#773300] flex items-center gap-1.5">
          <span className="material-symbols-outlined text-[16px]">forum</span>
          <span>Members Feed ({posts.length})</span>
        </span>
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-[#ba1a1a] bg-[#ffdad6]/60 px-3 py-2 rounded-xl"
        >
          {error}
        </p>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-3 text-xs text-[#584236]">
          <span className="material-symbols-outlined text-base text-[#ff7a1a] animate-spin">
            progress_activity
          </span>
          <span>Loading posts...</span>
        </div>
      ) : posts.length === 0 ? (
        <p className="text-xs text-[#584236] bg-white rounded-xl px-3.5 py-3 border border-[#e0c0b1]/25">
          No messages yet — share a tip or introduce yourself to the tribe!
        </p>
      ) : (
        <ul className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {posts.map((post) => {
            const isAuthor = post.authorId === currentUser.uid;
            const isBadgeMilestone = post.text.includes('unlocked the ');
            const isStampEvent =
              post.text.includes('earned the ') || post.text.includes('stamped ');
            return (
              <li
                key={post.id}
                className={`rounded-xl p-3 border space-y-1.5 ${
                  isBadgeMilestone || isStampEvent
                    ? 'bg-gradient-to-br from-[#FFF9EE] to-[#FFF2E2] border-amber-400/55'
                    : 'bg-white border-[#e0c0b1]/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <UserAvatar
                      name={post.authorName}
                      photoURL={post.authorPhotoURL}
                      sizeClass="w-6 h-6"
                      textClass="text-[10px]"
                    />
                    <span className="text-xs font-semibold text-[#1d1b19] truncate">
                      {post.authorName}
                    </span>
                    {(isBadgeMilestone || isStampEvent) && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-[#9C4500] text-[10px] font-bold shrink-0">
                        {isBadgeMilestone ? (
                          <Award size={11} />
                        ) : (
                          <StampIcon size={11} />
                        )}
                        <span>
                          {isBadgeMilestone ? 'Milestone' : 'Passport Stamp'}
                        </span>
                      </span>
                    )}
                    <span className="text-[10px] text-[#8c7264] shrink-0">
                      {new Date(post.createdAtMillis).toLocaleTimeString(
                        'en-IN',
                        { hour: '2-digit', minute: '2-digit' }
                      )}
                    </span>
                  </div>
                  {isAuthor && (
                    <button
                      type="button"
                      aria-label="Delete post"
                      onClick={() => {
                        void handleDeletePost(post.id);
                      }}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[#8c7264] hover:text-[#ba1a1a] hover:bg-[#ffdad6]/50 cursor-pointer shrink-0"
                    >
                      <span className="material-symbols-outlined text-[15px]">
                        delete
                      </span>
                    </button>
                  )}
                </div>
                <p className="text-xs text-[#1d1b19] leading-relaxed whitespace-pre-wrap break-words">
                  {post.text}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={handleSubmitPost} className="flex items-center gap-2 pt-1">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Write a message to your tribe..."
          maxLength={1000}
          className="flex-1 h-10 px-3.5 rounded-full bg-white text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending}
          className="px-4 h-10 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-45 text-white text-xs font-semibold cursor-pointer shrink-0"
        >
          {sending ? '...' : 'Post'}
        </button>
      </form>
    </div>
  );
};

interface PublicTribeMembersSubpanelProps {
  tribe: FirestoreTribe;
  currentUid: string;
  members: TribeMemberProfileDoc[];
  loading: boolean;
}

const PublicTribeMembersSubpanel: React.FC<PublicTribeMembersSubpanelProps> = ({
  tribe,
  currentUid,
  members,
  loading,
}) => {
  return (
    <div className="bg-[#f9f2ef] rounded-2xl p-4 space-y-3 border border-[#e0c0b1]/35">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#773300] inline-flex items-center gap-1.5">
          <Users size={14} />
          <span>Tribe Members ({tribe.memberIds.length})</span>
        </span>
        <span className="text-[10px] font-medium text-[#584236]">
          Visible only to joined members
        </span>
      </div>
      {loading ? (
        <p className="text-xs text-[#584236] py-2">Loading members...</p>
      ) : members.length === 0 ? (
        <p className="text-xs text-[#584236] bg-white rounded-xl p-3 border border-[#e0c0b1]/25">
          Member roster updates as fellow explorers join.
        </p>
      ) : (
        <ul className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {members.map((m) => {
            const isCreator = m.uid === tribe.ownerId;
            const isYou = m.uid === currentUid;
            return (
              <li
                key={m.uid}
                className="bg-white rounded-xl px-3 py-2 border border-[#e0c0b1]/25 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <UserAvatar
                    name={m.displayName}
                    photoURL={m.photoURL}
                    sizeClass="w-7 h-7"
                    textClass="text-[11px]"
                  />
                  <span className="text-xs font-semibold text-[#1d1b19] truncate">
                    {m.displayName}
                    {isYou ? ' (You)' : ''}
                  </span>
                </div>
                {isCreator && (
                  <span className="px-2 py-0.5 rounded-full bg-[#ffdbca] text-[#773300] text-[10px] font-bold shrink-0">
                    Creator
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

interface PublicTribeJoinedMembersObserverProps {
  tribeId: string;
  onMembersLoaded: (tribeId: string, members: TribeMemberProfileDoc[]) => void;
  onLoadingChange?: (tribeId: string, loading: boolean) => void;
}

const PublicTribeJoinedMembersObserver: React.FC<
  PublicTribeJoinedMembersObserverProps
> = ({ tribeId, onMembersLoaded, onLoadingChange }) => {
  useEffect(() => {
    onLoadingChange?.(tribeId, true);
    const unsub = subscribeTribeMembers(
      tribeId,
      (list) => {
        onMembersLoaded(tribeId, list);
        onLoadingChange?.(tribeId, false);
      },
      () => {
        onLoadingChange?.(tribeId, false);
      }
    );
    return () => unsub();
  }, [tribeId, onMembersLoaded, onLoadingChange]);

  return null;
};

interface TribesScreenProps {
  currentUser: {
    uid: string;
    displayName: string;
    photoURL?: string;
  };
  userArchetype: ArchetypeName;
  userBlendedScores: AxisScores;
  tribes: FirestoreTribe[];
  notifications: AppNotification[];
  loading: boolean;
  error: string | null;
  focusedTribeId?: string | null;
  initialInviteCode?: string | null;
  accessibleItineraryIds?: string[];
  sharedItinerariesById?: Record<string, SavedItinerary>;
  onClearFocusedTribe?: () => void;
  onClearInitialInviteCode?: () => void;
  onOpenLinkedItinerary?: (itineraryId: string) => void;
  onCreateTribe: (input: {
    name: string;
    description: string;
    destinationName?: string;
    groupLink?: string;
  }) => Promise<void>;
  onJoinTribe: (tribeId: string) => Promise<void>;
  onLeaveTribe: (tribeId: string) => Promise<void>;
  onChangeMemberRole?: (
    podId: string,
    targetUid: string,
    nextRole: Exclude<TripPodRole, 'owner'>
  ) => Promise<void>;
  onRemoveMember?: (podId: string, targetUid: string) => Promise<void>;
  onDeletePod?: (podId: string) => Promise<void>;
}

type TribeHubTab =
  | 'itinerary'
  | 'suggestions'
  | 'activity'
  | 'feed'
  | 'polls'
  | 'expenses'
  | 'members';

export const TribesScreen: React.FC<TribesScreenProps> = ({
  currentUser,
  userArchetype,
  userBlendedScores,
  tribes,
  notifications,
  loading,
  error,
  focusedTribeId,
  initialInviteCode,
  accessibleItineraryIds = [],
  sharedItinerariesById = {},
  onClearFocusedTribe,
  onClearInitialInviteCode,
  onOpenLinkedItinerary,
  onCreateTribe,
  onJoinTribe,
  onLeaveTribe,
  onChangeMemberRole,
  onRemoveMember,
  onDeletePod,
}) => {
  const [workspaceTab, setWorkspaceTab] = useState<TribesWorkspaceTab>('tribes');
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [tribeName, setTribeName] = useState('');
  const [tribeDest, setTribeDest] = useState('');
  const [tribeDesc, setTribeDesc] = useState('');
  const [tribeGroupLink, setTribeGroupLink] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [busyTribeId, setBusyTribeId] = useState<string | null>(null);
  const [expandedTribeId, setExpandedTribeId] = useState<string | null>(null);
  const [activeTabByTribe, setActiveTabByTribe] = useState<
    Record<string, TribeHubTab>
  >({});
  const [suggestionDraftByPod, setSuggestionDraftByPod] = useState<
    Record<
      string,
      {
        kind: PodSuggestionKind;
        dayNumber: number;
        stopId?: string;
        nonce: number;
      }
    >
  >({});
  const [pollsByTribe, setPollsByTribe] = useState<Record<string, TribePoll[]>>(
    {}
  );
  const [publicMembersByTribe, setPublicMembersByTribe] = useState<
    Record<string, TribeMemberProfileDoc[]>
  >({});
  const [publicMembersLoading, setPublicMembersLoading] = useState<
    Record<string, boolean>
  >({});

  const [editingLinkTribeId, setEditingLinkTribeId] = useState<string | null>(null);
  const [groupLinkDraft, setGroupLinkDraft] = useState('');
  const [savingGroupLink, setSavingGroupLink] = useState(false);

  const [actionError, setActionError] = useState<string | null>(null);
  const [showInviteJoinBox, setShowInviteJoinBox] = useState(false);
  const [inviteCodeDraft, setInviteCodeDraft] = useState('');
  const [acceptingInvite, setAcceptingInvite] = useState(false);
  const [inviteStatusMsg, setInviteStatusMsg] = useState<string | null>(null);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  useEffect(() => {
    if (!focusedTribeId) return;
    setWorkspaceTab('tribes');
    setExpandedTribeId(focusedTribeId);
    setActiveTabByTribe((prev) => ({
      ...prev,
      [focusedTribeId]: prev[focusedTribeId] || 'members',
    }));
    onClearFocusedTribe?.();
  }, [focusedTribeId, onClearFocusedTribe]);

  useEffect(() => {
    if (!initialInviteCode) return;
    setWorkspaceTab('tribes');
    setShowInviteJoinBox(true);
    setInviteCodeDraft(initialInviteCode);
    onClearInitialInviteCode?.();
  }, [initialInviteCode, onClearInitialInviteCode]);

  const handlePollsChange = useCallback((tribeId: string, polls: TribePoll[]) => {
    setPollsByTribe((prev) => ({ ...prev, [tribeId]: polls }));
  }, []);

  const handlePublicMembersLoaded = useCallback(
    (tribeId: string, members: TribeMemberProfileDoc[]) => {
      setPublicMembersByTribe((prev) => ({ ...prev, [tribeId]: members }));
    },
    []
  );

  const handlePublicMembersLoading = useCallback(
    (tribeId: string, isLoading: boolean) => {
      setPublicMembersLoading((prev) => ({ ...prev, [tribeId]: isLoading }));
    },
    []
  );

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tribeName.trim()) {
      setCreateError('Please enter a tribe name.');
      return;
    }
    if (!tribeDesc.trim()) {
      setCreateError('Please add a short description for fellow travelers.');
      return;
    }
    const linkCheck = normalizeSafeGroupLink(tribeGroupLink);
    if (!linkCheck.ok) {
      setCreateError(linkCheck.error);
      return;
    }

    setCreating(true);
    setCreateError('');
    try {
      await onCreateTribe({
        name: tribeName.trim(),
        description: tribeDesc.trim(),
        destinationName: tribeDest.trim() || undefined,
        groupLink: linkCheck.value,
      });
      setTribeName('');
      setTribeDest('');
      setTribeDesc('');
      setTribeGroupLink('');
      setShowCreateModal(false);
    } catch (err: unknown) {
      setCreateError(
        err instanceof Error ? err.message : 'Could not create tribe. Please try again.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleAcceptInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inviteCodeDraft.trim();
    if (!cleaned || acceptingInvite) return;
    setAcceptingInvite(true);
    setActionError(null);
    setInviteStatusMsg(null);
    try {
      const res = await acceptPodInvitation(cleaned);
      setInviteCodeDraft('');
      setShowInviteJoinBox(false);
      setExpandedTribeId(res.podId);
      setActiveTabByTribe((prev) => ({ ...prev, [res.podId]: 'members' }));
      setInviteStatusMsg(
        `Joined Trip Pod as ${res.role === 'editor' ? 'Editor' : 'Viewer'}.`
      );
      window.setTimeout(() => setInviteStatusMsg(null), 5000);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Could not redeem Trip Pod invitation.'
      );
    } finally {
      setAcceptingInvite(false);
    }
  };

  const handleToggleMembership = async (
    tribe: FirestoreTribe,
    isMember: boolean
  ) => {
    if (busyTribeId) return;
    setBusyTribeId(tribe.id);
    setActionError(null);
    try {
      if (isMember) {
        await onLeaveTribe(tribe.id);
        if (expandedTribeId === tribe.id) {
          setExpandedTribeId(null);
        }
      } else {
        await onJoinTribe(tribe.id);
        setExpandedTribeId(tribe.id);
      }
    } catch {
      setActionError(
        isMember
          ? `Could not leave ${tribe.name}. Please check your connection and try again.`
          : `Could not join ${tribe.name}. It may be full or temporarily unavailable.`
      );
    } finally {
      setBusyTribeId(null);
    }
  };

  const handleSaveGroupLink = async (tribeId: string) => {
    if (savingGroupLink) return;
    const linkCheck = normalizeSafeGroupLink(groupLinkDraft);
    if (!linkCheck.ok) {
      setActionError(linkCheck.error);
      return;
    }
    setSavingGroupLink(true);
    setActionError(null);
    try {
      await updateTribeMetaDoc(tribeId, {
        groupLink: linkCheck.value || null,
      });
      setEditingLinkTribeId(null);
      setGroupLinkDraft('');
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Could not update group chat link.'
      );
    } finally {
      setSavingGroupLink(false);
    }
  };

  const handleNavigateFromNotification = (
    targetTab: TribesWorkspaceTab,
    relatedId?: string
  ) => {
    setWorkspaceTab(targetTab);
    if (targetTab === 'tribes' && relatedId) {
      setExpandedTribeId(relatedId);
      const matched = tribes.find((t) => t.id === relatedId);
      setActiveTabByTribe((prev) => ({
        ...prev,
        [relatedId]: matched?.isTripPod ? 'suggestions' : 'feed',
      }));
    }
  };

  return (
    <div className="min-h-screen bg-[#fef8f4] pb-[108px]">
      <main className="max-w-[430px] md:max-w-5xl mx-auto px-5 md:px-6 pt-6 md:pt-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-[28px] md:text-[32px] font-bold text-[#1d1b19] tracking-tight">
              Travel Tribes &amp; Community
            </h1>
            <p className="text-[14px] text-[#584236] mt-1">
              Collaborate in private Trip Pods, join open Tribes, match solo buddies, or meet locally
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label={`Open notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
              onClick={() => setNotificationsOpen(true)}
              className="relative w-11 h-11 rounded-full bg-white hover:bg-[#ffdbca]/60 text-[#773300] border border-[#e0c0b1]/60 inline-flex items-center justify-center spring-tap cursor-pointer shrink-0"
            >
              <Bell size={18} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#ff7a1a] text-white text-[10px] font-bold inline-flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
            {workspaceTab === 'tribes' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    setShowInviteJoinBox((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1.5 h-11 px-3.5 rounded-full bg-white hover:bg-[#ffdbca]/60 text-[#773300] border border-[#e0c0b1]/60 text-xs font-semibold spring-tap shrink-0 cursor-pointer"
                >
                  <KeyRound size={14} />
                  <span>Join via Invite</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateError('');
                    setShowCreateModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 h-11 px-4 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-sm font-semibold spring-tap shrink-0 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-lg">add</span>
                  <span>Create Tribe</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Workspace Switcher */}
        <div
          role="tablist"
          aria-label="Community workspaces"
          className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#f3ede9] max-w-xl"
        >
          {(
            [
              { id: 'tribes', label: 'Tribes & Pods', Icon: Users },
              { id: 'buddies', label: 'Buddy Match', Icon: HeartHandshake },
              { id: 'meetups', label: 'Meetups', Icon: Compass },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = workspaceTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setWorkspaceTab(id)}
                className={`h-10 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  active
                    ? 'bg-white text-[#9c4500] shadow-xs'
                    : 'text-[#584236] hover:text-[#1d1b19]'
                }`}
              >
                <Icon size={14} className="shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {workspaceTab === 'buddies' ? (
          <Suspense
            fallback={
              <div className="rounded-3xl bg-white p-8 border border-[#e0c0b1]/25 ambient-shadow flex flex-col items-center gap-3 text-center">
                <span className="material-symbols-outlined text-3xl text-[#ff7a1a] animate-spin">
                  progress_activity
                </span>
                <p className="text-sm font-semibold text-[#584236]">
                  Loading Solo Buddy Matching...
                </p>
              </div>
            }
          >
            <BuddyMatchPanel
              currentUser={currentUser}
              userArchetype={userArchetype}
              userBlendedScores={userBlendedScores}
            />
          </Suspense>
        ) : workspaceTab === 'meetups' ? (
          <Suspense
            fallback={
              <div className="rounded-3xl bg-white p-8 border border-[#e0c0b1]/25 ambient-shadow flex flex-col items-center gap-3 text-center">
                <span className="material-symbols-outlined text-3xl text-[#ff7a1a] animate-spin">
                  progress_activity
                </span>
                <p className="text-sm font-semibold text-[#584236]">
                  Loading Local Meetups...
                </p>
              </div>
            }
          >
            <MeetupsPanel currentUser={currentUser} />
          </Suspense>
        ) : (
          <>
            {showInviteJoinBox && (
              <form
                onSubmit={handleAcceptInviteSubmit}
                className="rounded-2xl bg-white p-4 border border-[#e0c0b1]/45 ambient-shadow flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
              >
                <input
                  type="text"
                  value={inviteCodeDraft}
                  onChange={(e) => setInviteCodeDraft(e.target.value)}
                  placeholder="Paste Trip Pod invite code or link..."
                  className="flex-1 h-10 px-3.5 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    disabled={!inviteCodeDraft.trim() || acceptingInvite}
                    className="spring-tap h-10 px-4 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    {acceptingInvite ? 'Joining...' : 'Accept Invite'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInviteJoinBox(false)}
                    className="h-10 px-3 rounded-full bg-[#f9f2ef] text-[#584236] text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {inviteStatusMsg && (
              <div
                role="status"
                className="rounded-2xl bg-[#e7f6ea] text-[#14532d] px-4 py-3 text-sm font-medium"
              >
                {inviteStatusMsg}
              </div>
            )}

            {(error || actionError) && (
              <div
                role="alert"
                className="rounded-2xl bg-[#ffdad6] text-[#93000a] px-4 py-3 text-sm font-medium flex items-center justify-between gap-3"
              >
                <span>{actionError || error}</span>
                {actionError && (
                  <button
                    type="button"
                    onClick={() => setActionError(null)}
                    aria-label="Dismiss error"
                    className="text-xs font-bold underline cursor-pointer shrink-0"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            )}

            {loading && tribes.length === 0 ? (
              <div className="rounded-3xl bg-white p-8 border border-[#e0c0b1]/25 ambient-shadow flex flex-col items-center text-center gap-3">
                <span className="material-symbols-outlined text-3xl text-[#ff7a1a] animate-spin">
                  progress_activity
                </span>
                <p className="text-sm font-semibold text-[#584236]">
                  Loading travel tribes...
                </p>
              </div>
            ) : tribes.length === 0 ? (
              <div className="rounded-3xl bg-white p-8 md:p-10 border border-[#e0c0b1]/25 ambient-shadow flex flex-col items-center text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-[#ffdbca] flex items-center justify-center text-[#9c4500]">
                  <span className="material-symbols-outlined text-3xl">groups</span>
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-[#1d1b19]">
                    No travel tribes yet
                  </h2>
                  <p className="text-sm text-[#584236] mt-1 max-w-md">
                    Start a tribe for your upcoming route so fellow explorers can
                    join and share live updates.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCreateError('');
                    setShowCreateModal(true);
                  }}
                  className="spring-tap px-6 h-11 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-lg">add</span>
                  <span>Create the First Tribe</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                {tribes.map((tribe) => {
                  const isOwner = tribe.ownerId === currentUser.uid;
                  const isMember = tribe.memberIds.includes(currentUser.uid);
                  const myRole = resolveMemberRole(tribe, currentUser.uid);
                  const canCollab = canParticipateInCollaboration(
                    tribe,
                    currentUser.uid
                  );
                  const isExpanded = isMember && expandedTribeId === tribe.id;
                  const isBusy = busyTribeId === tribe.id;
                  const linkedItinAccessible = Boolean(
                    tribe.itineraryId &&
                      accessibleItineraryIds.includes(tribe.itineraryId)
                  );

                  const descriptionSegments = parseDescriptionWithLinks(
                    tribe.description,
                    isMember
                  );
                  const safeGroupLink = isMember
                    ? normalizeSafeGroupLink(tribe.groupLink)
                    : { ok: true as const, value: undefined };

                  const fetchedPublicMembers =
                    publicMembersByTribe[tribe.id] || [];
                  const combinedMemberProfiles = (() => {
                    if (tribe.isTripPod) return tribe.memberProfiles;
                    const map: Record<
                      string,
                      { displayName: string; photoURL?: string }
                    > = { ...(tribe.memberProfiles || {}) };
                    fetchedPublicMembers.forEach((m) => {
                      map[m.uid] = {
                        displayName: m.displayName,
                        photoURL: m.photoURL,
                      };
                    });
                    return map;
                  })();

                  return (
                    <section
                      key={tribe.id}
                      className="rounded-3xl bg-white p-5 md:p-6 ambient-shadow border border-[#e0c0b1]/25 space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            {tribe.isTripPod && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1d1b19] text-white text-[10px] font-semibold">
                                <Lock size={10} />
                                <span>Private Trip Pod</span>
                              </span>
                            )}
                            {tribe.destinationName && (
                              <span className="text-xs font-semibold text-[#9c4500]">
                                {tribe.destinationName}
                              </span>
                            )}
                            {tribe.datesLabel && (
                              <span className="text-xs text-[#584236]">
                                {tribe.datesLabel}
                              </span>
                            )}
                            <span className="text-xs text-[#584236] tabular-nums">
                              {tribe.memberIds.length}{' '}
                              {tribe.memberIds.length === 1 ? 'member' : 'members'}
                            </span>
                            {myRole && (
                              <span className="px-2 py-0.5 rounded-full bg-[#ffdbca] text-[#773300] text-[10px] font-semibold capitalize">
                                {myRole}
                              </span>
                            )}
                          </div>
                          <h2 className="font-display text-xl font-bold text-[#1d1b19] mt-1 truncate">
                            {tribe.name}
                          </h2>
                        </div>

                        {!isOwner && (tribe.isPublic || isMember) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              void handleToggleMembership(tribe, isMember);
                            }}
                            className={`px-3.5 py-2 rounded-full text-xs font-semibold spring-tap shrink-0 cursor-pointer disabled:opacity-50 ${
                              isMember
                                ? 'bg-[#f9f2ef] hover:bg-[#ffdad6] text-[#93000a]'
                                : 'bg-[#ff7a1a] hover:bg-[#9c4500] text-white'
                            }`}
                          >
                            {isBusy
                              ? '...'
                              : isMember
                                ? 'Leave'
                                : 'Join Tribe'}
                          </button>
                        )}
                      </div>

                      <p className="text-sm text-[#584236] leading-relaxed break-words">
                        {descriptionSegments.map((seg, idx) => {
                          if (seg.type === 'link') {
                            return (
                              <a
                                key={idx}
                                href={seg.value}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#9c4500] font-semibold underline hover:text-[#ff7a1a] inline-flex items-center gap-0.5"
                              >
                                <span>{seg.value}</span>
                                <ExternalLink size={11} />
                              </a>
                            );
                          }
                          if (seg.type === 'masked_link') {
                            return (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md bg-[#f9f2ef] text-[#773300] text-[11px] font-semibold"
                              >
                                <Lock size={10} />
                                <span>{seg.value}</span>
                              </span>
                            );
                          }
                          return (
                            <React.Fragment key={idx}>{seg.value}</React.Fragment>
                          );
                        })}
                      </p>

                      {tribe.isTripPod && tribe.itineraryId && (() => {
                        const linkedItinerary =
                          sharedItinerariesById[tribe.itineraryId];
                        return (
                          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#f9f2ef] rounded-2xl px-3.5 py-2.5 border border-[#e0c0b1]/35">
                            <span className="inline-flex items-center gap-1.5 text-xs text-[#584236]">
                              <MapPin size={13} className="text-[#9c4500] shrink-0" />
                              <span>
                                {linkedItinerary
                                  ? `Shared itinerary synced · ${linkedItinerary.daysCount} ${linkedItinerary.daysCount === 1 ? 'day' : 'days'}`
                                  : linkedItinAccessible
                                    ? 'Linked itinerary ready'
                                    : 'Syncing shared itinerary...'}
                              </span>
                            </span>
                            {(linkedItinAccessible || linkedItinerary) &&
                              onOpenLinkedItinerary && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenLinkedItinerary(tribe.itineraryId!)
                                  }
                                  className="text-xs font-bold text-[#9c4500] hover:underline cursor-pointer shrink-0"
                                >
                                  Open Itinerary
                                </button>
                              )}
                          </div>
                        );
                      })()}

                      {isMember ? (
                        <div className="space-y-3">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTribeId(isExpanded ? null : tribe.id)
                            }
                            className="w-full py-2.5 px-4 rounded-2xl bg-[#f9f2ef] hover:bg-[#f3ede9] text-xs font-semibold text-[#1d1b19] flex items-center justify-between cursor-pointer transition-colors"
                          >
                            <span className="flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-base text-[#9c4500]">
                                groups
                              </span>
                              <span>
                                {isExpanded
                                  ? tribe.isTripPod
                                    ? 'Hide Trip Pod Hub'
                                    : 'Hide Tribe Hub'
                                  : tribe.isTripPod
                                    ? 'Open Trip Pod Hub · Route, Suggestions, Activity & Members'
                                    : 'Open Tribe Hub · Feed, Polls, Splits & Members'}
                              </span>
                            </span>
                            <span className="material-symbols-outlined text-base text-[#584236]">
                              {isExpanded ? 'expand_less' : 'expand_more'}
                            </span>
                          </button>

                          {isExpanded && (() => {
                            const defaultTab: TribeHubTab = tribe.isTripPod
                              ? 'itinerary'
                              : 'feed';
                            const activeTab =
                              activeTabByTribe[tribe.id] || defaultTab;
                            const linkedItinerary = tribe.itineraryId
                              ? sharedItinerariesById[tribe.itineraryId]
                              : undefined;
                            const tabItems = tribe.isTripPod
                              ? ([
                                  { id: 'itinerary', label: 'Route' },
                                  { id: 'suggestions', label: 'Ideas' },
                                  { id: 'activity', label: 'Activity' },
                                  { id: 'feed', label: 'Feed' },
                                  { id: 'polls', label: 'Polls' },
                                  { id: 'expenses', label: 'Splits' },
                                  { id: 'members', label: 'Members' },
                                ] as const)
                              : ([
                                  { id: 'feed', label: 'Feed' },
                                  { id: 'polls', label: 'Polls' },
                                  { id: 'expenses', label: 'Expenses' },
                                  { id: 'members', label: 'Members' },
                                ] as const);
                            const isEditingLink = editingLinkTribeId === tribe.id;

                            return (
                              <div className="space-y-3">
                                {!tribe.isTripPod && (
                                  <PublicTribeJoinedMembersObserver
                                    tribeId={tribe.id}
                                    onMembersLoaded={handlePublicMembersLoaded}
                                    onLoadingChange={handlePublicMembersLoading}
                                  />
                                )}

                                {safeGroupLink.ok && safeGroupLink.value && (
                                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-[#fff5ed] border border-[#ff7a1a]/35">
                                    <a
                                      href={safeGroupLink.value}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9c4500] hover:underline truncate"
                                    >
                                      <Link2 size={14} className="shrink-0" />
                                      <span className="truncate">
                                        Open Group Chat Link
                                      </span>
                                      <ExternalLink size={12} className="shrink-0" />
                                    </a>
                                    {isOwner && !isEditingLink && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingLinkTribeId(tribe.id);
                                          setGroupLinkDraft(tribe.groupLink || '');
                                        }}
                                        className="text-[11px] font-semibold text-[#584236] hover:text-[#1d1b19] cursor-pointer shrink-0"
                                      >
                                        Edit link
                                      </button>
                                    )}
                                  </div>
                                )}

                                {isOwner && (!safeGroupLink.ok || !safeGroupLink.value) && !isEditingLink && (
                                  <div className="flex justify-end">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingLinkTribeId(tribe.id);
                                        setGroupLinkDraft(tribe.groupLink || '');
                                      }}
                                      className="text-[11px] font-semibold text-[#9c4500] hover:underline inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Link2 size={12} />
                                      <span>Add Group Chat Link</span>
                                    </button>
                                  </div>
                                )}

                                {isOwner && isEditingLink && (
                                  <div className="bg-[#f9f2ef] rounded-2xl p-3 border border-[#e0c0b1]/45 flex flex-col sm:flex-row gap-2">
                                    <input
                                      type="url"
                                      value={groupLinkDraft}
                                      onChange={(e) =>
                                        setGroupLinkDraft(e.target.value)
                                      }
                                      placeholder="https://chat.whatsapp.com/... (leave blank to clear)"
                                      maxLength={300}
                                      className="flex-1 h-9 px-3 rounded-xl bg-white text-xs text-[#1d1b19] border border-[#e0c0b1]/50 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
                                    />
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        disabled={savingGroupLink}
                                        onClick={() =>
                                          void handleSaveGroupLink(tribe.id)
                                        }
                                        className="h-9 px-3 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-xs font-semibold cursor-pointer"
                                      >
                                        {savingGroupLink ? 'Saving...' : 'Save'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingLinkTribeId(null);
                                          setGroupLinkDraft('');
                                        }}
                                        className="h-9 px-3 rounded-full bg-white text-[#584236] text-xs font-semibold cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                )}

                                <div
                                  role="tablist"
                                  aria-label={`${tribe.name} collaboration sections`}
                                  className="flex flex-wrap gap-1 p-1 rounded-xl bg-[#f3ede9]"
                                >
                                  {tabItems.map((tab) => {
                                    const active = activeTab === tab.id;
                                    return (
                                      <button
                                        key={tab.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() =>
                                          setActiveTabByTribe((prev) => ({
                                            ...prev,
                                            [tribe.id]: tab.id,
                                          }))
                                        }
                                        className={`h-8 px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex-1 min-w-[64px] ${
                                          active
                                            ? 'bg-white text-[#9c4500] shadow-xs'
                                            : 'text-[#584236] hover:text-[#1d1b19]'
                                        }`}
                                      >
                                        {tab.label}
                                      </button>
                                    );
                                  })}
                                </div>

                                {activeTab === 'itinerary' && tribe.isTripPod && (
                                  <TripPodSharedItineraryPanel
                                    pod={tribe}
                                    itinerary={linkedItinerary}
                                    currentUser={currentUser}
                                    onOpenLinkedItinerary={onOpenLinkedItinerary}
                                    onProposeAction={(draft) => {
                                      setSuggestionDraftByPod((prev) => ({
                                        ...prev,
                                        [tribe.id]: {
                                          ...draft,
                                          nonce: Date.now(),
                                        },
                                      }));
                                      setActiveTabByTribe((prev) => ({
                                        ...prev,
                                        [tribe.id]: 'suggestions',
                                      }));
                                    }}
                                  />
                                )}
                                {activeTab === 'suggestions' && tribe.isTripPod && (
                                  <TripPodSuggestionsPanel
                                    pod={tribe}
                                    itinerary={linkedItinerary}
                                    currentUser={currentUser}
                                    initialDraft={
                                      suggestionDraftByPod[tribe.id] || null
                                    }
                                  />
                                )}
                                {activeTab === 'activity' && tribe.isTripPod && (
                                  <TripPodActivityPanel podId={tribe.id} />
                                )}
                                {activeTab === 'feed' && (
                                  <TribePostsPanel
                                    tribeId={tribe.id}
                                    currentUser={currentUser}
                                  />
                                )}
                                {activeTab === 'polls' && (
                                  <TribePollsPanel
                                    tribeId={tribe.id}
                                    tribeOwnerId={tribe.ownerId}
                                    currentUser={currentUser}
                                    canCreatePoll={canCollab}
                                    onPollsChange={(next) =>
                                      handlePollsChange(tribe.id, next)
                                    }
                                  />
                                )}
                                {activeTab === 'expenses' && (
                                  <TribeExpensesPanel
                                    tribeId={tribe.id}
                                    tribeName={tribe.name}
                                    tribeOwnerId={tribe.ownerId}
                                    memberIds={tribe.memberIds}
                                    memberProfiles={combinedMemberProfiles}
                                    canAddExpense={canCollab}
                                    currentUser={currentUser}
                                    pollsForSummary={pollsByTribe[tribe.id] || []}
                                  />
                                )}
                                {activeTab === 'members' &&
                                  (tribe.isTripPod ? (
                                    <TripPodMembersPanel
                                      pod={tribe}
                                      currentUser={currentUser}
                                      onChangeMemberRole={async (
                                        podId,
                                        targetUid,
                                        role
                                      ) => {
                                        if (onChangeMemberRole) {
                                          await onChangeMemberRole(
                                            podId,
                                            targetUid,
                                            role
                                          );
                                        }
                                      }}
                                      onRemoveMember={async (
                                        podId,
                                        targetUid
                                      ) => {
                                        if (onRemoveMember) {
                                          await onRemoveMember(podId, targetUid);
                                        }
                                      }}
                                      onDeletePod={async (podId) => {
                                        if (onDeletePod) {
                                          await onDeletePod(podId);
                                          setExpandedTribeId(null);
                                        }
                                      }}
                                    />
                                  ) : (
                                    <PublicTribeMembersSubpanel
                                      tribe={tribe}
                                      currentUid={currentUser.uid}
                                      members={fetchedPublicMembers}
                                      loading={Boolean(
                                        publicMembersLoading[tribe.id]
                                      )}
                                    />
                                  ))}
                              </div>
                            );
                          })()}
                        </div>
                      ) : (
                        <div className="bg-[#f9f2ef] rounded-2xl px-4 py-3 text-xs text-[#584236] flex items-center gap-2">
                          <span className="material-symbols-outlined text-base text-[#9c4500]">
                            lock
                          </span>
                          <span>
                            {tribe.isTripPod
                              ? 'Private Trip Pod — join requires an invitation from the owner.'
                              : 'Join this tribe to unlock the member roster, group chat link, and feed.'}
                          </span>
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Create Travel Tribe"
        >
          <form
            onSubmit={handleCreateSubmit}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-[#e0c0b1]/35"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#1d1b19]">
                Create a Travel Tribe
              </h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setShowCreateModal(false)}
                className="w-9 h-9 rounded-full bg-[#f9f2ef] flex items-center justify-center text-[#584236] cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                value={tribeName}
                onChange={(e) => setTribeName(e.target.value)}
                placeholder="Tribe name (e.g. Spiti Monsoon Riders)"
                maxLength={100}
                required
                className="w-full h-11 px-4 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
              <input
                type="text"
                value={tribeDest}
                onChange={(e) => setTribeDest(e.target.value)}
                placeholder="Destination (optional, e.g. Hampi)"
                maxLength={100}
                className="w-full h-11 px-4 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
              <textarea
                value={tribeDesc}
                onChange={(e) => setTribeDesc(e.target.value)}
                placeholder="What is this tribe about? Any links shared here stay masked until travelers join."
                maxLength={500}
                rows={3}
                required
                className="w-full p-3.5 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
              <input
                type="url"
                value={tribeGroupLink}
                onChange={(e) => setTribeGroupLink(e.target.value)}
                placeholder="Group Chat Link (optional, https://... — hidden until joined)"
                maxLength={300}
                className="w-full h-11 px-4 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
            </div>

            {createError && (
              <p
                role="alert"
                className="text-xs font-medium text-[#ba1a1a] bg-[#ffdad6]/50 px-3 py-2 rounded-xl"
              >
                {createError}
              </p>
            )}

            <button
              type="submit"
              disabled={creating}
              className="w-full h-11 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-60 text-white font-semibold text-sm cursor-pointer"
            >
              {creating ? 'Creating...' : 'Launch Tribe'}
            </button>
          </form>
        </div>
      )}

      <NotificationsDrawer
        open={notificationsOpen}
        notifications={notifications}
        onClose={() => setNotificationsOpen(false)}
        onNavigateFromNotification={handleNavigateFromNotification}
      />
    </div>
  );
};
