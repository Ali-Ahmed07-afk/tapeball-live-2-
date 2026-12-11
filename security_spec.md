# TapeBall Live — Firestore Security Specification

## 1. Data Invariants
1. **Tournament Ownership & OTP Integrity**: A tournament document at `/tournaments/{tournamentId}` cannot be created without an authenticated, email-verified user whose `request.auth.uid` matches `ownerId`. `id` must match `{tournamentId}`, `otpCode` must match `^[A-Z0-9]+$` (6–12 chars), `teams` must contain 2 to 16 strings, `oversPerMatch` must be between 1 and 50, `wicketsPerInnings` must be between 1 and 10, and `createdAt` must equal `request.time`.
2. **Match Ownership & Bounds**: A match document at `/matches/{matchId}` cannot be created without `ownerId == request.auth.uid` and `email_verified == true`. If `mode == 'tournament'`, `tournamentId` must reference an existing tournament whose `ownerId == request.auth.uid`. `ballEvents` is strictly bounded to `<= 400` items, `oversLimit` is 1..50, and `wicketsLimit` is 1..10.
3. **Immutable Audit Fields**: Neither `ownerId` nor `createdAt` nor `id` may ever change on update. `updatedAt` must always equal `request.time`.
4. **No Query Scraping**: `allow list` on `/tournaments` and `/matches` strictly requires `resource.data.ownerId == request.auth.uid`. Viewers only access documents by exact OTP/ID via `allow get`.
5. **Terminal State Protection**: Once a tournament reaches `status == 'completed'` or a match reaches `status == 'completed'`, non-admin updates are blocked unless overriding as admin.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Tournament Create**: `{ id: "482915", otpCode: "482915", name: "Hack Cup", ownerId: "attacker" }` with `auth = null`.
2. **Identity Spoofing on Create**: Authenticated as `userA`, sending `ownerId: "userB"` on `/tournaments/482915`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` creating a match.
4. **Ghost / Shadow Field Injection**: Creating a match with an extra undocumented field `isOfficial: true` or `adminOverride: true`.
5. **ID Poisoning**: Creating `/matches/invalid$id!with@chars` or an ID > 128 characters.
6. **List Scraping**: Authenticated user running `getDocs(collection(db, 'tournaments'))` without `where('ownerId', '==', auth.uid)`.
7. **Timestamp Forgery**: Creating a tournament with a backdated client timestamp `createdAt: Timestamp.fromMillis(1000)` instead of `serverTimestamp()`.
8. **Cross-Owner Update**: `userB` attempting to update `ballEvents` or `fixtures` on `userA`'s tournament/match.
9. **Owner Transfer Attack**: `userA` attempting to update `ownerId` or `createdAt` on an existing match.
10. **Orphaned Tournament Match**: Creating a match with `mode: 'tournament'` and `tournamentId: 'NONEXISTENT'` or another user's tournament ID.
11. **Overs / Array Exhaustion (Denial of Wallet)**: Creating a tournament with `teams: []` or 25 teams, or `oversPerMatch: 999`, or `ballEvents` > 400 items.
12. **Terminal State Tampering**: Non-admin user modifying `winner` or `status` after a match is already `status == 'completed'`.
