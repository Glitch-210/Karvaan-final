import {
  Check,
  Compass,
  HeartHandshake,
  MessageSquarePlus,
  PauseCircle,
  PlayCircle,
  Search,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { DESTINATIONS } from '../data/karvaanData';
import {
  deleteBuddyListingDoc,
  respondBuddyRequestDoc,
  sendBuddyRequestDoc,
  subscribeBuddyListings,
  subscribeBuddyRequests,
  upsertBuddyListingDoc,
} from '../services/firestoreService';
import type {
  ArchetypeName,
  AxisScores,
  BuddyListing,
  BuddyRequest,
  BuddyTravelPace,
} from '../types/karvaan';
import {
  computeVibeCompatibilityPercent,
  validateBuddyListingInput,
} from '../utils/tribesSocialUtils';
import { UserAvatar } from './UserAvatar';

interface BuddyMatchPanelProps {
  currentUser: {
    uid: string;
    displayName: string;
    photoURL?: string;
  };
  userArchetype: ArchetypeName;
  userBlendedScores: AxisScores;
}

const PACE_OPTIONS: BuddyTravelPace[] = ['Slow', 'Balanced', 'Fast'];

export const BuddyMatchPanel: React.FC<BuddyMatchPanelProps> = ({
  currentUser,
  userArchetype,
  userBlendedScores,
}) => {
  const [listings, setListings] = useState<BuddyListing[]>([]);
  const [requests, setRequests] = useState<BuddyRequest[]>([]);
  const [loadingListings, setLoadingListings] = useState(true);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [paceFilter, setPaceFilter] = useState<'All' | BuddyTravelPace>('All');

  const [showCardEditor, setShowCardEditor] = useState(false);
  const [destinationName, setDestinationName] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [datesLabel, setDatesLabel] = useState('');
  const [travelPace, setTravelPace] = useState<BuddyTravelPace>('Balanced');
  const [vibeNote, setVibeNote] = useState('');
  const [cardStatus, setCardStatus] = useState<'open' | 'paused'>('open');
  const [savingCard, setSavingCard] = useState(false);
  const [deletingCard, setDeletingCard] = useState(false);

  const [connectTarget, setConnectTarget] = useState<BuddyListing | null>(null);
  const [connectMessage, setConnectMessage] = useState('');
  const [sendingConnect, setSendingConnect] = useState(false);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  const [optimisticReqStatus, setOptimisticReqStatus] = useState<
    Record<string, BuddyRequest['status']>
  >({});

  useEffect(() => {
    setLoadingListings(true);
    setError(null);
    const unsub = subscribeBuddyListings(
      currentUser.uid,
      (items) => {
        setListings(items);
        setLoadingListings(false);
      },
      () => {
        setError('Could not load solo buddy listings.');
        setLoadingListings(false);
      }
    );
    return () => unsub();
  }, [currentUser.uid]);

  useEffect(() => {
    setLoadingRequests(true);
    const unsub = subscribeBuddyRequests(
      currentUser.uid,
      (items) => {
        setRequests(items);
        setLoadingRequests(false);
      },
      () => {
        setLoadingRequests(false);
      }
    );
    return () => unsub();
  }, [currentUser.uid]);

  const myListing = useMemo(
    () => listings.find((l) => l.uid === currentUser.uid) || null,
    [listings, currentUser.uid]
  );

  useEffect(() => {
    if (!myListing) return;
    setDestinationName((prev) => prev || myListing.destinationName);
    setDestinationId((prev) => prev || myListing.destinationId || '');
    setDatesLabel((prev) => prev || myListing.datesLabel);
    setTravelPace(myListing.travelPace);
    setVibeNote((prev) => prev || myListing.vibeNote);
    setCardStatus(myListing.status);
  }, [myListing]);

  const openEditorWithMyCard = () => {
    if (myListing) {
      setDestinationName(myListing.destinationName);
      setDestinationId(myListing.destinationId || '');
      setDatesLabel(myListing.datesLabel);
      setTravelPace(myListing.travelPace);
      setVibeNote(myListing.vibeNote);
      setCardStatus(myListing.status);
    }
    setError(null);
    setShowCardEditor((v) => !v);
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCard) return;
    const validated = validateBuddyListingInput({
      destinationName,
      datesLabel,
      travelPace,
      vibeNote,
    });
    if (!validated.ok) {
      setError(validated.error);
      return;
    }

    setSavingCard(true);
    setError(null);
    setStatusMessage(null);
    try {
      const matchedDest = DESTINATIONS.find(
        (d) => d.name.toLowerCase() === validated.destinationName.toLowerCase()
      );
      await upsertBuddyListingDoc(
        {
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL,
          archetype: userArchetype,
          blendedScores: userBlendedScores,
        },
        {
          destinationId: matchedDest?.id || destinationId || undefined,
          destinationName: validated.destinationName,
          datesLabel: validated.datesLabel,
          travelPace: validated.travelPace,
          vibeNote: validated.vibeNote,
          status: cardStatus,
        }
      );
      setShowCardEditor(false);
      setStatusMessage(
        cardStatus === 'open'
          ? 'Your Solo Buddy Card is live for compatible travelers.'
          : 'Your Solo Buddy Card is paused.'
      );
      window.setTimeout(() => setStatusMessage(null), 4000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save Solo Buddy Card.');
    } finally {
      setSavingCard(false);
    }
  };

  const handleToggleMyStatus = async () => {
    if (!myListing || savingCard) return;
    const nextStatus = myListing.status === 'open' ? 'paused' : 'open';
    setSavingCard(true);
    setError(null);
    try {
      await upsertBuddyListingDoc(
        {
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL,
          archetype: userArchetype,
          blendedScores: userBlendedScores,
        },
        {
          destinationId: myListing.destinationId,
          destinationName: myListing.destinationName,
          datesLabel: myListing.datesLabel,
          travelPace: myListing.travelPace,
          vibeNote: myListing.vibeNote,
          status: nextStatus,
        }
      );
      setCardStatus(nextStatus);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update card visibility.');
    } finally {
      setSavingCard(false);
    }
  };

  const handleDeleteMyCard = async () => {
    if (!myListing || deletingCard) return;
    setDeletingCard(true);
    setError(null);
    try {
      await deleteBuddyListingDoc(myListing.id);
      setDestinationName('');
      setDestinationId('');
      setDatesLabel('');
      setVibeNote('');
      setShowCardEditor(false);
      setStatusMessage('Solo Buddy Card removed.');
      window.setTimeout(() => setStatusMessage(null), 4000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not remove Solo Buddy Card.');
    } finally {
      setDeletingCard(false);
    }
  };

  const handleSendConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectTarget || sendingConnect) return;
    const cleaned = connectMessage.trim();
    if (!cleaned) {
      setError('Write a brief intro before sending a buddy request.');
      return;
    }
    setSendingConnect(true);
    setError(null);
    setStatusMessage(null);
    try {
      await sendBuddyRequestDoc(
        {
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL,
          archetype: userArchetype,
        },
        connectTarget,
        cleaned
      );
      setStatusMessage(`Match request sent to ${connectTarget.displayName}.`);
      setConnectTarget(null);
      setConnectMessage('');
      window.setTimeout(() => setStatusMessage(null), 4000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send buddy request.');
    } finally {
      setSendingConnect(false);
    }
  };

  const handleRespondRequest = async (
    req: BuddyRequest,
    decision: 'accepted' | 'declined'
  ) => {
    if (busyReqId) return;
    const prevStatus = optimisticReqStatus[req.id];
    setOptimisticReqStatus((prev) => ({ ...prev, [req.id]: decision }));
    setBusyReqId(req.id);
    setError(null);
    try {
      await respondBuddyRequestDoc(req, currentUser.displayName, decision);
    } catch (err: unknown) {
      setOptimisticReqStatus((prev) => {
        const next = { ...prev };
        if (prevStatus === undefined) {
          delete next[req.id];
        } else {
          next[req.id] = prevStatus;
        }
        return next;
      });
      setError(err instanceof Error ? err.message : 'Could not update request.');
    } finally {
      setBusyReqId(null);
    }
  };

  const effectiveRequests = useMemo(
    () =>
      requests.map((r) => ({
        ...r,
        status: optimisticReqStatus[r.id] || r.status,
      })),
    [requests, optimisticReqStatus]
  );

  const incomingRequests = useMemo(
    () => effectiveRequests.filter((r) => r.toUid === currentUser.uid),
    [effectiveRequests, currentUser.uid]
  );

  const outgoingByTargetUid = useMemo(() => {
    const map = new Map<string, BuddyRequest>();
    effectiveRequests.forEach((r) => {
      if (r.fromUid === currentUser.uid) {
        map.set(r.toUid, r);
      } else if (r.toUid === currentUser.uid) {
        map.set(r.fromUid, r);
      }
    });
    return map;
  }, [effectiveRequests, currentUser.uid]);

  const matchedListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return listings
      .filter((l) => l.uid !== currentUser.uid && l.status === 'open')
      .filter((l) => (paceFilter === 'All' ? true : l.travelPace === paceFilter))
      .filter((l) =>
        !q
          ? true
          : l.destinationName.toLowerCase().includes(q) ||
            l.vibeNote.toLowerCase().includes(q) ||
            l.archetype.toLowerCase().includes(q)
      )
      .map((l) => ({
        listing: l,
        matchPct: computeVibeCompatibilityPercent(userBlendedScores, l.blendedScores),
      }))
      .sort((a, b) => b.matchPct - a.matchPct);
  }, [listings, currentUser.uid, paceFilter, searchQuery, userBlendedScores]);

  return (
    <div className="space-y-6">
      {/* My Buddy Card Summary + Controls */}
      <section className="rounded-3xl bg-white p-5 md:p-6 ambient-shadow border border-[#e0c0b1]/30 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#ffdbca] text-[#9c4500] flex items-center justify-center shrink-0">
              <HeartHandshake size={20} />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#1d1b19]">
                Solo Buddy Matching
              </h2>
              <p className="text-xs text-[#584236] mt-0.5">
                Match with solo explorers sharing your destination, pace, and {userArchetype} vibe.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {myListing && (
              <button
                type="button"
                disabled={savingCard}
                onClick={() => {
                  void handleToggleMyStatus();
                }}
                className="h-10 px-3.5 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca]/60 text-[#773300] border border-[#e0c0b1]/55 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {myListing.status === 'open' ? (
                  <>
                    <PauseCircle size={14} />
                    <span>Pause Card</span>
                  </>
                ) : (
                  <>
                    <PlayCircle size={14} />
                    <span>Resume Card</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={openEditorWithMyCard}
              className="spring-tap h-10 px-4 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles size={14} />
              <span>{myListing ? 'Edit My Buddy Card' : 'Post Solo Buddy Card'}</span>
            </button>
          </div>
        </div>

        {myListing && !showCardEditor && (
          <div className="bg-[#f9f2ef] rounded-2xl p-3.5 border border-[#e0c0b1]/35 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    myListing.status === 'open'
                      ? 'bg-[#e7f6ea] text-[#14532d]'
                      : 'bg-[#e0c0b1]/50 text-[#584236]'
                  }`}
                >
                  {myListing.status === 'open' ? 'Visible to Buddies' : 'Paused'}
                </span>
                <span className="text-xs font-bold text-[#1d1b19]">
                  {myListing.destinationName}
                </span>
                <span className="text-xs text-[#584236]">{myListing.datesLabel}</span>
                <span className="px-2 py-0.5 rounded-full bg-white text-[#9c4500] text-[10px] font-semibold border border-[#e0c0b1]/45">
                  {myListing.travelPace} Pace
                </span>
              </div>
              <p className="text-xs text-[#584236]">{myListing.vibeNote}</p>
            </div>
            <button
              type="button"
              disabled={deletingCard}
              onClick={() => {
                void handleDeleteMyCard();
              }}
              aria-label="Remove my buddy card"
              className="h-9 px-3 rounded-full bg-white hover:bg-[#ffdad6] text-[#93000a] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Trash2 size={13} />
              <span>Remove</span>
            </button>
          </div>
        )}

        {showCardEditor && (
          <form
            onSubmit={handleSaveCard}
            className="bg-[#f9f2ef] rounded-2xl p-4 border border-[#e0c0b1]/45 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#773300]">
                {myListing ? 'Update Your Buddy Card' : 'Create Your Solo Buddy Card'}
              </span>
              <button
                type="button"
                onClick={() => setShowCardEditor(false)}
                className="w-8 h-8 rounded-full bg-white text-[#584236] inline-flex items-center justify-center cursor-pointer"
                aria-label="Close buddy card editor"
              >
                <X size={14} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <input
                  type="text"
                  list="karvaan-buddy-destinations"
                  value={destinationName}
                  onChange={(e) => setDestinationName(e.target.value)}
                  placeholder="Destination (e.g. Hampi)"
                  maxLength={100}
                  required
                  className="w-full h-10 px-3 rounded-xl bg-white text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/50 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
                />
                <datalist id="karvaan-buddy-destinations">
                  {DESTINATIONS.map((d) => (
                    <option key={d.id} value={d.name} />
                  ))}
                </datalist>
              </div>
              <input
                type="text"
                value={datesLabel}
                onChange={(e) => setDatesLabel(e.target.value)}
                placeholder="Dates (e.g. 14–18 Nov)"
                maxLength={80}
                required
                className="w-full h-10 px-3 rounded-xl bg-white text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/50 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
              <select
                value={travelPace}
                onChange={(e) => setTravelPace(e.target.value as BuddyTravelPace)}
                aria-label="Preferred travel pace"
                className="w-full h-10 px-3 rounded-xl bg-white text-xs font-semibold text-[#1d1b19] border border-[#e0c0b1]/50 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              >
                {PACE_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p} Pace
                  </option>
                ))}
              </select>
            </div>

            <textarea
              value={vibeNote}
              onChange={(e) => setVibeNote(e.target.value)}
              placeholder="Share what kind of co-traveler you're looking for (sunrise walks, cafe hopping, split cabs...)"
              maxLength={280}
              rows={2}
              required
              className="w-full p-3 rounded-xl bg-white text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/50 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-[#584236] cursor-pointer">
                <input
                  type="checkbox"
                  checked={cardStatus === 'open'}
                  onChange={(e) => setCardStatus(e.target.checked ? 'open' : 'paused')}
                  className="accent-[#ff7a1a]"
                />
                <span>Open to incoming buddy requests</span>
              </label>

              <button
                type="submit"
                disabled={savingCard}
                className="spring-tap h-10 px-5 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                {savingCard ? 'Saving...' : 'Save Buddy Card'}
              </button>
            </div>
          </form>
        )}
      </section>

      {statusMessage && (
        <div
          role="status"
          className="rounded-2xl bg-[#e7f6ea] text-[#14532d] px-4 py-3 text-sm font-medium"
        >
          {statusMessage}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-[#ffdad6] text-[#93000a] px-4 py-3 text-sm font-medium flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-bold underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Incoming Match Requests */}
      {!loadingRequests && incomingRequests.length > 0 && (
        <section className="rounded-3xl bg-white p-5 ambient-shadow border border-[#e0c0b1]/30 space-y-3">
          <h3 className="font-display text-base font-bold text-[#1d1b19]">
            Incoming Buddy Requests ({incomingRequests.length})
          </h3>
          <ul className="space-y-2.5">
            {incomingRequests.map((req) => {
              const isBusy = busyReqId === req.id;
              return (
                <li
                  key={req.id}
                  className="bg-[#f9f2ef] rounded-2xl p-3.5 border border-[#e0c0b1]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <UserAvatar
                      name={req.fromName}
                      photoURL={req.fromPhotoURL}
                      sizeClass="w-9 h-9"
                      textClass="text-xs"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-[#1d1b19]">
                          {req.fromName}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-white text-[#773300] text-[10px] font-semibold">
                          {req.fromArchetype}
                        </span>
                        <span className="text-[11px] font-semibold text-[#9c4500]">
                          {req.destinationName}
                        </span>
                      </div>
                      <p className="text-xs text-[#584236] mt-1">{req.message}</p>
                    </div>
                  </div>

                  {req.status === 'pending' ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRespondRequest(req, 'accepted')}
                        className="h-9 px-3.5 rounded-full bg-[#e7f6ea] hover:bg-[#cbead2] text-[#14532d] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Check size={13} />
                        <span>Accept</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRespondRequest(req, 'declined')}
                        className="h-9 px-3.5 rounded-full bg-[#ffdad6]/80 hover:bg-[#ffdad6] text-[#93000a] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle size={13} />
                        <span>Decline</span>
                      </button>
                    </div>
                  ) : (
                    <span
                      className={`px-3 py-1 rounded-full text-[11px] font-bold capitalize shrink-0 ${
                        req.status === 'accepted'
                          ? 'bg-[#e7f6ea] text-[#14532d]'
                          : 'bg-[#ffdad6] text-[#93000a]'
                      }`}
                    >
                      {req.status === 'accepted' ? 'Matched' : 'Declined'}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8c7264]"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by destination, archetype, or travel style..."
            className="w-full h-11 pl-9 pr-4 rounded-full bg-white text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(['All', ...PACE_OPTIONS] as const).map((pace) => {
            const active = paceFilter === pace;
            return (
              <button
                key={pace}
                type="button"
                onClick={() => setPaceFilter(pace)}
                className={`h-10 px-3.5 rounded-full text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#1d1b19] text-white'
                    : 'bg-white text-[#584236] border border-[#e0c0b1]/45 hover:bg-[#f9f2ef]'
                }`}
              >
                {pace === 'All' ? 'All Paces' : `${pace}`}
              </button>
            );
          })}
        </div>
      </div>

      {/* Fellow Solo Travelers Grid */}
      {loadingListings ? (
        <div className="rounded-3xl bg-white p-8 border border-[#e0c0b1]/25 ambient-shadow flex flex-col items-center gap-3 text-center">
          <span className="material-symbols-outlined text-3xl text-[#ff7a1a] animate-spin">
            progress_activity
          </span>
          <p className="text-sm font-semibold text-[#584236]">
            Finding compatible solo travelers...
          </p>
        </div>
      ) : matchedListings.length === 0 ? (
        <div className="rounded-3xl bg-white p-8 border border-[#e0c0b1]/25 ambient-shadow flex flex-col items-center text-center space-y-3">
          <div className="w-14 h-14 rounded-full bg-[#ffdbca] text-[#9c4500] flex items-center justify-center">
            <Compass size={26} />
          </div>
          <div>
            <h3 className="font-display text-lg font-bold text-[#1d1b19]">
              No matching solo buddies right now
            </h3>
            <p className="text-xs text-[#584236] mt-1 max-w-md">
              Post your Solo Buddy Card above so explorers heading to the same route can reach out.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
          {matchedListings.map(({ listing, matchPct }) => {
            const existingReq = outgoingByTargetUid.get(listing.uid);
            const isComposing = connectTarget?.id === listing.id;
            return (
              <article
                key={listing.id}
                className="rounded-3xl bg-white p-5 ambient-shadow border border-[#e0c0b1]/25 space-y-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      name={listing.displayName}
                      photoURL={listing.photoURL}
                      sizeClass="w-10 h-10"
                      textClass="text-sm"
                    />
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-bold text-[#1d1b19] truncate">
                        {listing.displayName}
                      </h3>
                      <p className="text-[11px] font-semibold text-[#773300]">
                        {listing.archetype}
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#ffdbca] text-[#9c4500] text-xs font-bold tabular-nums shrink-0">
                    {matchPct}% Vibe Match
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-full bg-[#f9f2ef] text-[#1d1b19] font-semibold">
                    {listing.destinationName}
                  </span>
                  <span className="text-[#584236]">{listing.datesLabel}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#f9f2ef] text-[#773300] text-[11px] font-semibold">
                    {listing.travelPace} Pace
                  </span>
                </div>

                <p className="text-sm text-[#584236] leading-relaxed">
                  {listing.vibeNote}
                </p>

                {existingReq ? (
                  <div className="bg-[#f9f2ef] rounded-2xl px-3.5 py-2.5 text-xs font-semibold text-[#584236] flex items-center justify-between">
                    <span>
                      {existingReq.status === 'accepted'
                        ? 'Matched! Coordinate inside a shared Tribe or local Meetup.'
                        : existingReq.status === 'declined'
                          ? 'Request declined'
                          : 'Match request pending reply'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                        existingReq.status === 'accepted'
                          ? 'bg-[#e7f6ea] text-[#14532d]'
                          : existingReq.status === 'declined'
                            ? 'bg-[#ffdad6] text-[#93000a]'
                            : 'bg-white text-[#773300]'
                      }`}
                    >
                      {existingReq.status}
                    </span>
                  </div>
                ) : isComposing ? (
                  <form onSubmit={handleSendConnect} className="space-y-2 pt-1">
                    <textarea
                      value={connectMessage}
                      onChange={(e) => setConnectMessage(e.target.value)}
                      placeholder={`Say hi to ${listing.displayName} about your ${listing.destinationName} plans...`}
                      maxLength={280}
                      rows={2}
                      required
                      className="w-full p-2.5 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConnectTarget(null);
                          setConnectMessage('');
                        }}
                        className="h-9 px-3 rounded-full bg-[#f9f2ef] text-[#584236] text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={sendingConnect}
                        className="spring-tap h-9 px-4 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                      >
                        {sendingConnect ? 'Sending...' : 'Send Request'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setConnectTarget(listing);
                      setConnectMessage('');
                    }}
                    className="spring-tap w-full h-10 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca]/70 text-[#9c4500] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <MessageSquarePlus size={14} />
                    <span>Connect for {listing.destinationName}</span>
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
