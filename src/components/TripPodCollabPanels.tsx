import {
  Activity,
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  Plus,
  Sparkles,
  ThumbsUp,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { OSM_ATTRIBUTION_TEXT } from '../config/placeDefaults';
import { fetchDestinationPlacesShortlist } from '../services/aiPlannerService';
import {
  deletePodSuggestionDoc,
  subscribePodActivity,
  subscribePodSuggestions,
  votePodSuggestionDoc,
} from '../services/firestoreService';
import {
  createPodSuggestion,
  decidePodSuggestion,
} from '../services/tripPodService';
import type {
  FirestoreTribe,
  ItineraryStop,
  PodActivityActionType,
  PodActivityItem,
  PodSuggestion,
  PodSuggestionKind,
  SavedItinerary,
} from '../types/karvaan';
import { isStopAlreadyVisited } from '../utils/checkinVerification';
import { MAX_STOPS_PER_DAY } from '../utils/itineraryCrud';
import type { ShortlistPlace } from '../utils/placesShortlist';
import {
  canCreateSuggestionKind,
  canReviewOrApplySuggestion,
  countSuggestionVotes,
} from '../utils/podCollaborationUtils';
import { resolveMemberRole } from '../utils/tripPodUtils';
import { PlacePhotoThumb } from './maps/PlacePhotoThumb';
import { UserAvatar } from './UserAvatar';

interface PodUser {
  uid: string;
  displayName: string;
  photoURL?: string;
}

const STOP_COST_DISPLAY = (stop: ItineraryStop): string => {
  if (stop.cost <= 0) return stop.costEstimated ? '~Free' : 'Free';
  return `${stop.costEstimated ? '~' : ''}₹${stop.cost.toLocaleString('en-IN')}`;
};

const SUGGESTION_STATUS_STYLES: Record<
  PodSuggestion['status'],
  { label: string; badgeClass: string }
> = {
  pending: {
    label: 'Pending',
    badgeClass: 'bg-[#ffdbca] text-[#773300]',
  },
  approved: {
    label: 'Approved',
    badgeClass: 'bg-[#e7f6ea] text-[#14532d]',
  },
  rejected: {
    label: 'Declined',
    badgeClass: 'bg-[#ffdad6] text-[#93000a]',
  },
  applied: {
    label: 'Applied',
    badgeClass: 'bg-[#1d1b19] text-white',
  },
};

const ACTIVITY_ACTION_LABELS: Record<PodActivityActionType, string> = {
  member_joined: 'Joined Pod',
  suggestion_created: 'Suggestion',
  suggestion_approved: 'Approved',
  suggestion_rejected: 'Declined',
  suggestion_applied: 'Applied',
  stop_added: 'Stop Added',
  stop_removed: 'Stop Removed',
  stop_moved: 'Stop Moved',
  stops_reordered: 'Reordered',
  stop_time_updated: 'Rescheduled',
};

interface TripPodSharedItineraryPanelProps {
  pod: FirestoreTribe;
  itinerary: SavedItinerary | null | undefined;
  currentUser: PodUser;
  onOpenLinkedItinerary?: (itineraryId: string) => void;
  onProposeAction?: (draft: {
    kind: PodSuggestionKind;
    dayNumber: number;
    stopId?: string;
  }) => void;
}

export const TripPodSharedItineraryPanel: React.FC<
  TripPodSharedItineraryPanelProps
> = ({ pod, itinerary, currentUser, onOpenLinkedItinerary, onProposeAction }) => {
  const myRole = resolveMemberRole(pod, currentUser.uid);
  const canProposeEdits = canCreateSuggestionKind(myRole, 'update_time');
  const [selectedDayNum, setSelectedDayNum] = useState<number>(1);

  useEffect(() => {
    if (!itinerary?.days.length) return;
    if (!itinerary.days.some((d) => d.dayNumber === selectedDayNum)) {
      setSelectedDayNum(itinerary.days[0].dayNumber);
    }
  }, [itinerary, selectedDayNum]);

  if (!itinerary) {
    return (
      <div className="bg-[#f9f2ef] rounded-2xl p-4 border border-[#e0c0b1]/35 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#584236]">
          <Lock size={14} className="text-[#9c4500]" />
          <span>Syncing shared itinerary...</span>
        </div>
        <p className="text-xs text-[#584236]">
          Active Trip Pod members have read-only live access to the owner’s authoritative itinerary.
        </p>
      </div>
    );
  }

  const activeDay =
    itinerary.days.find((d) => d.dayNumber === selectedDayNum) ||
    itinerary.days[0];
  const totalStops = itinerary.days.reduce((sum, d) => sum + d.stops.length, 0);

  return (
    <div className="bg-[#f9f2ef] rounded-2xl p-4 space-y-3 border border-[#e0c0b1]/35">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-semibold text-[#773300] flex items-center gap-1">
              <MapPin size={14} />
              <span>Shared Itinerary</span>
            </span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white text-[#584236] border border-[#e0c0b1]/45">
              {itinerary.daysCount} {itinerary.daysCount === 1 ? 'day' : 'days'} · {totalStops} stops
            </span>
          </div>
          <p className="text-xs font-bold text-[#1d1b19] mt-1">
            {itinerary.title}
          </p>
          <p className="text-[11px] text-[#584236]">
            {myRole === 'owner'
              ? 'You own the authoritative itinerary. Approve and apply suggestions in the Suggestions tab or edit directly in Itineraries.'
              : myRole === 'editor'
                ? 'Synced live from the owner. You can suggest places or propose timing, move, reorder, and removal edits.'
                : 'Synced live from the owner (view-only). You can suggest curated places and vote.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onProposeAction && (
            <button
              type="button"
              onClick={() =>
                onProposeAction({
                  kind: 'add_stop',
                  dayNumber: activeDay?.dayNumber || 1,
                })
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-[11px] font-semibold cursor-pointer"
            >
              <Plus size={12} />
              <span>Suggest Place</span>
            </button>
          )}
          {onOpenLinkedItinerary && (
            <button
              type="button"
              onClick={() => onOpenLinkedItinerary(itinerary.id)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white hover:bg-[#ffdbca]/60 text-[#773300] border border-[#e0c0b1]/55 text-[11px] font-semibold cursor-pointer"
            >
              <span>Open Full View</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {itinerary.days.map((d) => {
          const active = activeDay?.dayNumber === d.dayNumber;
          return (
            <button
              key={d.dayNumber}
              type="button"
              onClick={() => setSelectedDayNum(d.dayNumber)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'bg-[#1d1b19] text-white'
                  : 'bg-white text-[#584236] hover:text-[#1d1b19] border border-[#e0c0b1]/35'
              }`}
            >
              Day {d.dayNumber} ({d.stops.length})
            </button>
          );
        })}
      </div>

      {activeDay && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-xs font-bold text-[#1d1b19]">
              {activeDay.title}
            </span>
            {canProposeEdits && activeDay.stops.length >= 2 && onProposeAction && (
              <button
                type="button"
                onClick={() =>
                  onProposeAction({
                    kind: 'reorder_stops',
                    dayNumber: activeDay.dayNumber,
                  })
                }
                className="text-[11px] font-semibold text-[#9c4500] hover:underline cursor-pointer"
              >
                Propose Reorder
              </button>
            )}
          </div>

          {activeDay.stops.length === 0 ? (
            <div className="bg-white rounded-xl p-3 border border-[#e0c0b1]/30 text-xs text-[#584236]">
              Open free time on Day {activeDay.dayNumber} — suggest a curated place for the group.
            </div>
          ) : (
            <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {activeDay.stops.map((stop) => {
                const visited = isStopAlreadyVisited(stop);
                const thumbAttribution = stop.imageCredit
                  ? {
                      displayName: stop.imageLicense
                        ? `${stop.imageCredit} · ${stop.imageLicense}`
                        : stop.imageCredit,
                      uri: stop.imagePage,
                    }
                  : stop.photoAttribution;
                return (
                  <li
                    key={stop.id}
                    className="bg-white rounded-xl p-3 border border-[#e0c0b1]/30 flex items-start justify-between gap-2.5"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {stop.image && (
                        <PlacePhotoThumb
                          placeId={stop.placeId || stop.id}
                          localSrc={stop.image}
                          alt={stop.title}
                          attribution={thumbAttribution}
                          className="w-12 h-12 rounded-lg object-cover shrink-0"
                        />
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-bold text-[#9c4500] tabular-nums">
                            {stop.time}
                          </span>
                          <span className="text-[11px] text-[#8c7264]">
                            · {stop.durationEstimated ? '~' : ''}
                            {stop.duration} · {STOP_COST_DISPLAY(stop)}
                          </span>
                          {visited && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#e7f6ea] text-[#14532d] text-[10px] font-bold">
                              <CheckCircle2 size={10} />
                              <span>Visited</span>
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-[#1d1b19] truncate">
                          {stop.title}
                        </p>
                      </div>
                    </div>

                    {canProposeEdits && onProposeAction && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onProposeAction({
                              kind: 'update_time',
                              dayNumber: activeDay.dayNumber,
                              stopId: stop.id,
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-[#f9f2ef] hover:bg-[#ffdbca]/60 text-[10px] font-semibold text-[#773300] cursor-pointer"
                        >
                          Time
                        </button>
                        {!visited && (
                          <button
                            type="button"
                            onClick={() =>
                              onProposeAction({
                                kind: 'remove_stop',
                                dayNumber: activeDay.dayNumber,
                                stopId: stop.id,
                              })
                            }
                            className="px-2 py-1 rounded-lg bg-[#f9f2ef] hover:bg-[#ffdad6] text-[10px] font-semibold text-[#93000a] cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <p className="text-[10px] text-[#8c7264] pt-1 border-t border-[#e0c0b1]/25">
        Map &amp; curated place data: {OSM_ATTRIBUTION_TEXT}
      </p>
    </div>
  );
};

interface TripPodSuggestionsPanelProps {
  pod: FirestoreTribe;
  itinerary: SavedItinerary | null | undefined;
  currentUser: PodUser;
  initialDraft?: {
    kind: PodSuggestionKind;
    dayNumber: number;
    stopId?: string;
    nonce: number;
  } | null;
}

export const TripPodSuggestionsPanel: React.FC<
  TripPodSuggestionsPanelProps
> = ({ pod, itinerary, currentUser, initialDraft }) => {
  const myRole = resolveMemberRole(pod, currentUser.uid);
  const isOwner = canReviewOrApplySuggestion(myRole);
  const canEditProposals = canCreateSuggestionKind(myRole, 'update_time');

  const [suggestions, setSuggestions] = useState<PodSuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [kind, setKind] = useState<PodSuggestionKind>('add_stop');
  const [targetDayNumber, setTargetDayNumber] = useState<number>(1);
  const [toDayNumber, setToDayNumber] = useState<number>(2);
  const [targetStopId, setTargetStopId] = useState<string>('');
  const [proposedTime, setProposedTime] = useState<string>('04:00 PM');
  const [explanation, setExplanation] = useState<string>('');
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>('');
  const [placeSearch, setPlaceSearch] = useState<string>('');
  const [orderedStopIds, setOrderedStopIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [shortlist, setShortlist] = useState<ShortlistPlace[]>([]);
  const [shortlistLoading, setShortlistLoading] = useState(false);
  const [busySuggestionId, setBusySuggestionId] = useState<string | null>(null);
  const [decisionNoteBySugId, setDecisionNoteBySugId] = useState<Record<string, string>>({});

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsub = subscribePodSuggestions(
      pod.id,
      (list) => {
        setSuggestions(list);
        setLoading(false);
      },
      () => {
        setError('Could not load Pod suggestions.');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [pod.id]);

  const destId = itinerary?.destinationId || pod.destinationId || '';
  useEffect(() => {
    if (!destId) return;
    let active = true;
    setShortlistLoading(true);
    void fetchDestinationPlacesShortlist(destId)
      .then((places) => {
        if (!active) return;
        setShortlist(places);
      })
      .catch(() => {
        if (!active) return;
        setShortlist([]);
      })
      .finally(() => {
        if (active) setShortlistLoading(false);
      });
    return () => {
      active = false;
    };
  }, [destId]);

  useEffect(() => {
    if (!initialDraft) return;
    setKind(
      canCreateSuggestionKind(myRole, initialDraft.kind)
        ? initialDraft.kind
        : 'add_stop'
    );
    setTargetDayNumber(initialDraft.dayNumber || 1);
    if (initialDraft.stopId) {
      setTargetStopId(initialDraft.stopId);
    }
    setShowForm(true);
  }, [initialDraft, myRole]);

  const activeDayObj = useMemo(
    () =>
      itinerary?.days.find((d) => d.dayNumber === targetDayNumber) ||
      itinerary?.days[0],
    [itinerary, targetDayNumber]
  );

  useEffect(() => {
    if (!activeDayObj) return;
    const ids = activeDayObj.stops.map((s) => s.id);
    setOrderedStopIds(ids);
    if (!ids.includes(targetStopId)) {
      setTargetStopId(ids[0] || '');
    }
    if (itinerary && itinerary.days.length > 1 && toDayNumber === activeDayObj.dayNumber) {
      const alt = itinerary.days.find((d) => d.dayNumber !== activeDayObj.dayNumber);
      if (alt) setToDayNumber(alt.dayNumber);
    }
  }, [activeDayObj, itinerary, targetStopId, toDayNumber]);

  const usedPlaceIds = useMemo(() => {
    const ids = new Set<string>();
    itinerary?.days.forEach((d) => {
      d.stops.forEach((s) => {
        if (s.placeId) ids.add(s.placeId);
      });
    });
    return ids;
  }, [itinerary]);

  const filteredPlaces = useMemo(() => {
    const q = placeSearch.trim().toLowerCase();
    return shortlist
      .filter((p) => !usedPlaceIds.has(p.id))
      .filter((p) =>
        !q
          ? true
          : p.name.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [shortlist, usedPlaceIds, placeSearch]);

  const handleSubmitSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itinerary || submitting) return;
    setError(null);
    setStatusMessage(null);

    if (!explanation.trim()) {
      setError('Please add a brief explanation for your suggestion.');
      return;
    }
    if (kind === 'add_stop' && !selectedPlaceId) {
      setError('Select a curated place to suggest.');
      return;
    }

    setSubmitting(true);
    try {
      await createPodSuggestion(pod.id, {
        kind,
        targetDayNumber: activeDayObj?.dayNumber || targetDayNumber,
        ...(kind === 'move_stop' ? { toDayNumber } : {}),
        ...(kind === 'remove_stop' || kind === 'update_time' || kind === 'move_stop'
          ? { targetStopId }
          : {}),
        ...(kind === 'reorder_stops' ? { orderedStopIds } : {}),
        ...(kind === 'add_stop' ? { placeId: selectedPlaceId } : {}),
        ...(kind === 'add_stop' || kind === 'update_time'
          ? { proposedTime: proposedTime.trim() }
          : {}),
        explanation: explanation.trim(),
      });
      setExplanation('');
      setSelectedPlaceId('');
      setShowForm(false);
      setStatusMessage('Suggestion shared with the Trip Pod.');
      window.setTimeout(() => setStatusMessage(null), 4000);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Could not submit suggestion.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (sug: PodSuggestion) => {
    if (busySuggestionId) return;
    const voted = Boolean(sug.votesByUser?.[currentUser.uid]);
    setBusySuggestionId(sug.id);
    setError(null);
    try {
      await votePodSuggestionDoc(pod.id, sug.id, currentUser.uid, !voted);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Could not update vote.'
      );
    } finally {
      setBusySuggestionId(null);
    }
  };

  const handleOwnerDecision = async (
    sug: PodSuggestion,
    action: 'approve' | 'reject' | 'apply'
  ) => {
    if (busySuggestionId) return;
    setBusySuggestionId(sug.id);
    setError(null);
    setStatusMessage(null);
    try {
      const note = decisionNoteBySugId[sug.id]?.trim();
      await decidePodSuggestion(pod.id, sug.id, action, {
        ...(note ? { decisionNote: note } : {}),
        expectedItineraryUpdatedAtMillis: itinerary?.updatedAtMillis,
      });
      setDecisionNoteBySugId((prev) => {
        if (!(sug.id in prev)) return prev;
        const copy = { ...prev };
        delete copy[sug.id];
        return copy;
      });
      const verb =
        action === 'approve'
          ? 'Approved suggestion.'
          : action === 'reject'
            ? 'Declined suggestion.'
            : 'Applied update to the live itinerary.';
      setStatusMessage(verb);
      window.setTimeout(() => setStatusMessage(null), 4000);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : `Could not ${action} suggestion.`
      );
    } finally {
      setBusySuggestionId(null);
    }
  };

  const handleDeletePending = async (sugId: string) => {
    if (busySuggestionId) return;
    setBusySuggestionId(sugId);
    setError(null);
    try {
      await deletePodSuggestionDoc(pod.id, sugId);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Could not withdraw suggestion.'
      );
    } finally {
      setBusySuggestionId(null);
    }
  };

  const moveReorderItem = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= orderedStopIds.length) return;
    const copy = [...orderedStopIds];
    const [picked] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, picked);
    setOrderedStopIds(copy);
  };

  const availableKinds: { id: PodSuggestionKind; label: string }[] = canEditProposals
    ? [
        { id: 'add_stop', label: 'Add Place' },
        { id: 'update_time', label: 'Change Time' },
        { id: 'move_stop', label: 'Move Day' },
        { id: 'reorder_stops', label: 'Reorder' },
        { id: 'remove_stop', label: 'Remove' },
      ]
    : [{ id: 'add_stop', label: 'Suggest Curated Place' }];

  return (
    <div className="bg-[#f9f2ef] rounded-2xl p-4 space-y-3 border border-[#e0c0b1]/35">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#773300] flex items-center gap-1.5">
          <Sparkles size={14} />
          <span>Suggestions &amp; Proposals ({suggestions.length})</span>
        </span>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-[11px] font-semibold cursor-pointer"
        >
          {showForm ? <X size={12} /> : <Plus size={12} />}
          <span>{showForm ? 'Close Form' : 'New Suggestion'}</span>
        </button>
      </div>

      {statusMessage && (
        <p
          role="status"
          className="text-xs font-medium text-[#14532d] bg-[#e7f6ea] px-3 py-2 rounded-xl"
        >
          {statusMessage}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-[#93000a] bg-[#ffdad6] px-3 py-2 rounded-xl"
        >
          {error}
        </p>
      )}

      {showForm && itinerary && (
        <form
          onSubmit={handleSubmitSuggestion}
          className="bg-white rounded-2xl p-3.5 border border-[#e0c0b1]/45 space-y-3"
        >
          <div className="flex flex-wrap gap-1.5">
            {availableKinds.map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => setKind(k.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                  kind === k.id
                    ? 'bg-[#1d1b19] text-white'
                    : 'bg-[#f9f2ef] text-[#584236]'
                }`}
              >
                {k.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="text-[11px] font-semibold text-[#584236] space-y-1">
              <span className="flex items-center gap-1">
                <Calendar size={12} />
                <span>{kind === 'move_stop' ? 'From Day' : 'Target Day'}</span>
              </span>
              <select
                value={activeDayObj?.dayNumber || targetDayNumber}
                onChange={(e) => setTargetDayNumber(Number(e.target.value))}
                className="w-full h-9 px-2.5 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] border border-[#e0c0b1]/45"
              >
                {itinerary.days.map((d) => (
                  <option key={d.dayNumber} value={d.dayNumber}>
                    Day {d.dayNumber} ({d.stops.length}/{MAX_STOPS_PER_DAY} stops)
                  </option>
                ))}
              </select>
            </label>

            {kind === 'move_stop' && (
              <label className="text-[11px] font-semibold text-[#584236] space-y-1">
                <span>Move To Day</span>
                <select
                  value={toDayNumber}
                  onChange={(e) => setToDayNumber(Number(e.target.value))}
                  className="w-full h-9 px-2.5 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] border border-[#e0c0b1]/45"
                >
                  {itinerary.days
                    .filter((d) => d.dayNumber !== (activeDayObj?.dayNumber || targetDayNumber))
                    .map((d) => (
                      <option key={d.dayNumber} value={d.dayNumber}>
                        Day {d.dayNumber} ({d.stops.length}/{MAX_STOPS_PER_DAY} stops)
                      </option>
                    ))}
                </select>
              </label>
            )}

            {(kind === 'add_stop' || kind === 'update_time') && (
              <label className="text-[11px] font-semibold text-[#584236] space-y-1">
                <span className="flex items-center gap-1">
                  <Clock size={12} />
                  <span>Suggested Time</span>
                </span>
                <input
                  type="text"
                  value={proposedTime}
                  onChange={(e) => setProposedTime(e.target.value)}
                  maxLength={24}
                  placeholder="04:00 PM"
                  className="w-full h-9 px-2.5 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] border border-[#e0c0b1]/45"
                />
              </label>
            )}
          </div>

          {kind === 'add_stop' && (
            <div className="space-y-2">
              <input
                type="text"
                value={placeSearch}
                onChange={(e) => setPlaceSearch(e.target.value)}
                placeholder="Search curated places..."
                className="w-full h-9 px-3 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] border border-[#e0c0b1]/45"
              />
              {shortlistLoading ? (
                <p className="text-[11px] text-[#584236]">Loading curated places...</p>
              ) : filteredPlaces.length === 0 ? (
                <p className="text-[11px] text-[#584236]">
                  No unused curated places match your search.
                </p>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                  {filteredPlaces.map((p) => {
                    const selected = selectedPlaceId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPlaceId(p.id)}
                        className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 cursor-pointer ${
                          selected
                            ? 'bg-[#ffdbca]/55 border-[#ff7a1a] text-[#1d1b19]'
                            : 'bg-[#f9f2ef] border-[#e0c0b1]/35 text-[#1d1b19]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{p.name}</p>
                          <p className="text-[10px] text-[#584236]">
                            {p.category} · {p.durationEstimated ? '~' : ''}
                            {p.duration} · {p.cost === 0 ? '~Free' : `${p.costEstimated ? '~' : ''}₹${p.cost}`}
                          </p>
                        </div>
                        {selected && <Check size={14} className="text-[#9c4500] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {(kind === 'remove_stop' || kind === 'update_time' || kind === 'move_stop') && (
            <label className="block text-[11px] font-semibold text-[#584236] space-y-1">
              <span>Select Stop</span>
              <select
                value={targetStopId}
                onChange={(e) => setTargetStopId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] border border-[#e0c0b1]/45"
              >
                {(activeDayObj?.stops || []).map((st) => (
                  <option
                    key={st.id}
                    value={st.id}
                    disabled={kind === 'remove_stop' && isStopAlreadyVisited(st)}
                  >
                    {st.time} · {st.title}
                    {isStopAlreadyVisited(st) ? ' (Visited)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}

          {kind === 'reorder_stops' && activeDayObj && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-[#584236]">
                Arrange Day {activeDayObj.dayNumber} stop order
              </p>
              {orderedStopIds.length < 2 ? (
                <p className="text-[11px] text-[#8c7264]">
                  At least 2 stops are needed on a day to propose reordering.
                </p>
              ) : (
                orderedStopIds.map((stopId, idx) => {
                  const st = activeDayObj.stops.find((s) => s.id === stopId);
                  if (!st) return null;
                  return (
                    <div
                      key={stopId}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#f9f2ef] text-xs"
                    >
                      <span className="truncate font-medium text-[#1d1b19]">
                        {idx + 1}. {st.title}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveReorderItem(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Move stop up"
                          className="p-1 rounded bg-white disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveReorderItem(idx, 1)}
                          disabled={idx === orderedStopIds.length - 1}
                          aria-label="Move stop down"
                          className="p-1 rounded bg-white disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowDown size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          <textarea
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            maxLength={400}
            rows={2}
            required
            placeholder="Why does this improve the trip?"
            className="w-full p-2.5 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45"
          />

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-9 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            {submitting ? 'Submitting...' : 'Submit for Pod Review'}
          </button>
        </form>
      )}

      {loading ? (
        <p className="text-xs text-[#584236] py-2">Loading suggestions...</p>
      ) : suggestions.length === 0 ? (
        <p className="text-xs text-[#584236] bg-white rounded-xl p-3 border border-[#e0c0b1]/25">
          No suggestions yet. Pod members can suggest curated stops for everyone to vote on!
        </p>
      ) : (
        <ul className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
          {suggestions.map((sug) => {
            const style = SUGGESTION_STATUS_STYLES[sug.status];
            const voteCount = countSuggestionVotes(sug.votesByUser);
            const hasVoted = Boolean(sug.votesByUser?.[currentUser.uid]);
            const canWithdraw =
              sug.status === 'pending' &&
              (sug.authorId === currentUser.uid || isOwner);
            const isBusy = busySuggestionId === sug.id;
            const headline =
              sug.kind === 'add_stop'
                ? `Add "${sug.placeName || 'Place'}" · Day ${sug.targetDayNumber}${sug.proposedTime ? ` (${sug.proposedTime})` : ''}`
                : sug.kind === 'remove_stop'
                  ? `Remove "${sug.targetStopTitle || 'Stop'}" · Day ${sug.targetDayNumber}`
                  : sug.kind === 'move_stop'
                    ? `Move "${sug.targetStopTitle || 'Stop'}" · Day ${sug.targetDayNumber} → Day ${sug.toDayNumber}`
                    : sug.kind === 'update_time'
                      ? `Reschedule "${sug.targetStopTitle || 'Stop'}" → ${sug.proposedTime}`
                      : `Reorder Day ${sug.targetDayNumber} stops`;

            return (
              <li
                key={sug.id}
                className="bg-white rounded-xl p-3 border border-[#e0c0b1]/35 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {sug.placeImage && (
                      <PlacePhotoThumb
                        placeId={sug.placeId || sug.id}
                        localSrc={sug.placeImage}
                        alt={sug.placeName || 'Suggested place'}
                        attribution={
                          sug.placeImageCredit
                            ? {
                                displayName: sug.placeImageLicense
                                  ? `${sug.placeImageCredit} · ${sug.placeImageLicense}`
                                  : sug.placeImageCredit,
                                uri: sug.placeImagePage,
                              }
                            : undefined
                        }
                        className="w-12 h-12 rounded-lg object-cover shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${style.badgeClass}`}
                        >
                          {style.label}
                        </span>
                        <span className="text-[10px] text-[#8c7264] capitalize">
                          by {sug.authorName} ({sug.authorRole})
                        </span>
                      </div>
                      <p className="text-xs font-bold text-[#1d1b19] mt-1">
                        {headline}
                      </p>
                      {sug.kind === 'add_stop' && sug.placeDuration && (
                        <p className="text-[10px] text-[#584236]">
                          {sug.placeCategory} · {sug.placeDurationEstimated ? '~' : ''}
                          {sug.placeDuration} ·{' '}
                          {(sug.placeCost ?? 0) === 0
                            ? '~Free'
                            : `${sug.placeCostEstimated ? '~' : ''}₹${sug.placeCost}`}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleVote(sug)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                        hasVoted
                          ? 'bg-[#ffdbca] border-[#ff7a1a] text-[#773300]'
                          : 'bg-[#f9f2ef] border-[#e0c0b1]/45 text-[#584236]'
                      }`}
                    >
                      <ThumbsUp size={11} />
                      <span>{voteCount}</span>
                    </button>
                    {canWithdraw && (
                      <button
                        type="button"
                        disabled={isBusy}
                        aria-label="Withdraw suggestion"
                        onClick={() => void handleDeletePending(sug.id)}
                        className="p-1.5 rounded-full text-[#8c7264] hover:text-[#93000a] hover:bg-[#ffdad6]/60 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-xs text-[#584236] leading-relaxed">
                  {sug.explanation}
                </p>

                {sug.decisionNote && (
                  <p className="text-[11px] text-[#773300] bg-[#f9f2ef] rounded-lg px-2.5 py-1.5 border border-[#e0c0b1]/35">
                    <span className="font-semibold">Owner note:</span> {sug.decisionNote}
                  </p>
                )}

                {isOwner && (sug.status === 'pending' || sug.status === 'approved') && (
                  <div className="space-y-2 pt-1.5 border-t border-[#e0c0b1]/25">
                    <input
                      type="text"
                      value={decisionNoteBySugId[sug.id] || ''}
                      onChange={(e) =>
                        setDecisionNoteBySugId((prev) => ({
                          ...prev,
                          [sug.id]: e.target.value,
                        }))
                      }
                      placeholder="Optional note for the group (e.g. Fits afternoon slot nicely)"
                      maxLength={300}
                      className="w-full h-8 px-2.5 rounded-lg bg-[#f9f2ef] text-[11px] text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      {sug.status === 'pending' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOwnerDecision(sug, 'approve')}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#e7f6ea] hover:bg-[#cbead2] text-[#14532d] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 size={12} />
                          <span>Approve</span>
                        </button>
                      )}
                      {sug.status === 'approved' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOwnerDecision(sug, 'apply')}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Check size={12} />
                          <span>Apply to Itinerary</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleOwnerDecision(sug, 'reject')}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#ffdad6]/80 hover:bg-[#ffdad6] text-[#93000a] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <XCircle size={12} />
                        <span>Decline</span>
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

interface TripPodActivityPanelProps {
  podId: string;
}

export const TripPodActivityPanel: React.FC<TripPodActivityPanelProps> = ({
  podId,
}) => {
  const [items, setItems] = useState<PodActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsub = subscribePodActivity(
      podId,
      (list) => {
        setItems(list);
        setLoading(false);
      },
      () => {
        setError('Could not load Trip Pod activity.');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [podId]);

  return (
    <div className="bg-[#f9f2ef] rounded-2xl p-4 space-y-3 border border-[#e0c0b1]/35">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[#773300] flex items-center gap-1.5">
          <Activity size={14} />
          <span>Pod Activity ({items.length})</span>
        </span>
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-[#93000a] bg-[#ffdad6] px-3 py-2 rounded-xl"
        >
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-xs text-[#584236] py-2">Loading activity...</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-[#584236] bg-white rounded-xl p-3 border border-[#e0c0b1]/25">
          Collaboration history will appear here as members join, suggest places, and update the itinerary.
        </p>
      ) : (
        <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {items.map((item) => (
            <li
              key={item.id}
              className="bg-white rounded-xl p-2.5 border border-[#e0c0b1]/25 flex items-start gap-2.5"
            >
              <UserAvatar
                name={item.actorName}
                photoURL={item.actorPhotoURL}
                sizeClass="w-6 h-6"
                textClass="text-[10px]"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-[#ffdbca]/65 text-[#773300] text-[10px] font-bold">
                    {ACTIVITY_ACTION_LABELS[item.actionType] || 'Update'}
                  </span>
                  <span className="text-[10px] text-[#8c7264] shrink-0">
                    {new Date(item.createdAtMillis).toLocaleString('en-IN', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-xs text-[#1d1b19] mt-1 leading-snug">
                  {item.summary}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
