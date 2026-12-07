# Security Specification — Virtual Patient Clinical Simulator

## 1. Data Invariants
1. **Role Integrity**: A user cannot self-assign `role: "teacher"` on `/userProfiles/{userId}` unless they are the verified bootstrap admin (`berdygaliev.a@kaznmu.kz` with `email_verified == true`) or listed in `/teachers/{userId}`.
2. **PII Isolation**: User email addresses reside exclusively in `/usersPrivate/{userId}` and are readable only by the document owner or bootstrap admin.
3. **Case Ownership**: Only verified teachers (`isTeacher()`) or the bootstrap admin can create, edit, or delete `/cases/{caseId}`. Students can only read published cases (`isPublished == true`).
4. **Attempt Integrity**: An attempt cannot be created without a valid existing `/cases/{caseId}` whose `teacherId` matches `incoming().teacherId`. `studentId` must match `request.auth.uid`.
5. **Terminal State Locking**: Once an attempt reaches `status: "completed"` or `status: "timed_out"`, the student can no longer modify the attempt or append messages/actions.
6. **Subcollection Master Gate**: Subcollections `/attempts/{attemptId}/messages/{messageId}` and `/attempts/{attemptId}/actions/{actionId}` validate parent `/attempts/{attemptId}` state (`status == "in_progress"`) and ownership (`studentId == request.auth.uid`) on creation.

## 2. Dirty Dozen Adversarial Payloads
1. Self-promotion to `role: "teacher"` in `/userProfiles/{uid}` by an unverified/regular student.
2. Updating `role` field on an existing `/userProfiles/{uid}` by the profile owner.
3. Reading another student's `/usersPrivate/{otherUid}` email document.
4. Spoofed admin email without `email_verified == true`.
5. Student creating a `/cases/{caseId}` document without teacher authorization.
6. Student updating or unpublishing a teacher's `/cases/{caseId}`.
7. Unauthenticated or oversized (>128 chars or invalid regex) document ID injection on `/cases/{badId}`.
8. Shadow field injection (`isAdmin: true`) on `/attempts/{attemptId}` creation.
9. Creating an attempt referencing a non-existent `caseId` or mismatched `teacherId`.
10. Modifying `submittedDiagnosis` or `evaluation` after `status` is already `"completed"`.
11. Spoofing `createdAt` or `startedAt` with a backdated client timestamp instead of `request.time`.
12. Blanket `list` query on `/attempts` by a student attempting to scrape another student's grades.
