import test from 'node:test';
import assert from 'node:assert/strict';
import type { FirestoreTribe, SavedItinerary, TripPodInvitation } from '../types/karvaan';
import {
  applyMemberRoleChange,
  applyRemoveMember,
  applyTransferOwnership,
  buildDeterministicPodId,
  buildInviteCode,
  buildTripPodCreateDraft,
  canDeletePod,
  canInviteToPod,
  canManagePodMembers,
  canModifySharedItinerary,
  canParticipateInCollaboration,
  canParticipateInPollsAndSuggestions,
  canTransferPodOwnership,
  decodeFirestoreRestInvitationDoc,
  decodeFirestoreRestTribeDoc,
  evaluateInviteAcceptance,
  findExistingPodForItinerary,
  MAX_POD_MEMBERS,
  parseInviteInput,
  resolveEffectiveInviteStatus,
  resolveMemberRole,
  validateInviteCreationInput,
} from './tripPodUtils';
import {
  generateInviteToken,
  hashEmailForInvite,
  hashInviteToken,
} from './tripPodServerCrypto';

function makeItinerary(overrides: Partial<SavedItinerary> = {}): SavedItinerary {
  return {
    id: 'itin_gokarna_1234',
    ownerId: 'user_owner_1',
    isPublic: false,
    destinationId: 'gokarna',
    destinationName: 'Gokarna',
    title: 'Gokarna Coastal Escape',
    subtitle: 'Slow Beaches & Cliff Trails',
    budgetTier: 'Balanced',
    daysCount: 3,
    budgetCap: 13500,
    startDate: '2026-11-10',
    endDate: '2026-11-12',
    days: [
      {
        dayNumber: 1,
        title: 'Beaches',
        stops: [
          {
            id: 'stop_1',
            placeId: 'gokarna_om_beach',
            time: '08:30 AM',
            title: 'Om Beach',
            tags: ['Nature'],
            lat: 14.5194,
            lng: 74.3227,
            cost: 0,
            duration: '2h',
            status: 'upcoming',
          },
        ],
      },
    ],
    preTripChecklist: [],
    isOfflineSaved: false,
    lastSyncedAt: 'Just now',
    syncError: false,
    updatedAtMillis: 1700000001000,
    ...overrides,
  };
}

test('buildTripPodCreateDraft creates a private Trip Pod linked to authoritative itinerary without duplicating days/stops', () => {
  const itin = makeItinerary();
  const res = buildTripPodCreateDraft({
    itinerary: itin,
    ownerUid: 'user_owner_1',
    ownerName: 'Aarav',
    ownerPhotoURL: 'https://example.com/a.jpg',
  });

  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.podId, buildDeterministicPodId(itin.id));
  assert.equal(res.pod.isTripPod, true);
  assert.equal(res.pod.isPublic, false);
  assert.equal(res.pod.itineraryId, itin.id);
  assert.equal(res.pod.destinationId, 'gokarna');
  assert.equal(res.pod.destinationName, 'Gokarna');
  assert.equal(res.pod.datesLabel, '2026-11-10 to 2026-11-12');
  assert.equal(res.pod.ownerId, 'user_owner_1');
  assert.deepEqual(res.pod.memberIds, ['user_owner_1']);
  assert.deepEqual(res.pod.roles, { user_owner_1: 'owner' });
  assert.equal((res.pod as unknown as Record<string, unknown>).days, undefined);
});

test('buildTripPodCreateDraft blocks unauthenticated users and non-owners from converting an itinerary', () => {
  const itin = makeItinerary({ ownerId: 'user_owner_1' });

  const unauth = buildTripPodCreateDraft({
    itinerary: itin,
    ownerUid: '',
    ownerName: 'Anon',
  });
  assert.equal(unauth.ok, false);

  const otherUser = buildTripPodCreateDraft({
    itinerary: itin,
    ownerUid: 'user_intruder_2',
    ownerName: 'Intruder',
  });
  assert.equal(otherUser.ok, false);
});

