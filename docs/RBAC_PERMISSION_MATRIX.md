# OpsMind — RBAC Permission Matrix (as implemented)

This document describes what each role can actually do in OpsMind today. Nothing in it is a proposal: it is reconstructed from the code and the live database, and no permission was changed while writing it.

**Sources read**

- Frontend: `src/lib/permissions.ts`, `src/App.tsx` (route guards), `src/components/ProtectedRoute.tsx`, `src/contexts/AuthContext.tsx`, and the permission checks inside every page under `src/pages/`.
- Database: every file in `migrations/` (RLS policies, authorization functions, triggers, grants).
- Edge Functions: `supabase/functions/*` and `supabase/config.toml`.
- **Live Production database** (`OpsMind-KMS`), read-only, on 2026-11-27: `pg_policies`, the bodies of the authorization functions, RLS flags, table and column grants, `users` triggers, and the `roles` rows.

**Verification result:** every live RLS policy and every authorization function matches the repository migrations exactly. The two `20261125…` migrations are marked "NOT APPLIED TO PRODUCTION". They change template questions only, not who can do what.

---

## 1. How authorization is decided

| Layer | Mechanism | Is it the security boundary? |
|---|---|---|
| Database (RLS) | Policies call `get_my_role()` (role **name** via `users.role_id → roles.name`) and `active_uid()` | **Yes.** This is the real boundary. |
| Database (triggers) | Invariants such as protecting the last Admin, system templates, and immutable flow versions | **Yes** |
| Edge Functions | `create-user` and `delete-user` re-check that the caller is an *Active Admin* with the service-role client. `ask-groq` queries with the caller's own JWT, so RLS applies. | **Yes** |
| Frontend | `permissions.ts` maps a role name to permission keys. It drives route guards, the sidebar and buttons. | No. It controls the UX only. |

**Active status is part of every check.** `active_uid()` and `get_my_role()` return `NULL` when `users.status <> 'Active'`. An Inactive account therefore loses access to everything, including its own rows. Exceptions: `roles` and `settings` are readable with `USING (true)`.

**`roles.permissions` (the DB column) does not enforce anything.** Enforcement uses the role *name* only. The column holds legacy labels (e.g. "Export Data", "Manage Roles"), and the Administration page displays them. See §9.1.

**Live accounts:** 1 Admin, 1 Manager, 2 Support Agents.

---

## 2. Documents, versions and approvals

Legend: ✅ allowed · 🔸 allowed with the condition shown · ❌ denied

| Action | Admin | Manager | Support Agent | Enforced by |
|---|---|---|---|---|
| See a document | ✅ all | ✅ all | 🔸 own (any status) + anyone's **Approved** | `documents_select_by_role` |
| Create a document | 🔸 as owner, status `Draft` | 🔸 same | 🔸 same | `documents_insert_own_as_draft` |
| Edit the document row | ✅ any (see §9.4) | ✅ any (see §9.4) | 🔸 own and not `Approved` | `documents_update_owner_or_elevated` |
| Propose a new version (revision) | ✅ any doc | ✅ any doc | 🔸 own docs only (also when Approved) | `document_versions_insert_authorized` |
| See version history | ✅ all | ✅ all | 🔸 own docs + Approved docs | `document_versions_select_by_parent` |
| Submit for approval | ✅ | ✅ | 🔸 own docs | UI `SUBMIT_FOR_APPROVAL` + owner check; `approvals_insert_*` |
| Approve / reject a **document** | ✅ any, **including own** | 🔸 any **except own** | ❌ | `can_review_document()` |
| Approve / reject a **revision** | ✅ any, including own | 🔸 not if they authored it **or** own the document | ❌ | `can_review_version()` |
| See approval records | ✅ all | ✅ all | 🔸 own docs + Approved docs | `approvals_select_by_role` |
| Delete a document (hard delete) | ✅ | ❌ | ❌ | `documents_delete_admin_only`, UI `HARD_DELETE_DOCUMENTS` |
| Delete a version / approval record | ✅ | ❌ | ❌ | `*_delete_admin` |

Admin self-approval is intentional (migration `20261114000001_admin_reviews_own_submissions`), and the frontend mirrors it in `canReviewRecord()`.

## 3. Attachments (Storage bucket `documents`)

