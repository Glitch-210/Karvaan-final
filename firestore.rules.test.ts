import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test, { after, before, beforeEach } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';

const PROJECT_ID = 'demo-karvaan-rules-test';
const OWNER_UID = 'owner_alice';
const INVITED_UID = 'member_bob';
const OUTSIDER_UID = 'outsider_charlie';
const VIEWER_UID = 'viewer_dana';
const ITINERARY_ID = 'itin_gokarna_1';
const POD_ID = `pod_${ITINERARY_ID}`;
const INVITED_EMAIL = 'bob@example.com';

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value.trim().toLowerCase()).digest('hex');
}

const VALID_TOKEN_HASH = sha256Hex('secret-pod-invite-token-123456');
const INVITED_EMAIL_HASH = sha256Hex(INVITED_EMAIL);
const FUTURE_EXPIRY = firebase.firestore.Timestamp.fromMillis(
  Date.now() + 24 * 60 * 60 * 1000
);

function buildItineraryPayload(ownerId: string, nowTs: unknown) {
  return {
    ownerId,
    destinationId: 'gokarna',
    destinationName: 'Gokarna',
    title: 'Gokarna · 2 Days',
    daysCount: 2,
    budgetTier: 'Balanced',
    budgetCap: 3500,
    subtitle: 'Coastal Cliff Route',
    days: [
      {
        dayNumber: 1,
        title: 'Day 1',
        stops: [
          {
            id: 'stop_1',
            time: '09:00 AM',
            title: 'Om Beach',
            duration: '2h',
            cost: 0,
            tags: ['Nature'],
            completed: false,
            lat: 14.5194,
            lng: 74.323,
            placeId: 'osm_om_beach',
          },
        ],
      },
      {
        dayNumber: 2,
        title: 'Day 2',
        stops: [],
      },
    ],
    preTripChecklist: [],
    isOfflineSaved: false,
    isPublic: false,
    createdAt: nowTs,
    updatedAt: nowTs,
  };
}

function buildPodPayload(ownerId: string, nowTs: unknown, overrides?: Record<string, unknown>) {
  return {
    name: 'Gokarna Trip Pod',
    description: 'Private Trip Pod for Gokarna',
    destinationId: 'gokarna',
    destinationName: 'Gokarna',
    itineraryId: ITINERARY_ID,
    datesLabel: '2-day route',
    isTripPod: true,
    isPublic: false,
    ownerId,
    memberIds: [ownerId],
    roles: { [ownerId]: 'owner' },
    memberProfiles: { [ownerId]: { displayName: 'Alice' } },
    createdAt: nowTs,
    updatedAt: nowTs,
    ...overrides,
  };
}

let testEnv: RulesTestEnvironment;

before(async () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1',
      port: Number(process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1]) || 8080,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

test('DENY: non-owner cannot create tribes/pod_{X} for another user itinerary or spoof pod_ prefix', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = firebase.firestore.Timestamp.fromMillis(Date.now() - 60_000);
    await db.doc(`itineraries/${ITINERARY_ID}`).set(buildItineraryPayload(OWNER_UID, ts));
  });

  const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID).firestore();
  const serverTs = firebase.firestore.FieldValue.serverTimestamp();

  // Attempt 1: Non-owner creates Trip Pod pointing to Alice's itinerary
  await assertFails(
    outsiderDb
      .doc(`tribes/${POD_ID}`)
      .set(buildPodPayload(OUTSIDER_UID, serverTs))
  );

  // Attempt 2: Non-owner tries to squat on pod_{X} disguised as a normal public tribe
  await assertFails(
    outsiderDb.doc(`tribes/${POD_ID}`).set({
      name: 'Squatted Tribe',
      description: 'Not a pod',
      ownerId: OUTSIDER_UID,
      memberIds: [OUTSIDER_UID],
      isPublic: true,
      isTripPod: false,
      createdAt: serverTs,
      updatedAt: serverTs,
    })
  );
});

