import {
  Check,
  Copy,
  Crown,
  KeyRound,
  Link2,
  Shield,
  Trash2,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { subscribePodInvitations } from '../services/firestoreService';
import {
  createPodInvitation,
  revokePodInvitation,
} from '../services/tripPodService';
import type {
  FirestoreTribe,
  TripPodInvitation,
  TripPodRole,
} from '../types/karvaan';
import {
  resolveEffectiveInviteStatus,
  resolveMemberRole,
} from '../utils/tripPodUtils';
import { UserAvatar } from './UserAvatar';

interface TripPodMembersPanelProps {
  pod: FirestoreTribe;
  currentUser: {
    uid: string;
    displayName: string;
    photoURL?: string;
  };
  onChangeMemberRole: (
    podId: string,
    targetUid: string,
    nextRole: Exclude<TripPodRole, 'owner'>
  ) => Promise<void>;
  onRemoveMember: (podId: string, targetUid: string) => Promise<void>;
  onTransferOwnership: (podId: string, newOwnerUid: string) => Promise<void>;
  onDeletePod: (podId: string) => Promise<void>;
}

export const TripPodMembersPanel: React.FC<TripPodMembersPanelProps> = ({
  pod,
  currentUser,
  onChangeMemberRole,
  onRemoveMember,
  onTransferOwnership,
  onDeletePod,
}) => {
  const isOwner = pod.ownerId === currentUser.uid;
  const myRole = resolveMemberRole(pod, currentUser.uid);

  const [invitations, setInvitations] = useState<TripPodInvitation[]>([]);
  const [inviteRole, setInviteRole] = useState<Exclude<TripPodRole, 'owner'>>('editor');
  const [inviteEmail, setInviteEmail] = useState('');
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [latestInviteCode, setLatestInviteCode] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'code' | 'link' | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmTransferUid, setConfirmTransferUid] = useState<string | null>(null);
  const [confirmDeletePod, setConfirmDeletePod] = useState(false);
  const [deletingPod, setDeletingPod] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOwner) {
      setInvitations([]);
      return;
    }
    const unsub = subscribePodInvitations(
      pod.id,
      (list) => setInvitations(list),
      () => {
        // Non-fatal if invitations listener errors temporarily
      }
    );
    return () => unsub();
  }, [isOwner, pod.id]);

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || creatingInvite) return;
    setCreatingInvite(true);
    setError(null);
    try {
      const res = await createPodInvitation({
        podId: pod.id,
        role: inviteRole,
        invitedEmail: inviteEmail.trim() || undefined,
      });
      setLatestInviteCode(res.inviteCode);
      setInviteEmail('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create invitation.');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    setError(null);
    try {
      await revokePodInvitation(pod.id, inviteId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not revoke invitation.');
    }
  };

  const handleCopy = async (mode: 'code' | 'link') => {
    if (!latestInviteCode) return;
    const text =
      mode === 'link' && typeof window !== 'undefined'
        ? `${window.location.origin}/tribes?invite=${encodeURIComponent(latestInviteCode)}`
        : latestInviteCode;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(mode);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setError('Could not copy invite to clipboard.');
    }
  };

  const handleRoleSelect = async (
    targetUid: string,
    nextRole: Exclude<TripPodRole, 'owner'>
  ) => {
    setBusyUid(targetUid);
    setError(null);
    try {
      await onChangeMemberRole(pod.id, targetUid, nextRole);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update member role.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleRemove = async (targetUid: string) => {
    setBusyUid(targetUid);
    setError(null);
    try {
      await onRemoveMember(pod.id, targetUid);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not remove member.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleTransfer = async (targetUid: string) => {
    setBusyUid(targetUid);
    setError(null);
    try {
      await onTransferOwnership(pod.id, targetUid);
      setConfirmTransferUid(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not transfer ownership.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleDelete = async () => {
    if (!isOwner || deletingPod) return;
    setDeletingPod(true);
    setError(null);
    try {
      await onDeletePod(pod.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not delete Trip Pod.');
      setDeletingPod(false);
    }
  };

  return (
    <div className="bg-[#f9f2ef] rounded-2xl p-4 space-y-4 border border-[#e0c0b1]/35">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#773300] inline-flex items-center gap-1.5">
          <Shield size={14} />
          <span>Members &amp; Roles ({pod.memberIds.length}/50)</span>
        </span>
        {myRole && (
          <span className="px-2.5 py-0.5 rounded-full bg-white text-[#773300] border border-[#e0c0b1]/50 text-[10px] font-bold uppercase tracking-wide">
            Your role: {myRole}
          </span>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-[#ba1a1a] bg-[#ffdad6]/70 px-3 py-2 rounded-xl"
        >
          {error}
        </p>
      )}

      {/* Member Roster */}
      <ul className="space-y-2">
        {pod.memberIds.map((memberUid, index) => {
          const role = resolveMemberRole(pod, memberUid) || 'viewer';
          const profile = pod.memberProfiles?.[memberUid];
          const displayName =
            memberUid === currentUser.uid
              ? `${currentUser.displayName || profile?.displayName || 'You'} (You)`
              : profile?.displayName || `Explorer ${index + 1}`;
          const isTargetOwner = memberUid === pod.ownerId;
          const isBusy = busyUid === memberUid;

          return (
            <li
              key={memberUid}
              className="bg-white rounded-xl px-3 py-2.5 border border-[#e0c0b1]/30 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <UserAvatar
                    name={profile?.displayName || displayName}
                    photoURL={
                      memberUid === currentUser.uid
                        ? currentUser.photoURL
                        : profile?.photoURL
                    }
                    sizeClass="w-7 h-7"
                    textClass="text-[11px]"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#1d1b19] truncate">
                      {displayName}
                    </p>
                    <p className="text-[10px] text-[#8c7264] capitalize">
                      {role}
                      {role === 'owner'
                        ? ' · full control'
                        : role === 'editor'
                          ? ' · collaborate & polls'
                          : ' · view, suggest & vote'}
                    </p>
                  </div>
                </div>

                {isOwner && !isTargetOwner ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      aria-label={`Role for ${displayName}`}
                      disabled={isBusy}
                      value={role === 'editor' ? 'editor' : 'viewer'}
                      onChange={(e) => {
                        const next = e.target.value === 'editor' ? 'editor' : 'viewer';
                        void handleRoleSelect(memberUid, next);
                      }}
                      className="h-7 px-2 rounded-lg bg-[#f9f2ef] border border-[#e0c0b1]/50 text-[11px] font-semibold text-[#1d1b19] cursor-pointer"
                    >
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                    </select>
                    <button
                      type="button"
                      disabled={isBusy}
                      title="Transfer Pod ownership"
                      aria-label={`Transfer ownership to ${displayName}`}
                      onClick={() =>
                        setConfirmTransferUid(
                          confirmTransferUid === memberUid ? null : memberUid
                        )
                      }
                      className="w-7 h-7 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca] text-[#773300] inline-flex items-center justify-center cursor-pointer"
                    >
                      <Crown size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      title="Remove from Trip Pod"
                      aria-label={`Remove ${displayName}`}
                      onClick={() => {
                        void handleRemove(memberUid);
                      }}
                      className="w-7 h-7 rounded-full bg-[#f9f2ef] hover:bg-[#ffdad6] text-[#93000a] inline-flex items-center justify-center cursor-pointer"
                    >
                      <UserMinus size={13} />
                    </button>
                  </div>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-[#f9f2ef] text-[#773300] text-[10px] font-bold capitalize shrink-0">
                    {role}
                  </span>
                )}
              </div>

              {isOwner && confirmTransferUid === memberUid && (
                <div className="bg-[#fff3e6] border border-[#ff7a1a]/40 rounded-lg p-2.5 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#584236]">
                    Make <strong>{profile?.displayName || 'this member'}</strong> the
                    Pod owner? You will become an Editor.
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmTransferUid(null)}
                      className="px-2.5 py-1 rounded-full bg-white text-[#584236] font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        void handleTransfer(memberUid);
                      }}
                      className="px-2.5 py-1 rounded-full bg-[#9c4500] text-white font-semibold cursor-pointer"
                    >
                      Transfer
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* Owner Invitation Section */}
      {isOwner && (
        <div className="bg-white rounded-xl p-3.5 border border-[#e0c0b1]/45 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#773300]">
            <UserPlus size={14} />
            <span>Invite Collaborators (Private One-Time Link)</span>
          </div>

          <form onSubmit={handleCreateInvite} className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                aria-label="Invited collaborator role"
                value={inviteRole}
                onChange={(e) =>
                  setInviteRole(e.target.value === 'viewer' ? 'viewer' : 'editor')
                }
                className="h-9 px-2.5 rounded-lg bg-[#f9f2ef] text-xs font-semibold text-[#1d1b19] border border-[#e0c0b1]/45"
              >
                <option value="editor">Editor (polls, splits &amp; feed)</option>
                <option value="viewer">Viewer (view, suggest &amp; vote)</option>
              </select>
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="Optional email lock"
                maxLength={160}
                className="h-9 px-3 rounded-lg bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
            </div>
            <button
              type="submit"
              disabled={creatingInvite}
              className="spring-tap w-full h-9 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              {creatingInvite ? 'Generating secure invite...' : 'Generate Invite Code & Link'}
            </button>
          </form>

          {latestInviteCode && (
            <div className="rounded-xl bg-[#fff9ee] border border-[#d9a45f]/50 p-3 space-y-2">
              <p className="text-[11px] font-bold text-[#9c4500] flex items-center gap-1">
                <KeyRound size={12} />
                <span>One-time invite code (copy now — hashed in database)</span>
              </p>
              <code className="block text-[11px] font-mono bg-white px-2.5 py-1.5 rounded-lg border border-[#e0c0b1]/40 break-all text-[#1d1b19]">
                {latestInviteCode}
              </code>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void handleCopy('link');
                  }}
                  className="h-7 px-3 rounded-full bg-white hover:bg-[#ffdbca] text-[#773300] border border-[#e0c0b1]/55 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'link' ? <Check size={12} /> : <Link2 size={12} />}
                  <span>{copiedKey === 'link' ? 'Link Copied' : 'Copy Invite Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleCopy('code');
                  }}
                  className="h-7 px-3 rounded-full bg-white hover:bg-[#ffdbca] text-[#773300] border border-[#e0c0b1]/55 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'code' ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedKey === 'code' ? 'Code Copied' : 'Copy Code'}</span>
                </button>
              </div>
            </div>
          )}

          {invitations.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-semibold text-[#584236]">
                Issued Invitations ({invitations.length})
              </p>
              <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                {invitations.map((inv) => {
                  const effectiveStatus = resolveEffectiveInviteStatus(inv);
                  return (
                    <li
                      key={inv.id}
                      className="flex items-center justify-between gap-2 text-[11px] bg-[#f9f2ef] rounded-lg px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-[#1d1b19] capitalize">
                          {inv.role}
                        </span>
                        {inv.invitedEmailHint && (
                          <span className="text-[#584236]"> · {inv.invitedEmailHint}</span>
                        )}
                        <span className="text-[#8c7264] capitalize">
                          {' '}
                          · {effectiveStatus}
                        </span>
                      </div>
                      {effectiveStatus === 'active' && (
                        <button
                          type="button"
                          onClick={() => {
                            void handleRevokeInvite(inv.id);
                          }}
                          className="text-[10px] font-bold text-[#93000a] hover:underline cursor-pointer shrink-0"
                        >
                          Revoke
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Owner Delete Pod */}
      {isOwner && (
        <div className="pt-1 border-t border-[#e0c0b1]/40 flex items-center justify-between gap-2">
          {!confirmDeletePod ? (
            <button
              type="button"
              onClick={() => setConfirmDeletePod(true)}
              className="text-xs font-semibold text-[#93000a] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 size={13} />
              <span>Delete Trip Pod</span>
            </button>
          ) : (
            <div className="w-full bg-[#ffdad6]/60 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="text-[#93000a] font-medium">
                Delete this Pod? Your original itinerary stays saved.
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDeletePod(false)}
                  className="px-2.5 py-1 rounded-full bg-white text-[#584236] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingPod}
                  onClick={() => {
                    void handleDelete();
                  }}
                  className="px-3 py-1 rounded-full bg-[#ba1a1a] text-white font-semibold cursor-pointer"
                >
                  {deletingPod ? 'Deleting...' : 'Confirm'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
