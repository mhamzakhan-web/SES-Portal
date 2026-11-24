# Security Specification & Payload-First TDD — Skyline Education System (SES)

## 1. Data Invariants
1. **No Self-Assigned Admin Privileges**: A non-bootstrapped user creating or updating `/users/{userId}` can never set `role == 'admin'` or escalate another user's role.
2. **Strict PII & Role Scoping on List Queries**: No collection allows blanket `isSignedIn()` reads or lists. Every `allow list` rule evaluates `resource.data` against `request.auth.uid`, `request.auth.token.email` (with `email_verified == true`), or the bootstrapped admin (`HamzaKhan.94@gmail.com`). No `get()` or `exists()` calls appear in `allow list`.
3. **Immutable Ownership & Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain unchanged on update; `updatedAt` must equal `request.time` on both create and update. `adminUid` and `authorUid`/`senderUid` cannot be forged or reassigned.
4. **Encrypted Notes Isolation**: Parents can never read, list, create, update, or delete `/encryptedNotes/{noteId}`; only the workspace admin or authoring teacher can access ciphertext.
5. **Cloud Backup Admin Isolation**: Only the workspace admin (`adminUid == request.auth.uid` or bootstrapped admin) can create, read, or delete `/backups/{backupId}`.
6. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
7. **Strict Key & Size Enforcement**: Every `create` checks `keys().hasAll(...) && keys().hasOnly(...)` and every `update` checks `affectedKeys().hasOnly(...)` plus `isValid[Entity](incoming())`. Every string enforces `.size()` bounds and IDs match `^[a-zA-Z0-9_\-]+$`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)
1. **Self-Admin Escalation**: `POST /users/{uid}` with `{ role: "admin" }` by non-admin user -> `DENIED`.
2. **Unverified Email Spoof**: Write to `/classes/c1` where `token.email == "HamzaKhan.94@gmail.com"` but `token.email_verified == false` -> `DENIED`.
3. **Shadow Ghost Field Injection**: Create `/students/s1` including extra field `{ isScholarship: true }` -> `DENIED` by `hasOnly`.
4. **Path ID Poisoning**: Create `/classes/../../bad$id` with non-alphanumeric ID or >128 chars -> `DENIED` by `isValidId()`.
5. **Client Timestamp Forgery**: Create `/attendance/a1` with backdated `createdAt` (`!= request.time`) -> `DENIED`.
6. **Parent Reading Encrypted Note**: Parent requests `GET /encryptedNotes/n1` -> `DENIED`.
7. **Parent Modifying Grade**: Parent attempts `PATCH /grades/g1` changing `score: 100` -> `DENIED`.
8. **Cross-Tenant List Scraping**: Authenticated user queries `/students` without matching `adminUid`, `teacherUids`, or `parentEmail` -> `DENIED`.
9. **Sender Spoofing in Messages**: User creates `/messages/m1` with `senderUid: "someone_else"` -> `DENIED`.
10. **Immutable Field Overwrite**: Teacher updates `/grades/g1` attempting to mutate `adminUid` or `createdAt` -> `DENIED`.
11. **Oversized Payload (Denial of Wallet)**: Create `/messages/m1` with `body` length `5000` chars (> `2000` max) -> `DENIED`.
12. **Teacher Deleting Cloud Backup**: Non-admin user attempts `DELETE /backups/b1` -> `DENIED`.