test('DENY: non-member cannot self-join a pod_ tribe without a valid invitation', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = firebase.firestore.Timestamp.fromMillis(Date.now() - 60_000);
    await db.doc(`itineraries/${ITINERARY_ID}`).set(buildItineraryPayload(OWNER_UID, ts));
    await db.doc(`tribes/${POD_ID}`).set(buildPodPayload(OWNER_UID, ts));
  });

  const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID).firestore();

  // Attempt self-join via public tribe Action 5
  await assertFails(
    outsiderDb.doc(`tribes/${POD_ID}`).update({
      memberIds: firebase.firestore.FieldValue.arrayUnion(OUTSIDER_UID),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    })
  );

  // Attempt invite acceptance with fabricated invite ID
  const fakeHash = sha256Hex('non-existent-token');
  await assertFails(
    outsiderDb.doc(`tribes/${POD_ID}`).update({
      memberIds: firebase.firestore.FieldValue.arrayUnion(OUTSIDER_UID),
      [`roles.${OUTSIDER_UID}`]: 'editor',
      lastInviteId: fakeHash,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    })
  );
});

test('DENY: email-locked pod invitation cannot be accepted by a different user email', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = firebase.firestore.Timestamp.fromMillis(Date.now() - 60_000);
    await db.doc(`itineraries/${ITINERARY_ID}`).set(buildItineraryPayload(OWNER_UID, ts));
    await db.doc(`tribes/${POD_ID}`).set(buildPodPayload(OWNER_UID, ts));
    await db.doc(`tribes/${POD_ID}/invitations/${VALID_TOKEN_HASH}`).set({
      podId: POD_ID,
      role: 'editor',
      status: 'active',
      createdBy: OWNER_UID,
      invitedEmailHash: INVITED_EMAIL_HASH,
      expiresAt: FUTURE_EXPIRY,
      createdAt: ts,
      updatedAt: ts,
    });
  });

  const wrongEmailDb = testEnv
    .authenticatedContext(OUTSIDER_UID, {
      email: 'charlie@example.com',
      email_verified: true,
    })
    .firestore();

  const batch = wrongEmailDb.batch();
  const serverTs = firebase.firestore.FieldValue.serverTimestamp();
  batch.update(wrongEmailDb.doc(`tribes/${POD_ID}/invitations/${VALID_TOKEN_HASH}`), {
    status: 'accepted',
    acceptedBy: OUTSIDER_UID,
    acceptedAt: serverTs,
    updatedAt: serverTs,
  });
  batch.update(wrongEmailDb.doc(`tribes/${POD_ID}`), {
    memberIds: firebase.firestore.FieldValue.arrayUnion(OUTSIDER_UID),
    [`roles.${OUTSIDER_UID}`]: 'editor',
    [`memberProfiles.${OUTSIDER_UID}`]: { displayName: 'Charlie' },
    lastInviteId: VALID_TOKEN_HASH,
    updatedAt: serverTs,
  });
  await assertFails(batch.commit());
});

test('DENY: isLinkedPodMember rejects reading itinerary when pod owner mismatches itinerary owner', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = firebase.firestore.Timestamp.fromMillis(Date.now() - 60_000);
    await db.doc(`itineraries/${ITINERARY_ID}`).set(buildItineraryPayload(OWNER_UID, ts));
    await db.doc(`tribes/${POD_ID}`).set(
      buildPodPayload(OUTSIDER_UID, ts, {
        memberIds: [OUTSIDER_UID, INVITED_UID],
        roles: { [OUTSIDER_UID]: 'owner', [INVITED_UID]: 'editor' },
      })
    );
  });

  const memberDb = testEnv.authenticatedContext(INVITED_UID).firestore();
  await assertFails(memberDb.doc(`itineraries/${ITINERARY_ID}`).get());
});

