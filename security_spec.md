# Karvaan Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. `users/{uid}` contains PII (`email`). Only `request.auth.uid == uid` may read, create, update, or delete their document. `/users` list queries are completely denied.
2. `savedDestinations/{uid_destId}` must belong to `request.auth.uid`, match document ID `uid + '_' + destinationId`, and cannot be modified or read by other users.
3. `itineraries/{id}` must declare `ownerId == request.auth.uid` on create, keep `ownerId` and `createdAt` immutable on update, and only be readable by `ownerId` unless `isPublic == true`. Writes/deletes are strictly owner-only.
4. `tribes/{id}` must declare `ownerId == request.auth.uid` with creator as sole initial `memberIds` entry (`size == 1`). Non-owners may only update `memberIds` to add or remove their own `request.auth.uid` (and the owner cannot leave via `memberIds` mutation).
5. `tribes/{id}/posts/{postId}` enforces the Master Gate against parent `/tribes/{id}`: only current `memberIds` may read, list, or create posts, and `authorId` must equal `request.auth.uid`.
6. `stamps/{stampId}` and `badges/{badgeId}` are strictly owner-isolated (`user_id == request.auth.uid`), support owner-only share/metadata updates on allowlisted fields (`note`/`photo_url` or skipped-to-visited on stamps, `shared` on badges), and validate all milestone badge tiers (`city_explorer`, `wanderer`, `ranger`, `legend`).
7. All `createdAt`, `updatedAt`, and `savedAt` timestamps must match `request.time`. All IDs and strings enforce strict length bounds and allowlisted keys (`hasOnly`).

## 2. The Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated read of private user doc**: `get(/users/userA)` with `auth == null` -> DENIED.
2. **Cross-user PII snooping**: `get(/users/userA)` or `list(/users)` signed in as `userB` -> DENIED.
3. **Ghost/shadow privilege field on user**: `set(/users/userA, { ..., isAdmin: true })` -> DENIED (`keys().hasOnly(...)`).
4. **Cross-user savedDestination spoofing**: `create(/savedDestinations/userA_hampi, { uid: 'userA', destinationId: 'hampi', savedAt: serverTime })` as `userB` -> DENIED.
5. **Mismatched savedDestination doc ID**: `create(/savedDestinations/arbitrary_id, { uid: 'userB', destinationId: 'hampi', savedAt: serverTime })` as `userB` -> DENIED.
6. **Reading another user's private itinerary**: `get(/itineraries/itin1)` where `ownerId == 'userA', isPublic == false` as `userB` -> DENIED.
7. **Overwriting another user's public itinerary**: `update(/itineraries/itin1, { title: 'Hacked' })` where `ownerId == 'userA', isPublic == true` as `userB` -> DENIED.
8. **Owner hijack on itinerary update**: `update(/itineraries/itin1, { ownerId: 'userB' })` as `userA` -> DENIED.
9. **Spoofed timestamp on create**: `create(/itineraries/itin2, { ..., createdAt: pastTimestamp })` -> DENIED (`createdAt == request.time`).
10. **Non-member reading or posting in tribe**: `list(/tribes/t1/posts)` or `create(/tribes/t1/posts/p1)` as `userC` when `userC` is not in `t1.memberIds` -> DENIED.
11. **Member impersonating another author in tribe post**: `create(/tribes/t1/posts/p2, { authorId: 'userA', ... })` as member `userB` -> DENIED.
12. **Forcing another user into/out of tribe**: `update(/tribes/t1, { memberIds: ['userA', 'victimUid'] })` as `userB` -> DENIED.
