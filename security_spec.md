# Security Specification — Mecra Social Media App

## 1. Data Invariants
1. **PII Isolation**: User email addresses live solely in `/users/{userId}`, readable and writable only by the owner (`userId == request.auth.uid`). Public `/profiles/{userId}` documents contain zero PII.
2. **Email Verification Gate**: All standard writes and community reads require `request.auth != null && request.auth.token.email_verified == true`.
3. **Unique Username Reservation**: Creating `/profiles/{userId}` requires atomically reserving `/usernames/{username}` in the same write batch (`existsAfter`).
4. **Immutable Ownership & Timestamps**: `uid`, `authorId`, `id`, and `createdAt` can never change on update. All `createdAt` and `updatedAt` writes must equal `request.time`.
5. **Atomic Like Synchronization**: Creating or deleting `/posts/{postId}/likes/{userId}` MUST atomically increment or decrement `/posts/{postId}.likesCount` by exactly 1 (`getAfter` / `existsAfter`).
6. **Strict List Query Scoping**: Every `allow list` rule evaluates `resource.data` directly (`visibility == 'public'` or `uid == request.auth.uid`).

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. **Unverified User Profile Create**: `POST /profiles/uid_a` with `email_verified: false`.
2. **PII Read Leak**: `GET /users/uid_b` requested by `uid_a`.
3. **Shadow Field Injection**: `POST /profiles/uid_a` including `"isAdmin": true` or `"isVerified": true`.
4. **Identity Spoofing on Post**: `POST /posts/p1` with `"authorId": "uid_b"` while authenticated as `uid_a`.
5. **Orphan Username Profile**: `POST /profiles/uid_a` without creating `/usernames/{username}` in the same batch.
6. **Duplicate Username Hijack**: `POST /usernames/ahmet` when `/usernames/ahmet` already belongs to `uid_b`.
7. **Invalid Handle Regex**: `POST /profiles/uid_a` with `"username": "Ahmet!@#"`.
8. **Fake Client Timestamp**: `POST /posts/p1` with `"createdAt": "2020-01-01T00:00:00Z"` instead of server timestamp.
9. **Oversized Content Poisoning**: `POST /posts/p1` with `content.size() > 600`.
10. **Non-Atomic Like Inflation**: `UPDATE /posts/p1` setting `likesCount: 999` without creating `/posts/p1/likes/{uid}`.
11. **Value Poisoning on Update**: `UPDATE /posts/p1` setting `content: true` (wrong type) on allowed key.
12. **Foreign Post Delete**: `DELETE /posts/p1` owned by `uid_b` while authenticated as `uid_a`.

## 3. Rules Verification Matrix
Every collection in `firebase-blueprint.json` has an explicit `match` block with global default-deny at the top of `firestore.rules`. Rules are statically audited with `@firebase/eslint-plugin-security-rules` and verified against all 12 scenarios above.
