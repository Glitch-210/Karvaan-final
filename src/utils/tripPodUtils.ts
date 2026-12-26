import type {
  FirestoreTribe,
  SavedItinerary,
  TripPodInvitation,
  TripPodInvitationStatus,
  TripPodMemberProfile,
  TripPodRole,
} from '../types/karvaan';
import { decodeFirestoreRestValue } from './checkinVerification';

export const MAX_POD_MEMBERS = 50;
export const DEFAULT_INVITE_TTL_HOURS = 72;
export const MIN_INVITE_TTL_HOURS = 1;
export const MAX_INVITE_TTL_HOURS = 24 * 30;
export const VALID_POD_ROLES: readonly TripPodRole[] = ['owner', 'editor', 'viewer'];
export const INVITABLE_POD_ROLES: readonly Exclude<TripPodRole, 'owner'>[] = [
  'editor',
  'viewer',
];

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const TOKEN_PATTERN = /^[a-zA-Z0-9_-]{16,128}$/;
const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/;

export function isValidFirestoreDocId(id: unknown): id is string {
  return typeof id === 'string' && ID_PATTERN.test(id);
}

export function sanitizePodDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `pod_${Date.now()}`;
}

export function buildDeterministicPodId(itineraryId: string): string {
  const clean = itineraryId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  const maxBody = 128 - 4;
  return `pod_${clean.slice(0, maxBody)}`;
}

export function findExistingPodForItinerary(
  tribes: readonly FirestoreTribe[],
  itineraryId: string
): FirestoreTribe | undefined {
  const cleanId = itineraryId.trim();
  if (!cleanId) return undefined;
  return tribes.find(
    (t) =>
      Boolean(t.isTripPod || t.id.startsWith('pod_')) &&
      t.itineraryId === cleanId
  );
}

export function buildTripDatesLabel(
  itin: Pick<SavedItinerary, 'startDate' | 'endDate' | 'daysCount'>
): string {
  if (itin.startDate && itin.endDate) {
    return itin.startDate === itin.endDate
      ? itin.startDate
      : `${itin.startDate} to ${itin.endDate}`;
  }
  if (itin.startDate) {
    return `Starts ${itin.startDate} · ${itin.daysCount}d`;
  }
  return `${Math.max(1, itin.daysCount || 1)}-day route`;
}

export type TripPodCreateDraftResult =
  | {
      ok: true;
      podId: string;
      pod: FirestoreTribe;
    }
  | {
      ok: false;
      error: string;
    };

export function buildTripPodCreateDraft(params: {
  itinerary: SavedItinerary;
  ownerUid: string;
  ownerName: string;
  ownerPhotoURL?: string;
}): TripPodCreateDraftResult {
  const { itinerary, ownerUid, ownerName, ownerPhotoURL } = params;
  const uid = ownerUid.trim();
  if (!uid || !isValidFirestoreDocId(uid)) {
    return { ok: false, error: 'You must be signed in to create a Trip Pod.' };
  }
  if (!itinerary || !isValidFirestoreDocId(itinerary.id)) {
    return { ok: false, error: 'Cannot create a Trip Pod without a valid itinerary ID.' };
  }
  if (
    itinerary.ownerId &&
    itinerary.ownerId !== 'guest' &&
    itinerary.ownerId !== uid
  ) {
    return {
      ok: false,
      error: 'Only the itinerary owner can convert this trip into a Trip Pod.',
    };
  }
  if (!itinerary.destinationId || !isValidFirestoreDocId(itinerary.destinationId)) {
    return { ok: false, error: 'Itinerary is missing a valid destinationId.' };
  }

  const podId = buildDeterministicPodId(itinerary.id);
  const displayName = (ownerName || 'Explorer').trim().slice(0, 80) || 'Explorer';
  const cleanTitle = (
    itinerary.title || `${itinerary.destinationName} Trip Pod`
  )
    .trim()
    .slice(0, 100);
  const datesLabel = buildTripDatesLabel(itinerary).slice(0, 80);
  const memberProfile: TripPodMemberProfile = {
    displayName,
    ...(ownerPhotoURL?.trim() ? { photoURL: ownerPhotoURL.trim().slice(0, 500) } : {}),
  };

  return {
    ok: true,
    podId,
    pod: {
      id: podId,
      name: cleanTitle,
      description: `${Math.max(1, itinerary.daysCount)}-day ${itinerary.budgetTier} trip in ${itinerary.destinationName}. Private invite-only Trip Pod.`,
      destinationId: itinerary.destinationId,
      destinationName: itinerary.destinationName.trim().slice(0, 100),
      datesLabel,
      itineraryId: itinerary.id,
      isTripPod: true,
      isPublic: false,
      ownerId: uid,
      memberIds: [uid],
      roles: { [uid]: 'owner' },
      memberProfiles: { [uid]: memberProfile },
      createdAtMillis: Date.now(),
      updatedAtMillis: Date.now(),
    },
  };
}