| Action | Admin | Manager | Support Agent |
|---|---|---|---|
| Download | 🔸 if registered `available` and the document is visible to them | 🔸 same | 🔸 same (own + Approved docs) |
| Upload | 🔸 into a `pending` row they registered on a document they can edit | 🔸 same | 🔸 own non-Approved docs |
| Delete the stored object | 🔸 only through the cleanup queue (created by deleting a document) | ❌ | ❌ |
| Delete a registry row / see cleanup queue / backfill report | ✅ | ❌ | ❌ |
| Rename / overwrite an object | ❌ for everyone (no UPDATE policy) | ❌ | ❌ |

## 4. Knowledge templates

| Action | Admin | Manager | Support Agent |
|---|---|---|---|
| View published templates + fields | ✅ | ✅ | ✅ |
| View Draft templates | ✅ | ❌ | ❌ |
| Add / edit / archive **custom** fields | ✅ | ❌ | ❌ |
| Edit **core** (system) fields | ❌ for everyone: trigger `guard_system_template_fields` | ❌ | ❌ |
| Create / delete a template, change its type, status or name | ❌ for everyone: INSERT/DELETE revoked + `guard_system_template` | ❌ | ❌ |
| Delete any template field | ❌ for everyone ("archived, never deleted") | ❌ | ❌ |

Only the `postgres` / `supabase_admin` seed session can change core fields or system templates.

## 5. Devices

| Action | Admin | Manager | Support Agent |
|---|---|---|---|
| View devices | ✅ | ✅ | ✅ |
| Create / edit a device | ✅ | ✅ | ❌ |
| Delete a device | ✅ | ❌ | ❌ |
| Link / unlink a device to a document | ✅ any doc | ✅ any doc | 🔸 own non-Approved docs |
| See device links | 🔸 follows document visibility | 🔸 same | 🔸 same |

## 6. Guided troubleshooting

| Action | Admin | Manager | Support Agent |
|---|---|---|---|
| See flows | ✅ all incl. drafts | ✅ all incl. others' drafts | 🔸 Published + flows they have run |
| Create a flow | ✅ | ✅ | ❌ |
| Edit a flow / save draft | ✅ any | 🔸 only flows **they created** | ❌ |
| Publish a flow (`publish_troubleshooting_flow`) | ✅ any | 🔸 own only | ❌ |
| Delete a flow (`delete_troubleshooting_flow`), with its versions and runs | ✅ any | ❌ | ❌ |
| Modify a published version | ❌ for everyone (immutable trigger; only removed when its flow is deleted) | ❌ | ❌ |
| Run a published flow | ✅ | ✅ | ✅ |
| Continue / complete a run | 🔸 own run, while In Progress | 🔸 same | 🔸 same |
| See runs | ✅ all | 🔸 own + runs by **Active users in the same department** | 🔸 own only |
| Link a run to an Operational Case (`link_run_case`) | 🔸 own completed run | 🔸 same | 🔸 same |

## 7. Users, administration, logs, notifications, settings

| Action | Admin | Manager | Support Agent |
|---|---|---|---|
| Create a user (Edge Function `create-user`) | ✅ | ❌ (403) | ❌ (403) |
| Delete a user (`delete-user` / RLS) | 🔸 not self, not the last active Admin, not a user credited with attachments | ❌ | ❌ |
| Change anyone's role or status | 🔸 not their own (trigger) and never removing the last active Admin | ❌ | ❌ |
| Edit own profile row | ✅ | 🔸 any column except `role_id` / `status` (see §9.5) | 🔸 same |
| See other users | ✅ all incl. Inactive | 🔸 Active users, **no email column** | 🔸 same |
| `user_accounts` view (with emails) | ✅ | returns 0 rows | returns 0 rows |
| See activity logs | ✅ all | 🔸 own | 🔸 own |
| Delete activity logs | ✅ | ❌ | ❌ |
| Notifications | 🔸 own | 🔸 own | 🔸 own |
| Send a "review" notification | ❌ | ❌ | 🔸 for own In-Review doc, to an Admin/Manager |
| Send "approval" / "rejection" notification | ✅ | ✅ | ❌ |
| Read settings | ✅ | ✅ | ✅ |
| Change settings | ✅ | ❌ | ❌ |
| AI Assistant (`ask-groq`) | ✅ (sees what RLS lets them see) | ✅ | ✅ |

Sign-in (`sign-in-with-username`, no JWT by design) refuses inactive accounts and rate-limits by target and IP.

## 8. Page access (frontend route guards)

