# Security Specification — SmartAgri Water

## 1. Data Invariants
1. **User Identity Isolation**: A user document at `/users/{userId}` can only be read or created by the matching authenticated, email-verified user (`request.auth.uid == userId`) or read by the designated super admin (`johnvincenttelmosa@gmail.com` with `email_verified == true`).
2. **Privilege Escalation Prevention**: Standard users can never create a profile with `role == 'admin'` and can never mutate their `role` field on update. Only the verified super admin (`johnvincenttelmosa@gmail.com`) may hold `role == 'admin'`.
3. **Strict Interaction Isolation**: Every interaction document at `/users/{userId}/interactions/{interactionId}` must belong to an existing parent user `/users/{userId}`, carry `userId == request.auth.uid == userId`, and remain immutable after creation. Farmers can only list/get their own interactions; only the verified super admin can list across all users via `collectionGroup('interactions')`.
4. **Admin-Only Guidelines**: Only the verified super admin can create, update, or delete documents in `/guidelines/{guidelineId}`. Authenticated, email-verified farmers can read guidelines so the Water Assistant has current context.
5. **Temporal & Volumetric Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`. All string fields enforce `maxLength` bounds matching `firebase-blueprint.json`, and all numeric sensor fields enforce `0..100` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Assigned Admin Role**: Farmer creates `/users/farmer1` with `{ role: "admin", ... }`.
2. **Role Escalation Update**: Farmer updates `/users/farmer1` with `{ role: "admin" }`.
3. **Cross-User Profile Read**: Farmer A tries `get(/users/farmerB)`.
4. **Blanket User List**: Farmer A tries `list(/users)`.
5. **Cross-User Interaction Read**: Farmer A tries `get(/users/farmerB/interactions/int1)`.
6. **Cross-User Interaction Write**: Farmer A tries `create(/users/farmerB/interactions/int1)` with `userId: "farmerA"`.
7. **Unbounded Interaction List**: Farmer A tries `collectionGroup('interactions')` without filtering `where('userId', '==', 'farmerA')`.
8. **Shadow Field Injection**: Farmer creates `/users/farmer1/interactions/int1` with extra key `isSystemApproved: true`.
9. **Client-Forged Timestamp**: User creates interaction with `createdAt` set to a past client `Timestamp` instead of `serverTimestamp()`.
10. **Unverified Email Spoof**: User with `email: "johnvincenttelmosa@gmail.com"` and `email_verified: false` tries to create a guideline in `/guidelines/g1`.
11. **Farmer Guideline Tampering**: Verified farmer tries to create or update `/guidelines/g1`.
12. **ID Poisoning / Oversized Payload**: Attacker writes `/guidelines/` with a 200-char ID or 10KB `content` string exceeding `maxLength: 3000`.