test('DENY: removed member immediately loses read access to itinerary, pod, suggestions, and activity', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = firebase.firestore.Timestamp.fromMillis(Date.now() - 60_000);
    await db.doc(`itineraries/${ITINERARY_ID}`).set(buildItineraryPayload(OWNER_UID, ts));
    await db.doc(`tribes/${POD_ID}`).set(
      buildPodPayload(OWNER_UID, ts, {
        memberIds: [OWNER_UID, INVITED_UID],
        roles: { [OWNER_UID]: 'owner', [INVITED_UID]: 'editor' },
        memberProfiles: {
          [OWNER_UID]: { displayName: 'Alice' },
          [INVITED_UID]: { displayName: 'Bob' },
        },
      })
    );
    await db.doc(`tribes/${POD_ID}/suggestions/sug_1`).set({
      podId: POD_ID,
      itineraryId: ITINERARY_ID,
      kind: 'add_stop',
      status: 'pending',
      authorId: INVITED_UID,
      authorName: 'Bob',
      authorRole: 'editor',
      targetDayNumber: 1,
      explanation: 'Sunrise stop',
      votesByUser: {},
      createdAt: ts,
      updatedAt: ts,
    });
    await db.doc(`tribes/${POD_ID}/activity/act_1`).set({
      podId: POD_ID,
      actorId: INVITED_UID,
      actorName: 'Bob',
      actionType: 'member_joined',
      summary: 'Bob joined',
      createdAt: ts,
    });
  });

  const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
  const removedDb = testEnv.authenticatedContext(INVITED_UID).firestore();

  // Confirm member can read before removal
  await assertSucceeds(removedDb.doc(`itineraries/${ITINERARY_ID}`).get());

  // Owner removes member via Action 3
  await assertSucceeds(
    ownerDb.doc(`tribes/${POD_ID}`).update({
      memberIds: firebase.firestore.FieldValue.arrayRemove(INVITED_UID),
      [`roles.${INVITED_UID}`]: firebase.firestore.FieldValue.delete(),
      [`memberProfiles.${INVITED_UID}`]: firebase.firestore.FieldValue.delete(),
      lastUpdatedMemberUid: INVITED_UID,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    })
  );

  // Immediately after removal, all reads must be denied
  await assertFails(removedDb.doc(`itineraries/${ITINERARY_ID}`).get());
  await assertFails(removedDb.doc(`tribes/${POD_ID}`).get());
  await assertFails(removedDb.doc(`tribes/${POD_ID}/suggestions/sug_1`).get());
  await assertFails(removedDb.doc(`tribes/${POD_ID}/activity/act_1`).get());
});

test('DENY: viewer cannot approve or apply a suggestion', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = firebase.firestore.Timestamp.fromMillis(Date.now() - 60_000);
    await db.doc(`itineraries/${ITINERARY_ID}`).set(buildItineraryPayload(OWNER_UID, ts));
    await db.doc(`tribes/${POD_ID}`).set(
      buildPodPayload(OWNER_UID, ts, {
        memberIds: [OWNER_UID, VIEWER_UID],
        roles: { [OWNER_UID]: 'owner', [VIEWER_UID]: 'viewer' },
      })
    );
    await db.doc(`tribes/${POD_ID}/suggestions/sug_approved`).set({
      podId: POD_ID,
      itineraryId: ITINERARY_ID,
      kind: 'add_stop',
      status: 'approved',
      authorId: VIEWER_UID,
      authorName: 'Dana',
      authorRole: 'viewer',
      targetDayNumber: 1,
      explanation: 'Add lighthouse',
      votesByUser: {},
      createdAt: ts,
      updatedAt: ts,
    });
  });

  const viewerDb = testEnv.authenticatedContext(VIEWER_UID).firestore();
  const serverTs = firebase.firestore.FieldValue.serverTimestamp();

  // Attempt 1: Viewer tries to apply suggestion status alone
  await assertFails(
    viewerDb.doc(`tribes/${POD_ID}/suggestions/sug_approved`).update({
      status: 'applied',
      appliedBy: VIEWER_UID,
      appliedAt: serverTs,
      updatedAt: serverTs,
    })
  );

  // Attempt 2: Viewer tries atomic batch apply (suggestion + itinerary update)
  const batch = viewerDb.batch();
  batch.update(viewerDb.doc(`tribes/${POD_ID}/suggestions/sug_approved`), {
    status: 'applied',
    appliedBy: VIEWER_UID,
    appliedAt: serverTs,
    updatedAt: serverTs,
  });
  batch.update(viewerDb.doc(`itineraries/${ITINERARY_ID}`), {
    updatedAt: serverTs,
  });
  await assertFails(batch.commit());
});