| Page | Admin | Manager | Support Agent | Guard |
|---|---|---|---|---|
| Dashboard, Documents, Document / Version detail, Profile | ✅ | ✅ | ✅ | signed in |
| Create / Edit document | ✅ | ✅ | ✅ | `CREATE_DOCUMENTS` / `EDIT_OWN_DOCUMENTS` (+ owner check inside the page) |
| Search, AI Knowledge | ✅ | ✅ | ✅ | `SEARCH_KNOWLEDGE`, `USE_AI_ASSISTANT` |
| Devices, Device detail | ✅ | ✅ | ✅ | `VIEW_DEVICES` |
| Create / Edit device | ✅ | ✅ | ❌ | `MANAGE_DEVICES` |
| Templates, Template detail | ✅ (editable) | ✅ (read-only) | ✅ (read-only) | `VIEW_TEMPLATES`; editing `MANAGE_TEMPLATES` |
| Troubleshooting flows, Runs | ✅ | ✅ | ✅ | `VIEW_TROUBLESHOOTING_FLOWS` / `_RUNS` |
| New flow | ✅ | ✅ | ❌ | `MANAGE_TROUBLESHOOTING_FLOWS` |
| Approvals | ✅ | ✅ | ❌ | `REVIEW_DOCUMENTS` |
| Reports | ✅ | ✅ | ❌ | `VIEW_TEAM_REPORTS` |
| Activity Logs | ✅ | ❌ | ❌ | `VIEW_AUDIT_LOGS` |
| Administration | ✅ | ❌ | ❌ | `MANAGE_USERS` |

---

## 9. Findings: places where the layers disagree or behave unexpectedly

These are observations only. Nothing was changed.

1. **The role descriptions in the DB do not match reality.** `roles.permissions` says, for example, that Manager has only 4 permissions and that Support Agent has "Edit Documents" and "View SOPs". The Administration page shows these labels. Enforcement ignores the column entirely, so the screen can mislead an Admin about what a role can do.
2. **The referenced spec file is missing.** `permissions.ts` says it mirrors `OPSMIND_ROLE_PERMISSIONS.md`, but that file is not in the repository. The only other spec is `.agents/tasks/rbac-security/requirements.md`, an older draft.
3. **12 frontend permission keys are defined but never checked anywhere:** `MANAGE_SYSTEM_SETTINGS`, `VIEW_SYSTEM_REPORTS`, `VIEW_DOCUMENTS`, `VIEW_VERSION_HISTORY`, `MANAGE_WORKFLOWS`, `VIEW_SOPS`, `MANAGE_SOPS`, `CREATE_CASES`, `EDIT_OWN_CASES`, `VIEW_ALL_CASES`, `MANAGE_CASES`, `VIEW_OWN_NOTIFICATIONS`. Granting or removing them changes nothing.
4. **A Manager can edit the row of any document, including an Approved one, and can move it out of Approved.** The UPDATE policy lets Admin/Manager touch any row. `WITH CHECK` only stops them from *landing* on Approved/Rejected without review rights, so moving Approved → Draft/In Review is allowed. A Support Agent can never touch an Approved row and must go through a revision.
5. **A user can change their own `department`, and that widens a Manager's run visibility.** Column-level UPDATE on `users` is granted for every column. The triggers block only `role_id` and `status`, so a non-Admin can edit their own `department`, `username`, `email`, `name`, and so on. Because a Manager's view of runs is "same department" (`in_my_department`), a Manager who changes their own department sees that department's runs. A Support Agent can also edit `email` in `public.users` (not in `auth.users`), even though they cannot read that column back.
6. **The permission name and the actual run visibility differ.** `VIEW_ALL_TROUBLESHOOTING_RUNS` is granted to Manager, but the database shows a Manager only their own runs plus runs by *Active* users in their department. Runs by an Inactive user are invisible to the Manager.
7. **Admins and Managers do not generate "review" notifications.** The notification policy allows `type = 'review'` only from non-Admin/Manager submitters. When a Manager submits a document, the database creates no review notification for the Admin.
8. **Route guards are coarse in places.** `/documents/:id/edit` is guarded by `EDIT_OWN_DOCUMENTS`, which every role has. The real decision happens inside the page (`canEditRecord`) and in RLS. This is safe, but the route alone doesn't express the rule.
9. **`anon` has table-level grants (including TRUNCATE)** on `activity_logs`, `approvals`, `documents`, `document_versions`, `notifications` and `roles`. These are Supabase defaults. API access is still denied because no policy targets `anon`, and TRUNCATE is not reachable through the REST API. Worth knowing for a security review.
10. **`roles` and `settings` are readable by any authenticated session**, including an Inactive one (`USING (true)`).

---

*Generated 2026-11-27 from the repository at commit `54d48e9` plus uncommitted working-tree changes, and from a read-only inspection of the live database.*