test('findExistingPodForItinerary prevents duplicate Pods per itinerary', () => {
  const itin = makeItinerary();
  const draft = buildTripPodCreateDraft({
    itinerary: itin,
    ownerUid: 'user_owner_1',
    ownerName: 'Aarav',
  });
  assert.equal(draft.ok, true);
  if (!draft.ok) return;

  const existing = findExistingPodForItinerary([draft.pod], itin.id);
  assert.equal(existing?.id, draft.podId);
  assert.equal(findExistingPodForItinerary([draft.pod], 'other_itin_id'), undefined);
});

test('role permissions enforce owner vs editor vs viewer vs non-member isolation', () => {
  const pod: FirestoreTribe = {
    id: 'pod_itin_1',
    name: 'Gokarna Pod',
    description: 'Private pod',
    isTripPod: true,
    isPublic: false,
    itineraryId: 'itin_1',
    ownerId: 'uid_owner',
    memberIds: ['uid_owner', 'uid_editor', 'uid_viewer'],
    roles: {
      uid_owner: 'owner',
      uid_editor: 'editor',
      uid_viewer: 'viewer',
      uid_stale_outsider: 'owner',
    },
    createdAtMillis: 1700000000000,
  };

  assert.equal(resolveMemberRole(pod, 'uid_owner'), 'owner');
  assert.equal(resolveMemberRole(pod, 'uid_editor'), 'editor');
  assert.equal(resolveMemberRole(pod, 'uid_viewer'), 'viewer');
  assert.equal(resolveMemberRole(pod, 'uid_stale_outsider'), null);

  assert.equal(canManagePodMembers(pod, 'uid_owner'), true);
  assert.equal(canInviteToPod(pod, 'uid_owner'), true);
  assert.equal(canTransferPodOwnership(pod, 'uid_owner'), true);
  assert.equal(canDeletePod(pod, 'uid_owner'), true);

  assert.equal(canManagePodMembers(pod, 'uid_editor'), false);
  assert.equal(canInviteToPod(pod, 'uid_editor'), false);
  assert.equal(canTransferPodOwnership(pod, 'uid_editor'), false);
  assert.equal(canDeletePod(pod, 'uid_editor'), false);
  assert.equal(canModifySharedItinerary(pod, 'uid_editor'), true);
  assert.equal(canParticipateInCollaboration(pod, 'uid_editor'), true);

  assert.equal(canModifySharedItinerary(pod, 'uid_viewer'), false);
  assert.equal(canParticipateInCollaboration(pod, 'uid_viewer'), false);
  assert.equal(canParticipateInPollsAndSuggestions(pod, 'uid_viewer'), true);
  assert.equal(canParticipateInPollsAndSuggestions(pod, 'uid_stale_outsider'), false);

  // Legacy open Tribes keep member collaboration without breaking existing behavior
  const legacyTribe: FirestoreTribe = {
    id: 'tribe_1',
    name: 'Legacy Tribe',
    description: 'Open tribe',
    ownerId: 'uid_owner',
    memberIds: ['uid_owner', 'uid_member'],
    isPublic: true,
    createdAtMillis: 1700000000000,
  };
  assert.equal(resolveMemberRole(legacyTribe, 'uid_member'), 'editor');
  assert.equal(canParticipateInCollaboration(legacyTribe, 'uid_member'), true);
});

