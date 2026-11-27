# OpsMind

A web-based Knowledge Management System built for the Technical Support Department as part of my final year project at Nilai University.

The idea came from a real problem I noticed at work: technical information was scattered everywhere. SOPs in one place, solutions in messages, procedures in someone's head. OpsMind is my attempt to fix that by giving the team one place to store, find, and manage all of it.

---

## What it does

- Create and manage SOPs, technical documents, operational cases, and organizational information
- Four fixed templates, one per knowledge type. Each has protected core questions, and an Admin can add custom ones
- Submit documents for approval and track their status through a review workflow
- Version control, so every change is kept with its notes, and an earlier version can be restored as a new revision
- A device catalog, with documents linked to the devices they are about
- Guided troubleshooting: step-by-step flows that technicians follow, and a finished run can become an operational case
- Attach files to documents and versions, with access decided by the document they belong to
- Centralized search across all document types
- AI Knowledge assistant (Groq) that answers questions from the documents the signed-in user is allowed to read
- Reports, activity logs, and notifications for approvals and rejections
- Role-based access: Admin, Manager, and Support Agent each have different permissions
- A profile page where each person can update their own name and department

---

## Tech stack

- **React 19 + TypeScript**, built with Vite
- **Tailwind CSS** for styling
- **Supabase** for the database (Postgres with Row Level Security), authentication, file storage, and Edge Functions
- **Groq API** for the AI assistant, called only from an Edge Function

---

## Getting started

1. Clone the repo and install the dependencies

```bash
npm install
```

2. Copy `.env.example` to `.env` and fill in your own Supabase project URL and anon key - and your AI Api key

3. Run the app

```bash
npm run dev
```

To build for production, run `npm run build`.

---

## Supabase setup

The database schema is kept as SQL migrations that I reviewed and applied by hand, so they are not part of this repository. The app expects the tables for roles, users, documents and versions, approvals, devices, templates, troubleshooting flows and runs, attachments, notifications, and activity logs, all with Row Level Security turned on.

Four Edge Functions live in `supabase/functions/`:

| Function | What it does |
|---|---|
| `ask-groq` | Answers AI Knowledge questions. It reads documents with the caller's own session, so it only sees what that user can see |
| `create-user` | Creates an account. Only an Admin can call it |
| `delete-user` | Removes an account. Only an Admin can call it |
| `sign-in-with-username` | Lets people sign in with a username instead of an email |

Secrets such as `GROQ_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are set in Supabase, never in the frontend `.env`.

How file access and Storage policies work is written up in [docs/STORAGE_POLICIES_DASHBOARD_SETUP.md](docs/STORAGE_POLICIES_DASHBOARD_SETUP.md). The role and permission table is in [docs/RBAC_PERMISSION_MATRIX.md](docs/RBAC_PERMISSION_MATRIX.md).

---

## Project structure

```
src/
├── pages/          # One component per page
├── components/     # Layout and shared UI components
├── services/       # Supabase query functions
├── contexts/       # Auth context
├── lib/            # Permissions, helpers, and the Supabase client
└── types/          # TypeScript types matching the database
supabase/functions/ # Edge Functions
docs/               # Permission matrix and Storage notes
```

---

## Roles

- **Admin** manages users and templates, can approve or reject anything, and reaches every page
- **Manager** writes and approves documents (not their own), manages devices, and builds troubleshooting flows
- **Support Agent** writes their own documents, reads approved knowledge, and follows troubleshooting flows

---

Adam Mohamed Farouk  
Bachelor of Software Engineering, Nilai University  
SE Project, OEC3328