test('ALLOW: itinerary owner can create pod_{X}, invite, approve, and apply suggestions', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = firebase.firestore.Timestamp.fromMillis(Date.now() - 60_000);
    await db.doc(`itineraries/${ITINERARY_ID}`).set(buildItineraryPayload(OWNER_UID, ts));
  });

  const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
  const serverTs = firebase.firestore.FieldValue.serverTimestamp();

  // Owner creates Trip Pod
  await assertSucceeds(
    ownerDb.doc(`tribes/${POD_ID}`).set(buildPodPayload(OWNER_UID, serverTs))
  );

  // Owner creates email-locked hashed invitation
  await assertSucceeds(
    ownerDb.doc(`tribes/${POD_ID}/invitations/${VALID_TOKEN_HASH}`).set({
      podId: POD_ID,
      role: 'editor',
      status: 'active',
      createdBy: OWNER_UID,
      invitedEmailHash: INVITED_EMAIL_HASH,
      expiresAt: FUTURE_EXPIRY,
      createdAt: serverTs,
      updatedAt: serverTs,
    })
  );

  // Owner creates pending suggestion, approves it, then atomically applies it
  await assertSucceeds(
    ownerDb.doc(`tribes/${POD_ID}/suggestions/sug_owner`).set({
      podId: POD_ID,
      itineraryId: ITINERARY_ID,
      kind: 'add_stop',
      status: 'pending',
      authorId: OWNER_UID,
      authorName: 'Alice',
      authorRole: 'owner',
      targetDayNumber: 1,
      explanation: 'Add Kudle Beach sunset',
      votesByUser: {},
      createdAt: serverTs,
      updatedAt: serverTs,
    })
  );

  await assertSucceeds(
    ownerDb.doc(`tribes/${POD_ID}/suggestions/sug_owner`).update({
      status: 'approved',
      reviewedBy: OWNER_UID,
      reviewedByName: 'Alice',
      reviewedAt: serverTs,
      updatedAt: serverTs,
    })
  );

  const applyBatch = ownerDb.batch();
  applyBatch.update(ownerDb.doc(`tribes/${POD_ID}/suggestions/sug_owner`), {
    status: 'applied',
    appliedBy: OWNER_UID,
    appliedAt: serverTs,
    updatedAt: serverTs,
  });
  applyBatch.update(ownerDb.doc(`itineraries/${ITINERARY_ID}`), {
    updatedAt: serverTs,
  });
  await assertSucceeds(applyBatch.commit());
});