test('owner member role change, member removal, and ownership transfer follow authorization rules', () => {
  const basePod: FirestoreTribe = {
    id: 'pod_1',
    name: 'Ziro Pod',
    description: 'Private',
    isTripPod: true,
    isPublic: false,
    itineraryId: 'itin_ziro',
    ownerId: 'uid_owner',
    memberIds: ['uid_owner', 'uid_friend'],
    roles: { uid_owner: 'owner', uid_friend: 'viewer' },
    memberProfiles: {
      uid_owner: { displayName: 'Owner' },
      uid_friend: { displayName: 'Friend' },
    },
    createdAtMillis: 1700000000000,
  };

  // Non-owner cannot change roles
  const badRole = applyMemberRoleChange({
    pod: basePod,
    actorUid: 'uid_friend',
    targetUid: 'uid_friend',
    nextRole: 'editor',
  });
  assert.equal(badRole.ok, false);

  // Owner promotes viewer to editor
  const promoted = applyMemberRoleChange({
    pod: basePod,
    actorUid: 'uid_owner',
    targetUid: 'uid_friend',
    nextRole: 'editor',
  });
  assert.equal(promoted.ok, true);
  if (promoted.ok) {
    assert.equal(promoted.nextRoles.uid_friend, 'editor');
  }

  // Owner cannot remove themselves
  const selfRemove = applyRemoveMember({
    pod: basePod,
    actorUid: 'uid_owner',
    targetUid: 'uid_owner',
  });
  assert.equal(selfRemove.ok, false);

  // Owner removes member cleanly
  const removed = applyRemoveMember({
    pod: basePod,
    actorUid: 'uid_owner',
    targetUid: 'uid_friend',
  });
  assert.equal(removed.ok, true);
  if (removed.ok) {
    assert.deepEqual(removed.nextMemberIds, ['uid_owner']);
    assert.equal(removed.nextRoles.uid_friend, undefined);
    assert.equal(removed.nextMemberProfiles.uid_friend, undefined);
  }

  // Ownership transfer demotes previous owner to editor
  const transferred = applyTransferOwnership({
    pod: basePod,
    actorUid: 'uid_owner',
    newOwnerUid: 'uid_friend',
  });
  assert.equal(transferred.ok, true);
  if (transferred.ok) {
    assert.equal(transferred.nextOwnerId, 'uid_friend');
    assert.equal(transferred.nextRoles.uid_friend, 'owner');
    assert.equal(transferred.nextRoles.uid_owner, 'editor');
  }
});

test('invitation tokens hash deterministically with SHA-256 and parse from codes or invite URLs', () => {
  const { rawToken: token, tokenHash } = generateInviteToken();
  assert.ok(token.length >= 32);
  const hash1 = hashInviteToken(token);
  const hash2 = hashInviteToken(token);
  assert.equal(hash1, tokenHash);
  assert.equal(hash1, hash2);
  assert.match(hash1, /^[a-f0-9]{64}$/);
  assert.notEqual(hash1, token);

  const code = buildInviteCode('pod_itin_gokarna_1234', token);
  const parsedFromCode = parseInviteInput({ inviteCode: code });
  assert.equal(parsedFromCode.ok, true);
  if (parsedFromCode.ok) {
    assert.equal(parsedFromCode.podId, 'pod_itin_gokarna_1234');
    assert.equal(parsedFromCode.rawToken, token);
  }

  const parsedFromUrl = parseInviteInput({
    inviteCode: `https://karvaan.example/tribes?podId=pod_itin_gokarna_1234&invite=${token}`,
  });
  assert.equal(parsedFromUrl.ok, true);
  if (parsedFromUrl.ok) {
    assert.equal(parsedFromUrl.podId, 'pod_itin_gokarna_1234');
    assert.equal(parsedFromUrl.rawToken, token);
  }

  const badValidation = validateInviteCreationInput({ role: 'owner' });
  assert.equal(badValidation.ok, false);
});

