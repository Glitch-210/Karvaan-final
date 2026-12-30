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

## 3. Phase 7A Trip Pod & Invitation Invariants
1. **Private Trip Pod isolation**: `isTripPod == true` mandates `isPublic == false`, a valid `itineraryId` whose parent `/itineraries/{itineraryId}` is owned by `request.auth.uid` on create, and `roles[ownerId] == 'owner'`. Non-members cannot `get` or `list` private Trip Pods or access `posts`, `polls`, `expenses`, or `invitations`.
2. **Self-join blocked on private Trip Pods**: `isJoinTribeAction` explicitly requires `isPublic == true && (!('isTripPod' in existing()) || existing().isTripPod == false)`.
3. **Role isolation & atomic invite redemption**: Only the Pod owner can create/list/revoke `/tribes/{podId}/invitations/{tokenHash}`, update member roles (`editor` <-> `viewer`), remove non-owner members, transfer ownership (demoting previous owner to `editor`), or delete the Pod. Invitees can only join via atomic batch update matching an active, unexpired SHA-256 hashed invitation where `roles[uid]` equals the invite's stored `role` (`editor` or `viewer`).
4. **Role-gated subcollections**: `viewers` can read Trip Pod feeds/polls/expenses, post messages/suggestions, and vote on polls, while creating new polls or expenses on Trip Pods is restricted to `owner` and `editor`.

## 4. Phase 7B Shared Itinerary, Suggestions & Activity Invariants
1. **Shared itinerary read-only access**: `/itineraries/{itineraryId}` `allow get` grants read access to active members of `/tribes/pod_${itineraryId}` (when `isTripPod == true` and `itineraryId` matches). `allow list` remains restricted to `ownerId == request.auth.uid || isPublic == true`, and `allow update`/`allow delete` remain strictly owner-only (`ownerId` immutable). Removing a member from `memberIds` synchronously revokes their itinerary read access.
2. **Suggestions & proposals authorization**: Inside `/tribes/{podId}/suggestions/{suggestionId}`, `viewers` can only create `add_stop` curated place suggestions and vote (`votesByUser[uid]`), whereas `editors` and `owner` can also create controlled edit proposals (`remove_stop`, `reorder_stops`, `update_time`, `move_stop`). Only the Pod `owner` can `approve`, `reject`, or `apply` (`apply` atomically enforces `getAfter` update of `/itineraries/{itineraryId}`).
3. **Immutable attribution in activity feed**: `/tribes/{podId}/activity/{activityId}` enforces `actorId == request.auth.uid`, `createdAt == request.time`, active Pod membership (or post-commit membership on `member_joined`), and denies all `update` transactions; `delete` is restricted to the Pod owner (`isTribeOwner(podId)`) to support full Pod cleanup.

## 5. Tribes Privacy, Buddy Match, Meetups & Notifications Invariants
1. **Creator stays permanent Trip Pod owner**: Ownership transfer (`Action 4`) is strictly forbidden on `pod_*` IDs and `isTripPod == true`.
2. **Public Tribe roster & chat link isolation**: Public Tribes (`isPublic == true`) cannot write `memberProfiles` onto the readable root doc on create. Member display profiles live inside `/tribes/{id}/members/{uid}`, readable/listable exclusively by active tribe members (`isTribeMember(id)`). Optional external `groupLink` URLs require `https://` and are masked from non-members in the UI.
3. **Solo Buddy Matching privacy**: `/buddyListings/{listingId}` exposes only non-PII companion preferences (`status == 'open'` or owner). `/buddyRequests/{requestId}` is strictly isolated to `fromUid` and `toUid` (`status` transitions `pending` -> `accepted`/`declined` only by recipient `toUid`).
4. **Meetups bounded capacity & attendee-gated roster**: `/meetups/{meetupId}` enforces `2 <= maxAttendees <= 50` and atomic RSVP `status` (`open` / `full`). Attendee profiles under `/meetups/{id}/attendees/{uid}` are readable only by confirmed attendees (`isMeetupAttendee(id)`).
5. **Notifications isolation**: `/notifications/{id}` enforces recipient-only `get`/`list`/`update` (`read: true` only) and `delete`, and `create` requires `actorUid == request.auth.uid && actorUid != recipientUid`.
