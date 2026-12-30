import {
  Calendar,
  ExternalLink,
  Link2,
  Lock,
  MapPin,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { DESTINATIONS } from '../data/karvaanData';
import {
  cancelMeetupDoc,
  createMeetupDoc,
  leaveMeetupDoc,
  rsvpMeetupDoc,
  subscribeMeetupAttendees,
  subscribeMeetups,
} from '../services/firestoreService';
import type { Meetup, MeetupAttendee, StampCategory } from '../types/karvaan';
import {
  normalizeSafeGroupLink,
  parseDescriptionWithLinks,
  validateMeetupInput,
} from '../utils/tribesSocialUtils';
import { UserAvatar } from './UserAvatar';

interface MeetupsPanelProps {
  currentUser: {
    uid: string;
    displayName: string;
    photoURL?: string;
  };
}

const CATEGORIES: StampCategory[] = [
  'Food',
  'Nature',
  'Culture',
  'Adventure',
  'Nightlife',
];

const MeetupAttendeesDrawer: React.FC<{ meetupId: string }> = ({ meetupId }) => {
  const [attendees, setAttendees] = useState<MeetupAttendee[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeMeetupAttendees(
      meetupId,
      (list) => {
        setAttendees(list);
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );
    return () => unsub();
  }, [meetupId]);

  if (loading) {
    return <p className="text-xs text-[#584236] py-1">Loading attendees...</p>;
  }

  return (
    <ul className="flex flex-wrap gap-2 pt-1">
      {attendees.map((att) => (
        <li
          key={att.uid}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#e0c0b1]/45 text-xs text-[#1d1b19]"
        >
          <UserAvatar
            name={att.displayName}
            photoURL={att.photoURL}
            sizeClass="w-5 h-5"
            textClass="text-[9px]"
          />
          <span className="font-medium">{att.displayName}</span>
        </li>
      ))}
    </ul>
  );
};

export const MeetupsPanel: React.FC<MeetupsPanelProps> = ({ currentUser }) => {
  const [meetups, setMeetups] = useState<Meetup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | StampCategory>('All');
  const [expandedAttendeesId, setExpandedAttendeesId] = useState<string | null>(null);
  const [busyMeetupId, setBusyMeetupId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  const [showHostForm, setShowHostForm] = useState(false);
  const [title, setTitle] = useState('');
  const [destinationName, setDestinationName] = useState('');
  const [spotName, setSpotName] = useState('');
  const [dateTimeLabel, setDateTimeLabel] = useState('');
  const [category, setCategory] = useState<StampCategory>('Culture');
  const [maxAttendees, setMaxAttendees] = useState(8);
  const [description, setDescription] = useState('');
  const [groupLink, setGroupLink] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsub = subscribeMeetups(
      currentUser.uid,
      (items) => {
        setMeetups(items);
        setLoading(false);
      },
      () => {
        setError('Could not load local meetups.');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [currentUser.uid]);

  const handleHostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    const check = validateMeetupInput({
      title,
      description,
      destinationName,
      spotName,
      dateTimeLabel,
      category,
      maxAttendees,
      groupLink,
    });
    if (!check.ok) {
      setError(check.error);
      return;
    }

    setCreating(true);
    setError(null);
    setStatusMsg(null);
    try {
      await createMeetupDoc(currentUser, {
        title: check.title,
        description: check.description,
        destinationName: check.destinationName,
        spotName: check.spotName,
        dateTimeLabel: check.dateTimeLabel,
        category: check.category,
        maxAttendees: check.maxAttendees,
        groupLink: check.groupLink,
      });
      setTitle('');
      setDestinationName('');
      setSpotName('');
      setDateTimeLabel('');
      setDescription('');
      setGroupLink('');
      setShowHostForm(false);
      setStatusMsg('Meetup published for travelers nearby.');
      window.setTimeout(() => setStatusMsg(null), 4000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not publish meetup.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleRsvp = async (meetup: Meetup, isJoined: boolean) => {
    if (busyMeetupId) return;
    const previous = meetups;
    setBusyMeetupId(meetup.id);
    setError(null);

    // Optimistic update
    setMeetups((prev) =>
      prev.map((m) => {
        if (m.id !== meetup.id) return m;
        const nextIds = isJoined
          ? m.attendeeIds.filter((id) => id !== currentUser.uid)
          : Array.from(new Set([...m.attendeeIds, currentUser.uid]));
        return {
          ...m,
          attendeeIds: nextIds,
          status:
            m.status === 'cancelled'
              ? 'cancelled'
              : nextIds.length >= m.maxAttendees
                ? 'full'
                : 'open',
        };
      })
    );

    try {
      if (isJoined) {
        await leaveMeetupDoc(meetup, currentUser.uid);
        if (expandedAttendeesId === meetup.id) {
          setExpandedAttendeesId(null);
        }
      } else {
        await rsvpMeetupDoc(meetup, currentUser);
      }
    } catch (err: unknown) {
      setMeetups(previous);
      setError(err instanceof Error ? err.message : 'Could not update RSVP.');
    } finally {
      setBusyMeetupId(null);
    }
  };

  const handleCancelMeetup = async (meetupId: string) => {
    if (busyMeetupId) return;
    setBusyMeetupId(meetupId);
    setError(null);
    try {
      await cancelMeetupDoc(meetupId);
      setConfirmCancelId(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not cancel meetup.');
    } finally {
      setBusyMeetupId(null);
    }
  };

  const filteredMeetups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return meetups
      .filter((m) => (categoryFilter === 'All' ? true : m.category === categoryFilter))
      .filter((m) =>
        !q
          ? true
          : m.title.toLowerCase().includes(q) ||
            m.destinationName.toLowerCase().includes(q) ||
            m.spotName.toLowerCase().includes(q)
      );
  }, [meetups, categoryFilter, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#1d1b19]">
            Local Traveler Meetups
          </h2>
          <p className="text-xs text-[#584236] mt-0.5">
            RSVP for sunrise walks, street food trails, or sunset chai. Group links &amp; rosters unlock once you RSVP.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setShowHostForm((v) => !v);
          }}
          className="spring-tap h-10 px-4 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          {showHostForm ? <X size={14} /> : <Plus size={14} />}
          <span>{showHostForm ? 'Close' : 'Host Meetup'}</span>
        </button>
      </div>

      {showHostForm && (
        <form
          onSubmit={handleHostSubmit}
          className="rounded-3xl bg-white p-5 ambient-shadow border border-[#e0c0b1]/35 space-y-3"
        >
          <h3 className="font-display text-base font-bold text-[#1d1b19]">
            Host a Local Meetup
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title (e.g. Old Jaipur Heritage Coffee Walk)"
              maxLength={100}
              required
              className="h-10 px-3.5 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
            />
            <div>
              <input
                type="text"
                list="karvaan-meetup-destinations"
                value={destinationName}
                onChange={(e) => setDestinationName(e.target.value)}
                placeholder="City / Destination (e.g. Jaipur)"
                maxLength={100}
                required
                className="w-full h-10 px-3.5 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
              <datalist id="karvaan-meetup-destinations">
                {DESTINATIONS.map((d) => (
                  <option key={d.id} value={d.name} />
                ))}
              </datalist>
            </div>
            <input
              type="text"
              value={spotName}
              onChange={(e) => setSpotName(e.target.value)}
              placeholder="Meeting Spot (e.g. Wind View Cafe Gate)"
              maxLength={120}
              required
              className="h-10 px-3.5 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
            />
            <input
              type="text"
              value={dateTimeLabel}
              onChange={(e) => setDateTimeLabel(e.target.value)}
              placeholder="When (e.g. Sat 15 Nov · 7:30 AM)"
              maxLength={80}
              required
              className="h-10 px-3.5 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as StampCategory)}
              aria-label="Meetup category"
              className="h-10 px-3 rounded-xl bg-[#f9f2ef] text-xs font-semibold text-[#1d1b19] border border-[#e0c0b1]/45"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <label className="flex items-center justify-between gap-2 h-10 px-3.5 rounded-xl bg-[#f9f2ef] text-xs text-[#584236] border border-[#e0c0b1]/45">
              <span>Max spots (2–50)</span>
              <input
                type="number"
                min={2}
                max={50}
                value={maxAttendees}
                onChange={(e) => setMaxAttendees(Number(e.target.value))}
                className="w-16 text-right font-bold text-[#1d1b19] bg-transparent focus:outline-none"
              />
            </label>
          </div>

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Plan details, pacing, and meeting notes..."
            maxLength={500}
            rows={2}
            required
            className="w-full p-3 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
          />

          <input
            type="url"
            value={groupLink}
            onChange={(e) => setGroupLink(e.target.value)}
            placeholder="Optional WhatsApp / group chat link (https://...) — hidden until RSVP"
            maxLength={300}
            className="w-full h-10 px-3.5 rounded-xl bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="spring-tap h-10 px-5 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {creating ? 'Publishing...' : 'Publish Meetup'}
            </button>
          </div>
        </form>
      )}

      {statusMsg && (
        <div
          role="status"
          className="rounded-2xl bg-[#e7f6ea] text-[#14532d] px-4 py-3 text-sm font-medium"
        >
          {statusMsg}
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

      {/* Search & Category Filter */}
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
            placeholder="Search by city, meeting spot, or meetup title..."
            className="w-full h-11 pl-9 pr-4 rounded-full bg-white text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(['All', ...CATEGORIES] as const).map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`h-10 px-3.5 rounded-full text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#1d1b19] text-white'
                    : 'bg-white text-[#584236] border border-[#e0c0b1]/45 hover:bg-[#f9f2ef]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Meetup Cards */}
      {loading ? (
        <div className="rounded-3xl bg-white p-8 border border-[#e0c0b1]/25 ambient-shadow flex flex-col items-center gap-3 text-center">
          <span className="material-symbols-outlined text-3xl text-[#ff7a1a] animate-spin">
            progress_activity
          </span>
          <p className="text-sm font-semibold text-[#584236]">Loading local meetups...</p>
        </div>
      ) : filteredMeetups.length === 0 ? (
        <div className="rounded-3xl bg-white p-8 border border-[#e0c0b1]/25 ambient-shadow flex flex-col items-center text-center space-y-3">
          <div className="w-14 h-14 rounded-full bg-[#ffdbca] text-[#9c4500] flex items-center justify-center">
            <Users size={26} />
          </div>
          <div>
            <h3 className="font-display text-lg font-bold text-[#1d1b19]">
              No meetups match right now
            </h3>
            <p className="text-xs text-[#584236] mt-1 max-w-md">
              Host the first coffee walk, sunset meetup, or local food crawl at your destination.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
          {filteredMeetups.map((meetup) => {
            const isHost = meetup.hostId === currentUser.uid;
            const isJoined = meetup.attendeeIds.includes(currentUser.uid);
            const isFull = meetup.attendeeIds.length >= meetup.maxAttendees || meetup.status === 'full';
            const isCancelled = meetup.status === 'cancelled';
            const isBusy = busyMeetupId === meetup.id;
            const showAttendees = isJoined && expandedAttendeesId === meetup.id;
            const safeLink = isJoined
              ? normalizeSafeGroupLink(meetup.groupLink)
              : { ok: true as const, value: undefined };
            const descSegments = parseDescriptionWithLinks(meetup.description, isJoined);

            return (
              <section
                key={meetup.id}
                className="rounded-3xl bg-white p-5 ambient-shadow border border-[#e0c0b1]/25 space-y-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-full bg-[#ffdbca] text-[#773300] text-[10px] font-bold">
                        {meetup.category}
                      </span>
                      <span className="text-xs font-semibold text-[#9c4500]">
                        {meetup.destinationName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isCancelled
                            ? 'bg-[#ffdad6] text-[#93000a]'
                            : isFull
                              ? 'bg-[#f3ede9] text-[#584236]'
                              : 'bg-[#e7f6ea] text-[#14532d]'
                        }`}
                      >
                        {isCancelled
                          ? 'Cancelled'
                          : isFull
                            ? `Full (${meetup.attendeeIds.length}/${meetup.maxAttendees})`
                            : `${meetup.attendeeIds.length}/${meetup.maxAttendees} going`}
                      </span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-[#1d1b19]">
                      {meetup.title}
                    </h3>
                  </div>

                  {!isHost && !isCancelled && (isJoined || !isFull) && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleRsvp(meetup, isJoined)}
                      className={`h-9 px-3.5 rounded-full text-xs font-semibold spring-tap shrink-0 cursor-pointer disabled:opacity-50 ${
                        isJoined
                          ? 'bg-[#f9f2ef] hover:bg-[#ffdad6] text-[#93000a]'
                          : 'bg-[#ff7a1a] hover:bg-[#9c4500] text-white'
                      }`}
                    >
                      {isBusy ? '...' : isJoined ? 'Leave' : 'RSVP'}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#584236]">
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={13} className="text-[#9c4500]" />
                    <span>{meetup.spotName}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar size={13} className="text-[#9c4500]" />
                    <span>{meetup.dateTimeLabel}</span>
                  </span>
                  <span>Hosted by {isHost ? 'You' : meetup.hostName}</span>
                </div>

                <p className="text-sm text-[#584236] leading-relaxed break-words">
                  {descSegments.map((seg, i) => {
                    if (seg.type === 'link') {
                      return (
                        <a
                          key={i}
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
                          key={i}
                          className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md bg-[#f9f2ef] text-[#773300] text-[11px] font-semibold"
                        >
                          <Lock size={10} />
                          <span>{seg.value}</span>
                        </span>
                      );
                    }
                    return <React.Fragment key={i}>{seg.value}</React.Fragment>;
                  })}
                </p>

                {isJoined && safeLink.ok && safeLink.value && (
                  <a
                    href={safeLink.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-[#fff5ed] border border-[#ff7a1a]/35 text-xs font-semibold text-[#9c4500] hover:bg-[#ffdbca]/60"
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Link2 size={14} className="shrink-0" />
                      <span className="truncate">Open Meetup Group Chat</span>
                    </span>
                    <ExternalLink size={13} className="shrink-0" />
                  </a>
                )}

                {isJoined ? (
                  <div className="bg-[#f9f2ef] rounded-2xl p-3 space-y-2 border border-[#e0c0b1]/35">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedAttendeesId(showAttendees ? null : meetup.id)
                        }
                        className="text-xs font-semibold text-[#1d1b19] hover:text-[#9c4500] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Users size={13} className="text-[#9c4500]" />
                        <span>
                          {showAttendees
                            ? 'Hide Confirmed Attendees'
                            : `View Confirmed Attendees (${meetup.attendeeIds.length})`}
                        </span>
                      </button>

                      {isHost && !isCancelled && (
                        confirmCancelId === meetup.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(null)}
                              className="px-2.5 py-1 rounded-full bg-white text-[#584236] text-[11px] font-semibold cursor-pointer"
                            >
                              Keep
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleCancelMeetup(meetup.id)}
                              className="px-2.5 py-1 rounded-full bg-[#ba1a1a] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Cancel Event
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(meetup.id)}
                            className="text-[11px] font-semibold text-[#93000a] hover:underline cursor-pointer"
                          >
                            Cancel Meetup
                          </button>
                        )
                      )}
                    </div>

                    {showAttendees && <MeetupAttendeesDrawer meetupId={meetup.id} />}
                  </div>
                ) : (
                  <div className="bg-[#f9f2ef] rounded-2xl px-3.5 py-2.5 text-xs text-[#584236] flex items-center gap-2">
                    <Lock size={13} className="text-[#9c4500] shrink-0" />
                    <span>
                      Attendee list and group chat link stay private until you RSVP.
                    </span>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