test('ALLOW: invited user with valid matching email invitation can join pod, read itinerary, and suggest stop', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = firebase.firestore.Timestamp.fromMillis(Date.now() - 60_000);
    await db.doc(`itineraries/${ITINERARY_ID}`).set(buildItineraryPayload(OWNER_UID, ts));
    await db.doc(`tribes/${POD_ID}`).set(buildPodPayload(OWNER_UID, ts));
    await db.doc(`tribes/${POD_ID}/invitations/${VALID_TOKEN_HASH}`).set({
      podId: POD_ID,
      role: 'editor',
      status: 'active',
      createdBy: OWNER_UID,
      invitedEmailHash: INVITED_EMAIL_HASH,
      expiresAt: FUTURE_EXPIRY,
      createdAt: ts,
      updatedAt: ts,
    });
  });

  const bobDb = testEnv
    .authenticatedContext(INVITED_UID, {
      email: INVITED_EMAIL,
      email_verified: true,
    })
    .firestore();
  const serverTs = firebase.firestore.FieldValue.serverTimestamp();

  // Atomic invite acceptance batch (mirrors POST /api/pods/invitations/accept)
  const acceptBatch = bobDb.batch();
  acceptBatch.update(bobDb.doc(`tribes/${POD_ID}/invitations/${VALID_TOKEN_HASH}`), {
    status: 'accepted',
    acceptedBy: INVITED_UID,
    acceptedAt: serverTs,
    updatedAt: serverTs,
  });
  acceptBatch.update(bobDb.doc(`tribes/${POD_ID}`), {
    memberIds: firebase.firestore.FieldValue.arrayUnion(INVITED_UID),
    [`roles.${INVITED_UID}`]: 'editor',
    [`memberProfiles.${INVITED_UID}`]: { displayName: 'Bob' },
    lastInviteId: VALID_TOKEN_HASH,
    updatedAt: serverTs,
  });
  acceptBatch.set(bobDb.doc(`tribes/${POD_ID}/activity/act_bob_join`), {
    podId: POD_ID,
    actorId: INVITED_UID,
    actorName: 'Bob',
    actionType: 'member_joined',
    summary: 'Bob joined the Trip Pod as editor',
    createdAt: serverTs,
  });
  await assertSucceeds(acceptBatch.commit());

  // Now Bob can read the private Pod, read the linked private itinerary, and suggest a stop
  await assertSucceeds(bobDb.doc(`tribes/${POD_ID}`).get());
  await assertSucceeds(bobDb.doc(`itineraries/${ITINERARY_ID}`).get());
  await assertSucceeds(
    bobDb.doc(`tribes/${POD_ID}/suggestions/sug_bob`).set({
      podId: POD_ID,
      itineraryId: ITINERARY_ID,
      kind: 'add_stop',
      status: 'pending',
      authorId: INVITED_UID,
      authorName: 'Bob',
      authorRole: 'editor',
      targetDayNumber: 2,
      placeId: 'osm_half_moon',
      placeName: 'Half Moon Beach',
      explanation: 'Great morning hike',
      votesByUser: {},
      createdAt: serverTs,
      updatedAt: serverTs,
    })
  );
});

test('PRIVACY: non-members cannot read public tribe member roster; joined members can', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = firebase.firestore.Timestamp.fromMillis(Date.now() - 60_000);
    await db.doc('tribes/tribe_public_1').set({
      name: 'Coastal Explorers',
      description: 'Exploring Konkan coast',
      groupLink: 'https://chat.whatsapp.com/testinvite123',
      ownerId: OWNER_UID,
      memberIds: [OWNER_UID],
      isPublic: true,
      createdAt: ts,
      updatedAt: ts,
    });
    await db.doc(`tribes/tribe_public_1/members/${OWNER_UID}`).set({
      uid: OWNER_UID,
      displayName: 'Alice',
      joinedAt: ts,
    });
  });

  const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID).firestore();
  const serverTs = firebase.firestore.FieldValue.serverTimestamp();

  // Outsider can read public tribe root metadata, but CANNOT read members subcollection
  await assertSucceeds(outsiderDb.doc('tribes/tribe_public_1').get());
  await assertFails(outsiderDb.collection('tribes/tribe_public_1/members').get());

  // Outsider joins public tribe atomically with their own member profile doc
  const joinBatch = outsiderDb.batch();
  joinBatch.update(outsiderDb.doc('tribes/tribe_public_1'), {
    memberIds: firebase.firestore.FieldValue.arrayUnion(OUTSIDER_UID),
    updatedAt: serverTs,
  });
  joinBatch.set(outsiderDb.doc(`tribes/tribe_public_1/members/${OUTSIDER_UID}`), {
    uid: OUTSIDER_UID,
    displayName: 'Charlie',
    joinedAt: serverTs,
  });
  await assertSucceeds(joinBatch.commit());

  // Now Charlie can read members subcollection
  await assertSucceeds(outsiderDb.collection('tribes/tribe_public_1/members').get());
});

