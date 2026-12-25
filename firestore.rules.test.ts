/**
 * Karvaan Firestore Security Rules Verification Matrix (Phase 0)
 * Documents expected ALLOW / PERMISSION_DENIED outcomes for the Dirty Dozen
 * adversarial vectors against firestore.rules.
 */

export interface RuleAssertionCase {
  id: number;
  name: string;
  actorUid: string | null;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: RuleAssertionCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on private user profile',
    actorUid: null,
    operation: 'get',
    path: '/users/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-user PII snooping on /users',
    actorUid: 'userB',
    operation: 'get',
    path: '/users/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow privilege field injection (isAdmin) on /users/{uid}',
    actorUid: 'userA',
    operation: 'create',
    path: '/users/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-user savedDestinations spoofing',
    actorUid: 'userB',
    operation: 'create',
    path: '/savedDestinations/userA_hampi',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Mismatched savedDestinations document key',
    actorUid: 'userB',
    operation: 'create',
    path: '/savedDestinations/custom_key',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Read private itinerary owned by another user',
    actorUid: 'userB',
    operation: 'get',
    path: '/itineraries/privateItinA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Modify public itinerary owned by another user',
    actorUid: 'userB',
    operation: 'update',
    path: '/itineraries/publicItinA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Reassign itinerary ownerId on update',
    actorUid: 'userA',
    operation: 'update',
    path: '/itineraries/privateItinA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client-forged createdAt timestamp on itinerary create',
    actorUid: 'userA',
    operation: 'create',
    path: '/itineraries/forgedTime',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Non-member listing or posting inside tribe posts subcollection',
    actorUid: 'outsiderC',
    operation: 'create',
    path: '/tribes/tribeA/posts/post1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Tribe member impersonating another authorId in post',
    actorUid: 'memberB',
    operation: 'create',
    path: '/tribes/tribeA/posts/post2',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Adding/removing a third-party UID in tribe memberIds',
    actorUid: 'memberB',
    operation: 'update',
    path: '/tribes/tribeA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Public unauthenticated read on imported OSM place',
    actorUid: null,
    operation: 'get',
    path: '/places/gokarna_node_12345',
    expected: 'ALLOW',
  },
  {
    id: 14,
    name: 'Client create on /places denied',
    actorUid: 'userA',
    operation: 'create',
    path: '/places/gokarna_node_12345',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Client update on /places denied',
    actorUid: 'userA',
    operation: 'update',
    path: '/places/gokarna_node_12345',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Client delete on /places denied',
    actorUid: 'userA',
    operation: 'delete',
    path: '/places/gokarna_node_12345',
    expected: 'PERMISSION_DENIED',
  },
];