export function resolveMemberRole(
  pod: Pick<FirestoreTribe, 'ownerId' | 'memberIds' | 'roles' | 'isTripPod'>,
  uid: string
): TripPodRole | null {
  if (!uid || !Array.isArray(pod.memberIds) || !pod.memberIds.includes(uid)) {
    return null;
  }
  if (pod.ownerId === uid) {
    return 'owner';
  }
  const assigned = pod.roles?.[uid];
  if (assigned === 'editor' || assigned === 'viewer') {
    return assigned;
  }
  // Legacy open Tribes have no role map; existing members remain active collaborators.
  // Private Trip Pods default conservatively to 'viewer' if a role entry is absent.
  return pod.isTripPod ? 'viewer' : 'editor';
}

export function canManagePodMembers(
  pod: Pick<FirestoreTribe, 'ownerId' | 'memberIds' | 'roles' | 'isTripPod'>,
  uid: string
): boolean {
  return resolveMemberRole(pod, uid) === 'owner';
}

export function canInviteToPod(
  pod: Pick<FirestoreTribe, 'ownerId' | 'memberIds' | 'roles' | 'isTripPod'>,
  uid: string
): boolean {
  return resolveMemberRole(pod, uid) === 'owner';
}

export function canTransferPodOwnership(
  pod: Pick<FirestoreTribe, 'ownerId' | 'memberIds' | 'roles' | 'isTripPod'>,
  uid: string
): boolean {
  return resolveMemberRole(pod, uid) === 'owner';
}

export function canDeletePod(
  pod: Pick<FirestoreTribe, 'ownerId' | 'memberIds' | 'roles' | 'isTripPod'>,
  uid: string
): boolean {
  return resolveMemberRole(pod, uid) === 'owner';
}

export function canModifySharedItinerary(
  pod: Pick<FirestoreTribe, 'ownerId' | 'memberIds' | 'roles' | 'isTripPod'>,
  uid: string
): boolean {
  const role = resolveMemberRole(pod, uid);
  return role === 'owner' || role === 'editor';
}

export function canParticipateInCollaboration(
  pod: Pick<FirestoreTribe, 'ownerId' | 'memberIds' | 'roles' | 'isTripPod'>,
  uid: string
): boolean {
  const role = resolveMemberRole(pod, uid);
  return role === 'owner' || role === 'editor';
}

export function canParticipateInPollsAndSuggestions(
  pod: Pick<FirestoreTribe, 'ownerId' | 'memberIds' | 'roles' | 'isTripPod'>,
  uid: string
): boolean {
  return resolveMemberRole(pod, uid) !== null;
}