test('PRIVACY & AUTHZ: buddyRequests, meetup attendees, and notifications enforce isolation', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = firebase.firestore.Timestamp.fromMillis(Date.now() - 60_000);
    await db.doc('buddyListings/listing_alice').set({
      uid: OWNER_UID,
      displayName: 'Alice',
      archetype: 'Slow Wanderer',
      blendedScores: [60, 40, 85, 50, 70],
      destinationName: 'Hampi',
      datesLabel: 'Oct 14–18',
      travelPace: 'Slow',
      vibeNote: 'Sunrise boulders and quiet cafes.',
      status: 'open',
      createdAt: ts,
      updatedAt: ts,
    });
    await db.doc('meetups/meetup_1').set({
      hostId: OWNER_UID,
      hostName: 'Alice',
      title: 'Sunset Chai at Matanga',
      description: 'Casual sunset meetup',
      destinationName: 'Hampi',
      spotName: 'Matanga Hill Base',
      dateTimeLabel: 'Tomorrow, 5:15 PM',
      category: 'Nature',
      maxAttendees: 2,
      attendeeIds: [OWNER_UID],
      status: 'open',
      createdAt: ts,
      updatedAt: ts,
    });
    await db.doc(`meetups/meetup_1/attendees/${OWNER_UID}`).set({
      uid: OWNER_UID,
      displayName: 'Alice',
      joinedAt: ts,
    });
  });

  const bobDb = testEnv.authenticatedContext(INVITED_UID).firestore();
  const charlieDb = testEnv.authenticatedContext(OUTSIDER_UID).firestore();
  const aliceDb = testEnv.authenticatedContext(OWNER_UID).firestore();
  const serverTs = firebase.firestore.FieldValue.serverTimestamp();

  // Bob sends Buddy Request to Alice + notification; Charlie cannot read Bob's request or Alice's notification
  await assertSucceeds(
    bobDb.doc('buddyRequests/req_1').set({
      listingId: 'listing_alice',
      fromUid: INVITED_UID,
      fromName: 'Bob',
      fromArchetype: 'Culture Cartographer',
      toUid: OWNER_UID,
      toName: 'Alice',
      destinationName: 'Hampi',
      message: 'Would love to explore ruins together!',
      status: 'pending',
      createdAt: serverTs,
      updatedAt: serverTs,
    })
  );
  await assertSucceeds(
    bobDb.doc('notifications/notif_1').set({
      recipientUid: OWNER_UID,
      actorUid: INVITED_UID,
      actorName: 'Bob',
      type: 'buddy_request',
      title: 'New Buddy Request',
      body: 'Bob wants to connect for Hampi.',
      targetTab: 'buddies',
      relatedId: 'req_1',
      read: false,
      createdAt: serverTs,
    })
  );
  await assertFails(charlieDb.doc('buddyRequests/req_1').get());
  await assertFails(charlieDb.doc('notifications/notif_1').get());
  await assertSucceeds(aliceDb.doc('notifications/notif_1').update({ read: true }));

  // Meetup attendee roster hidden until RSVP; RSVP hits maxAttendees -> 'full', then Charlie is blocked
  await assertFails(charlieDb.collection('meetups/meetup_1/attendees').get());
  const rsvpBatch = bobDb.batch();
  rsvpBatch.update(bobDb.doc('meetups/meetup_1'), {
    attendeeIds: firebase.firestore.FieldValue.arrayUnion(INVITED_UID),
    status: 'full',
    updatedAt: serverTs,
  });
  rsvpBatch.set(bobDb.doc(`meetups/meetup_1/attendees/${INVITED_UID}`), {
    uid: INVITED_UID,
    displayName: 'Bob',
    joinedAt: serverTs,
  });
  await assertSucceeds(rsvpBatch.commit());
  await assertSucceeds(bobDb.collection('meetups/meetup_1/attendees').get());
  await assertFails(
    charlieDb.doc('meetups/meetup_1').update({
      attendeeIds: firebase.firestore.FieldValue.arrayUnion(OUTSIDER_UID),
      status: 'full',
      updatedAt: serverTs,
    })
  );
});