test('evaluateInviteAcceptance enforces expiry, revocation, single-use replay, email lock, and capacity', () => {
  const { tokenHash } = generateInviteToken();
  const now = 1700000000000;
  const pod: FirestoreTribe = {
    id: 'pod_gokarna',
    name: 'Gokarna Pod',
    description: 'Private',
    isTripPod: true,
    isPublic: false,
    itineraryId: 'itin_gokarna',
    ownerId: 'uid_owner',
    memberIds: ['uid_owner'],
    roles: { uid_owner: 'owner' },
    createdAtMillis: now - 5000,
  };

  const baseInvite: TripPodInvitation = {
    id: tokenHash,
    podId: 'pod_gokarna',
    role: 'editor',
    status: 'active',
    createdBy: 'uid_owner',
    createdAtMillis: now - 1000,
    expiresAtMillis: now + 60_000,
  };

  // Valid acceptance
  const valid = evaluateInviteAcceptance({
    pod,
    invite: baseInvite,
    recipientUid: 'uid_guest_2',
    nowMs: now,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.assignedRole, 'editor');
  }

  // Expired rejection
  const expired = evaluateInviteAcceptance({
    pod,
    invite: { ...baseInvite, expiresAtMillis: now - 1 },
    recipientUid: 'uid_guest_2',
    nowMs: now,
  });
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.code, 'INVITE_EXPIRED');
  assert.equal(
    resolveEffectiveInviteStatus({ status: 'active', expiresAtMillis: now - 1 }, now),
    'expired'
  );

  // Revoked rejection
  const revoked = evaluateInviteAcceptance({
    pod,
    invite: { ...baseInvite, status: 'revoked' },
    recipientUid: 'uid_guest_2',
    nowMs: now,
  });
  assert.equal(revoked.ok, false);
  if (!revoked.ok) assert.equal(revoked.code, 'INVITE_REVOKED');

  // Replay / already accepted rejection
  const replayed = evaluateInviteAcceptance({
    pod,
    invite: { ...baseInvite, status: 'accepted', acceptedBy: 'uid_other' },
    recipientUid: 'uid_guest_2',
    nowMs: now,
  });
  assert.equal(replayed.ok, false);
  if (!replayed.ok) assert.equal(replayed.code, 'INVITE_ALREADY_USED');

  // Email-locked invite rejects wrong email hash
  const emailHash = hashEmailForInvite('friend@example.com');
  const wrongEmail = evaluateInviteAcceptance({
    pod,
    invite: { ...baseInvite, invitedEmailHash: emailHash },
    recipientUid: 'uid_guest_2',
    recipientEmailHash: hashEmailForInvite('someoneelse@example.com'),
    nowMs: now,
  });
  assert.equal(wrongEmail.ok, false);
  if (!wrongEmail.ok) assert.equal(wrongEmail.code, 'INVITE_MISMATCH');

  // Pod capacity limit enforcement
  const fullMembers = Array.from({ length: MAX_POD_MEMBERS }, (_, i) => `uid_${i}`);
  fullMembers[0] = 'uid_owner';
  const fullPod: FirestoreTribe = { ...pod, memberIds: fullMembers };
  const overCap = evaluateInviteAcceptance({
    pod: fullPod,
    invite: baseInvite,
    recipientUid: 'uid_new_51',
    nowMs: now,
  });
  assert.equal(overCap.ok, false);
  if (!overCap.ok) assert.equal(overCap.code, 'POD_FULL');
});

test('Firestore REST decoders accurately decode Trip Pod and Invitation documents', () => {
  const { tokenHash } = generateInviteToken();
  const decodedPod = decodeFirestoreRestTribeDoc('pod_itin_1', {
    updateTime: '2026-11-01T10:00:00Z',
    fields: {
      name: { stringValue: 'Kerala Pod' },
      description: { stringValue: 'Backwaters' },
      destinationId: { stringValue: 'kerala' },
      destinationName: { stringValue: 'Kerala' },
      itineraryId: { stringValue: 'itin_1' },
      datesLabel: { stringValue: '2026-12-01 to 2026-12-04' },
      isTripPod: { booleanValue: true },
      isPublic: { booleanValue: false },
      ownerId: { stringValue: 'uid_owner' },
      memberIds: {
        arrayValue: {
          values: [{ stringValue: 'uid_owner' }, { stringValue: 'uid_editor' }],
        },
      },
      roles: {
        mapValue: {
          fields: {
            uid_owner: { stringValue: 'owner' },
            uid_editor: { stringValue: 'editor' },
          },
        },
      },
      createdAt: { timestampValue: '2026-11-01T09:00:00Z' },
    },
  });

  assert.ok(decodedPod);
  assert.equal(decodedPod.pod.isTripPod, true);
  assert.equal(decodedPod.pod.isPublic, false);
  assert.equal(decodedPod.pod.roles?.uid_editor, 'editor');

  const decodedInv = decodeFirestoreRestInvitationDoc(tokenHash, {
    fields: {
      podId: { stringValue: 'pod_itin_1' },
      role: { stringValue: 'viewer' },
      status: { stringValue: 'active' },
      createdBy: { stringValue: 'uid_owner' },
      createdAt: { timestampValue: '2026-11-01T09:00:00Z' },
      expiresAt: { timestampValue: '2026-11-04T09:00:00Z' },
    },
  });

  assert.ok(decodedInv);
  assert.equal(decodedInv.invitation.role, 'viewer');
  assert.equal(decodedInv.invitation.status, 'active');
  assert.equal(decodedInv.invitation.podId, 'pod_itin_1');
});