export function maskEmailHint(rawEmail?: string): string | undefined {
  const trimmed = (rawEmail || '').trim().toLowerCase();
  if (!trimmed || !trimmed.includes('@')) return undefined;
  const [local, domain] = trimmed.split('@');
  if (!local || !domain) return undefined;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`.slice(0, 80);
}

export function normalizeInviteEmail(rawEmail?: string): string | undefined {
  const trimmed = (rawEmail || '').trim().toLowerCase();
  if (!trimmed) return undefined;
  if (trimmed.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export function validateInviteCreationInput(input: {
  role?: unknown;
  expiresInHours?: unknown;
  invitedEmail?: unknown;
}):
  | {
      ok: true;
      role: Exclude<TripPodRole, 'owner'>;
      expiresInHours: number;
      invitedEmail?: string;
    }
  | { ok: false; error: string } {
  const role =
    input.role === 'editor' || input.role === 'viewer' ? input.role : null;
  if (!role) {
    return {
      ok: false,
      error: 'Invitation role must be either "editor" or "viewer".',
    };
  }

  let expiresInHours = DEFAULT_INVITE_TTL_HOURS;
  if (input.expiresInHours !== undefined && input.expiresInHours !== null && input.expiresInHours !== '') {
    const parsedHours = Number(input.expiresInHours);
    if (
      !Number.isFinite(parsedHours) ||
      parsedHours < MIN_INVITE_TTL_HOURS ||
      parsedHours > MAX_INVITE_TTL_HOURS
    ) {
      return {
        ok: false,
        error: `Invitation expiry must be between ${MIN_INVITE_TTL_HOURS} and ${MAX_INVITE_TTL_HOURS} hours.`,
      };
    }
    expiresInHours = Math.round(parsedHours);
  }

  let invitedEmail: string | undefined;
  if (typeof input.invitedEmail === 'string' && input.invitedEmail.trim()) {
    invitedEmail = normalizeInviteEmail(input.invitedEmail);
    if (!invitedEmail) {
      return { ok: false, error: 'Please provide a valid email address for the invite.' };
    }
  }

  return { ok: true, role, expiresInHours, invitedEmail };
}

export function buildInviteCode(podId: string, rawToken: string): string {
  return `${podId}.${rawToken}`;
}

export function parseInviteInput(input: {
  inviteCode?: unknown;
  podId?: unknown;
  token?: unknown;
}): { ok: true; podId: string; rawToken: string } | { ok: false; error: string } {
  if (typeof input.podId === 'string' && typeof input.token === 'string') {
    const podId = input.podId.trim();
    const rawToken = input.token.trim();
    if (isValidFirestoreDocId(podId) && TOKEN_PATTERN.test(rawToken)) {
      return { ok: true, podId, rawToken };
    }
  }

  const rawCode = typeof input.inviteCode === 'string' ? input.inviteCode.trim() : '';
  if (!rawCode) {
    return { ok: false, error: 'An invitation code is required.' };
  }

  // Support pasted URLs containing ?podId=...&invite=... or ?invite=podId.token
  if (rawCode.startsWith('http://') || rawCode.startsWith('https://')) {
    try {
      const parsed = new URL(rawCode);
      const qPod = parsed.searchParams.get('podId')?.trim() || '';
      const qToken = parsed.searchParams.get('invite')?.trim() || '';
      if (qPod && qToken && isValidFirestoreDocId(qPod) && TOKEN_PATTERN.test(qToken)) {
        return { ok: true, podId: qPod, rawToken: qToken };
      }
      if (qToken) {
        return parseInviteInput({ inviteCode: qToken });
      }
    } catch {
      return { ok: false, error: 'Invitation link is malformed.' };
    }
  }

  const dotIdx = rawCode.indexOf('.');
  if (dotIdx <= 0 || dotIdx === rawCode.length - 1) {
    return { ok: false, error: 'Invitation code format is invalid.' };
  }

  const podId = rawCode.slice(0, dotIdx).trim();
  const rawToken = rawCode.slice(dotIdx + 1).trim();
  if (!isValidFirestoreDocId(podId) || !TOKEN_PATTERN.test(rawToken)) {
    return { ok: false, error: 'Invitation code is invalid or corrupted.' };
  }

  return { ok: true, podId, rawToken };
}

export function resolveEffectiveInviteStatus(
  invite: Pick<TripPodInvitation, 'status' | 'expiresAtMillis'>,
  nowMs = Date.now()
): TripPodInvitationStatus {
  if (invite.status === 'revoked') return 'revoked';
  if (invite.status === 'accepted') return 'accepted';
  if (invite.status === 'expired' || invite.expiresAtMillis <= nowMs) return 'expired';
  return 'active';
}

export function evaluateInviteAcceptance(params: {
  pod: FirestoreTribe;
  invite: TripPodInvitation;
  recipientUid: string;
  recipientEmailHash?: string;
  nowMs?: number;
}):
  | {
      ok: true;
      assignedRole: Exclude<TripPodRole, 'owner'>;
    }
  | {
      ok: false;
      httpStatus: 400 | 403 | 409 | 410;
      code:
        | 'INVITE_REVOKED'
        | 'INVITE_EXPIRED'
        | 'INVITE_ALREADY_USED'
        | 'INVITE_MISMATCH'
        | 'ALREADY_MEMBER'
        | 'POD_FULL'
        | 'ROLE_INVALID';
      error: string;
    } {
  const nowMs = params.nowMs ?? Date.now();
  const { pod, invite, recipientUid, recipientEmailHash } = params;

  if (invite.podId !== pod.id || !SHA256_HEX_PATTERN.test(invite.id)) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVITE_MISMATCH',
      error: 'Invitation does not belong to this Trip Pod.',
    };
  }

  if (invite.role !== 'editor' && invite.role !== 'viewer') {
    return {
      ok: false,
      httpStatus: 400,
      code: 'ROLE_INVALID',
      error: 'Invitation carries an unsupported role.',
    };
  }

  if (invite.status === 'revoked') {
    return {
      ok: false,
      httpStatus: 410,
      code: 'INVITE_REVOKED',
      error: 'This invitation has been revoked by the Trip Pod owner.',
    };
  }

  if (invite.status === 'accepted') {
    return {
      ok: false,
      httpStatus: 409,
      code: 'INVITE_ALREADY_USED',
      error: 'This invitation has already been redeemed.',
    };
  }

  if (invite.status === 'expired' || invite.expiresAtMillis <= nowMs) {
    return {
      ok: false,
      httpStatus: 410,
      code: 'INVITE_EXPIRED',
      error: 'This invitation has expired. Ask the Trip Pod owner for a new invite.',
    };
  }

  if (
    invite.invitedEmailHash &&
    (!recipientEmailHash || recipientEmailHash !== invite.invitedEmailHash)
  ) {
    return {
      ok: false,
      httpStatus: 403,
      code: 'INVITE_MISMATCH',
      error: 'This invitation was issued for a different email account.',
    };
  }

  if (pod.memberIds.includes(recipientUid)) {
    return {
      ok: false,
      httpStatus: 409,
      code: 'ALREADY_MEMBER',
      error: 'You are already a member of this Trip Pod.',
    };
  }

  if (pod.memberIds.length >= MAX_POD_MEMBERS) {
    return {
      ok: false,
      httpStatus: 409,
      code: 'POD_FULL',
      error: `This Trip Pod has reached the maximum capacity of ${MAX_POD_MEMBERS} members.`,
    };
  }

  return { ok: true, assignedRole: invite.role };
}

export function applyMemberRoleChange(params: {
  pod: FirestoreTribe;
  actorUid: string;
  targetUid: string;
  nextRole: Exclude<TripPodRole, 'owner'>;
}):
  | { ok: true; nextRoles: Record<string, TripPodRole> }
  | { ok: false; error: string } {
  const { pod, actorUid, targetUid, nextRole } = params;
  if (!canManagePodMembers(pod, actorUid)) {
    return { ok: false, error: 'Only the Trip Pod owner can change member roles.' };
  }
  if (!pod.memberIds.includes(targetUid)) {
    return { ok: false, error: 'Target user is not a member of this Trip Pod.' };
  }
  if (targetUid === pod.ownerId) {
    return {
      ok: false,
      error: 'Use ownership transfer to change the owner role.',
    };
  }
  if (nextRole !== 'editor' && nextRole !== 'viewer') {
    return { ok: false, error: 'Role must be editor or viewer.' };
  }
  const nextRoles: Record<string, TripPodRole> = {
    ...(pod.roles || {}),
    [pod.ownerId]: 'owner',
    [targetUid]: nextRole,
  };
  return { ok: true, nextRoles };
}

export function applyRemoveMember(params: {
  pod: FirestoreTribe;
  actorUid: string;
  targetUid: string;
}):
  | {
      ok: true;
      nextMemberIds: string[];
      nextRoles: Record<string, TripPodRole>;
      nextMemberProfiles: Record<string, TripPodMemberProfile>;
    }
  | { ok: false; error: string } {
  const { pod, actorUid, targetUid } = params;
  if (!canManagePodMembers(pod, actorUid)) {
    return { ok: false, error: 'Only the Trip Pod owner can remove members.' };
  }
  if (targetUid === pod.ownerId) {
    return { ok: false, error: 'The Trip Pod owner cannot be removed.' };
  }
  if (!pod.memberIds.includes(targetUid)) {
    return { ok: false, error: 'User is not a member of this Trip Pod.' };
  }
  const nextMemberIds = pod.memberIds.filter((id) => id !== targetUid);
  const nextRoles: Record<string, TripPodRole> = { ...(pod.roles || {}) };
  delete nextRoles[targetUid];
  nextRoles[pod.ownerId] = 'owner';

  const nextMemberProfiles: Record<string, TripPodMemberProfile> = {
    ...(pod.memberProfiles || {}),
  };
  delete nextMemberProfiles[targetUid];

  return { ok: true, nextMemberIds, nextRoles, nextMemberProfiles };
}

export function applyTransferOwnership(params: {
  pod: FirestoreTribe;
  actorUid: string;
  newOwnerUid: string;
}):
  | {
      ok: true;
      nextOwnerId: string;
      nextRoles: Record<string, TripPodRole>;
    }
  | { ok: false; error: string } {
  const { pod, actorUid, newOwnerUid } = params;
  if (!canTransferPodOwnership(pod, actorUid)) {
    return { ok: false, error: 'Only the Trip Pod owner can transfer ownership.' };
  }
  if (!newOwnerUid || newOwnerUid === pod.ownerId) {
    return { ok: false, error: 'Choose a different current member as the new owner.' };
  }
  if (!pod.memberIds.includes(newOwnerUid)) {
    return {
      ok: false,
      error: 'Ownership can only be transferred to an existing Pod member.',
    };
  }
  const nextRoles: Record<string, TripPodRole> = {
    ...(pod.roles || {}),
    [pod.ownerId]: 'editor',
    [newOwnerUid]: 'owner',
  };
  return {
    ok: true,
    nextOwnerId: newOwnerUid,
    nextRoles,
  };
}

export function decodeFirestoreRestTribeDoc(
  docId: string,
  restJson: { fields?: Record<string, unknown>; updateTime?: string }
): { pod: FirestoreTribe; updateTime?: string } | null {
  const fields = restJson?.fields;
  if (!fields || typeof fields !== 'object') return null;

  const name = decodeFirestoreRestValue(fields.name);
  const ownerId = decodeFirestoreRestValue(fields.ownerId);
  const memberIdsRaw = decodeFirestoreRestValue(fields.memberIds);
  const isPublic = decodeFirestoreRestValue(fields.isPublic);
  if (typeof name !== 'string' || typeof ownerId !== 'string') {
    return null;
  }

  const description = String(decodeFirestoreRestValue(fields.description) ?? '');
  const destinationNameRaw = decodeFirestoreRestValue(fields.destinationName);
  const destinationIdRaw = decodeFirestoreRestValue(fields.destinationId);
  const itineraryIdRaw = decodeFirestoreRestValue(fields.itineraryId);
  const datesLabelRaw = decodeFirestoreRestValue(fields.datesLabel);
  const isTripPodRaw = decodeFirestoreRestValue(fields.isTripPod);
  const rolesRaw = decodeFirestoreRestValue(fields.roles);
  const profilesRaw = decodeFirestoreRestValue(fields.memberProfiles);
  const createdAtRaw = decodeFirestoreRestValue(fields.createdAt);
  const updatedAtRaw = decodeFirestoreRestValue(fields.updatedAt);

  const memberIds = Array.isArray(memberIdsRaw)
    ? memberIdsRaw.map((id) => String(id)).filter(Boolean)
    : [];

  let roles: Record<string, TripPodRole> | undefined;
  if (rolesRaw && typeof rolesRaw === 'object' && !Array.isArray(rolesRaw)) {
    roles = {};
    for (const [uid, role] of Object.entries(rolesRaw as Record<string, unknown>)) {
      if (role === 'owner' || role === 'editor' || role === 'viewer') {
        roles[uid] = role;
      }
    }
  }

  let memberProfiles: Record<string, TripPodMemberProfile> | undefined;
  if (profilesRaw && typeof profilesRaw === 'object' && !Array.isArray(profilesRaw)) {
    memberProfiles = {};
    for (const [uid, rawProfile] of Object.entries(
      profilesRaw as Record<string, unknown>
    )) {
      if (rawProfile && typeof rawProfile === 'object') {
        const p = rawProfile as Record<string, unknown>;
        const displayName = String(p.displayName || 'Explorer').slice(0, 80);
        const photoURL =
          typeof p.photoURL === 'string' && p.photoURL.trim()
            ? p.photoURL.trim().slice(0, 500)
            : undefined;
        memberProfiles[uid] = {
          displayName,
          ...(photoURL ? { photoURL } : {}),
        };
      }
    }
  }

  const createdAtMillis =
    typeof createdAtRaw === 'string' && Number.isFinite(Date.parse(createdAtRaw))
      ? Date.parse(createdAtRaw)
      : Date.now();
  const updatedAtMillis =
    typeof updatedAtRaw === 'string' && Number.isFinite(Date.parse(updatedAtRaw))
      ? Date.parse(updatedAtRaw)
      : undefined;

  return {
    updateTime: restJson.updateTime,
    pod: {
      id: docId,
      name,
      description,
      destinationName:
        typeof destinationNameRaw === 'string' && destinationNameRaw
          ? destinationNameRaw
          : undefined,
      destinationId:
        typeof destinationIdRaw === 'string' && destinationIdRaw
          ? destinationIdRaw
          : undefined,
      itineraryId:
        typeof itineraryIdRaw === 'string' && itineraryIdRaw
          ? itineraryIdRaw
          : undefined,
      datesLabel:
        typeof datesLabelRaw === 'string' && datesLabelRaw
          ? datesLabelRaw
          : undefined,
      isTripPod: Boolean(isTripPodRaw),
      isPublic: Boolean(isPublic),
      ownerId,
      memberIds,
      ...(roles ? { roles } : {}),
      ...(memberProfiles ? { memberProfiles } : {}),
      createdAtMillis,
      ...(updatedAtMillis ? { updatedAtMillis } : {}),
    },
  };
}

export function decodeFirestoreRestInvitationDoc(
  docId: string,
  restJson: { fields?: Record<string, unknown>; updateTime?: string }
): { invitation: TripPodInvitation; updateTime?: string } | null {
  const fields = restJson?.fields;
  if (!fields || typeof fields !== 'object') return null;

  const podId = decodeFirestoreRestValue(fields.podId);
  const role = decodeFirestoreRestValue(fields.role);
  const status = decodeFirestoreRestValue(fields.status);
  const createdBy = decodeFirestoreRestValue(fields.createdBy);
  const expiresAtRaw = decodeFirestoreRestValue(fields.expiresAt);
  const createdAtRaw = decodeFirestoreRestValue(fields.createdAt);

  if (
    typeof podId !== 'string' ||
    (role !== 'editor' && role !== 'viewer') ||
    (status !== 'active' &&
      status !== 'accepted' &&
      status !== 'revoked' &&
      status !== 'expired') ||
    typeof createdBy !== 'string' ||
    typeof expiresAtRaw !== 'string'
  ) {
    return null;
  }

  const expiresAtMillis = Date.parse(expiresAtRaw);
  if (!Number.isFinite(expiresAtMillis)) return null;

  const createdAtMillis =
    typeof createdAtRaw === 'string' && Number.isFinite(Date.parse(createdAtRaw))
      ? Date.parse(createdAtRaw)
      : Date.now();

  const createdByName = decodeFirestoreRestValue(fields.createdByName);
  const invitedEmailHint = decodeFirestoreRestValue(fields.invitedEmailHint);
  const invitedEmailHash = decodeFirestoreRestValue(fields.invitedEmailHash);
  const acceptedBy = decodeFirestoreRestValue(fields.acceptedBy);
  const acceptedAtRaw = decodeFirestoreRestValue(fields.acceptedAt);
  const revokedBy = decodeFirestoreRestValue(fields.revokedBy);
  const revokedAtRaw = decodeFirestoreRestValue(fields.revokedAt);

  return {
    updateTime: restJson.updateTime,
    invitation: {
      id: docId,
      podId,
      role,
      status,
      createdBy,
      ...(typeof createdByName === 'string' && createdByName
        ? { createdByName }
        : {}),
      ...(typeof invitedEmailHint === 'string' && invitedEmailHint
        ? { invitedEmailHint }
        : {}),
      ...(typeof invitedEmailHash === 'string' && invitedEmailHash
        ? { invitedEmailHash }
        : {}),
      createdAtMillis,
      expiresAtMillis,
      ...(typeof acceptedBy === 'string' && acceptedBy ? { acceptedBy } : {}),
      ...(typeof acceptedAtRaw === 'string' &&
      Number.isFinite(Date.parse(acceptedAtRaw))
        ? { acceptedAtMillis: Date.parse(acceptedAtRaw) }
        : {}),
      ...(typeof revokedBy === 'string' && revokedBy ? { revokedBy } : {}),
      ...(typeof revokedAtRaw === 'string' &&
      Number.isFinite(Date.parse(revokedAtRaw))
        ? { revokedAtMillis: Date.parse(revokedAtRaw) }
        : {}),
    },
  };
}
