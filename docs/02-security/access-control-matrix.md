# Access-control matrix

**Status:** The role table below is still the proposal. **Access on single objects was decided and built on 20 Nov 2026 (ADR-0010) and takes precedence where the two differ:**

- A person's access to a space, project, roadmap or dashboard is the highest **grant** they hold, directly or through a team: **View** (read), **Edit** (add, change and delete entries inside it, but not create new roadmaps, projects or sprints) or **Manage** (edit, plus create, delete and share inside it).
- **Owner and Admin** have Manage on everything in their organisation. Only they create spaces, projects and roadmaps. Members, Viewers and Guests see nothing until granted something (an object they cannot see is "not found", not "forbidden").
- A **Viewer** is capped at View, a **Guest** can never Manage, whatever was granted.
- A **dashboard** is personal to its maker until it is shared; anyone but a Viewer or Guest may make one.
- **Space Admin is not a separate role any more:** it is Manage on a space.
- Only the **Owner** changes roles or switches an Admin's right to manage people and access off. Owner and Admins who have that right invite and remove people, make teams and change grants. Only the Owner removes an Admin; nobody removes the Owner.
- **Google:** only the Owner connects or disconnects the Google account that makes Meet links and sends invitation emails; Admins may see its status. The app keeps only an encrypted refresh token and never fetches an address from a request (only the fixed Google addresses).
- **Stand-up calls:** Owner and Admin schedule, change and delete them and choose who is invited (a team and/or people). Everyone else sees only the calls they are invited to and can open the link; they do not see the guest list. The link must be an https address on Google Meet or Microsoft Teams.
- **Sprints (ADR-0015, built 11 Dec 2026):** in the hosted edition the server decides. Owner and Admin delete a sprint; changing its details (goal, capacity, retro, spaces) or closing it needs Owner or Admin, or Manage on every space in the sprint's scope (from 12 Dec 2026, owner's decision). A closed sprint cannot be closed again (`409`). A ticket's `sprintHistory` is written only by the server. Reading: a space sprint needs View on the space; a sprint for all spaces (goal, capacity, retro) is for every member but a Guest (owner, 12 Dec 2026).
- **Written stand-up notes (ADR-0013, built 11 Dec 2026):** a person writes and deletes only their own entry, within the server's date from two days back to one day ahead; a Viewer may write, a Guest may only read, and never the organisation notes or a sprint for all spaces (404; owner, 12 Dec 2026). Owner and Admin may delete anyone's entry (moderation) and see who has not written yet. Entries are kept 180 days.
- The tests are in `api/src/access/access.int.test.ts`, `objects.int.test.ts` and `invitations.int.test.ts`.

Roles: **Owner** (organisation), **Admin** (organisation), **Space Admin** (one space), **Member**, **Viewer**, **Guest** (external, only spaces they are added to). People can also be put in **groups** (for example "Managers"), and a group is given one of these roles for the whole organisation or for one space; there is no separate Manager role. Effective role in a space = the highest of the person's organisation role, their space role, and the roles of their groups. ✔ allowed · ✖ denied · ◐ allowed only for own items or as described.

| Action | Owner | Admin | Space Admin | Member | Viewer | Guest |
|---|---|---|---|---|---|---|
| Sign in, view own profile, edit own preferences | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| See and end my own sessions (devices list, sign out one or all others; never another person's) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Change my password (ends my other sessions; needs the current password) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Re-check my password or two-step code before delete space, change role, remove member (`reauth_required` without it, valid 20 minutes) | ✔ | ✔ | ✖ | ✖ | ✖ | ✖ |
| View organisation settings | ✔ | ✔ | ✖ | ✖ | ✖ | ✖ |
| Change organisation settings, SSO, AI providers | ✔ | ✔ | ✖ | ✖ | ✖ | ✖ |
| Viva settings of the organisation (`GET/PUT /ai/settings`: on or off, writes, provider, model, monthly token budget) | ✔ | ✔ | ✖ | ✖ | ✖ | ✖ |
| Raise Viva's monthly token budget above the platform default | ✔ | ✖ | ✖ | ✖ | ✖ | ✖ |
| Delete organisation | ✔ | ✖ | ✖ | ✖ | ✖ | ✖ |
| Invite, disable, remove users | ✔ | ✔ | ✖ | ✖ | ✖ | ✖ |
| Change roles (cannot grant above own role) | ✔ | ✔ | ◐ space roles | ✖ | ✖ | ✖ |
| View audit log | ✔ | ✔ | ◐ own space | ✖ | ✖ | ✖ |
| Create a space | ✔ | ✔ | ✖ | ◐ if enabled | ✖ | ✖ |
| View a space and its tickets | ✔ | ✔ | ✔ (own) | ✔ (member of) | ✔ (member of) | ◐ added only |
| Edit space settings, columns, WIP limits | ✔ | ✔ | ✔ | ✖ | ✖ | ✖ |
| Archive or delete a space | ✔ | ✔ | ◐ archive | ✖ | ✖ | ✖ |
| Create ticket | ✔ | ✔ | ✔ | ✔ | ✖ | ◐ if granted |
| Edit ticket, change status, assign (the person assigned must be an Owner, an Admin, or a member given the space; the server checks it) | ✔ | ✔ | ✔ | ✔ | ✖ | ◐ if granted |
| Delete ticket | ✔ | ✔ | ✔ | ◐ own | ✖ | ✖ |
| Bulk actions | ✔ | ✔ | ✔ | ◐ own tickets | ✖ | ✖ |
| Comment | ✔ | ✔ | ✔ | ✔ | ◐ if enabled | ◐ if granted |
| Edit/delete a comment | ✔ | ✔ | ✔ | ◐ own | ✖ | ◐ own |
| Upload or download attachments | ✔ | ✔ | ✔ | ✔ | ◐ download | ◐ if granted |
| Manage sprints, plan, close | ✔ | ✔ | ✔ | ◐ if enabled | ✖ | ✖ |
| Change a sprint's details (goal, capacity, retro, spaces; hosted edition, 12 Dec 2026: Owner and Admin, or Manage on every space the sprint covers) | ✔ | ✔ | ◐ if Manage on every space of the sprint | ◐ if given Manage on every space of the sprint | ✖ | ✖ |
| Delete a sprint (hosted edition) | ✔ | ✔ | ✖ | ✖ | ✖ | ✖ |
| Close a sprint (hosted edition: Owner and Admin, or Manage on every space the sprint covers) | ✔ | ✔ | ◐ if Manage on every space of the sprint | ◐ if given Manage on every space of the sprint | ✖ | ✖ |
| Write own stand-up note (hosted edition, ADR-0013; the day must be from two days before to one day after the server's date) | ✔ | ✔ | ✔ | ✔ | ✔ | ✖ |
| Read stand-up notes (the scope's spaces or projects must be visible to the reader; a sprint pinned to one space, `sprint:KEY:N`, needs View on it, while `sprint:KEY:all` and the organisation notes are for every member but a Guest) | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ read only, a space, project or one-space sprint they may view |
| Moderate (delete) another person's stand-up note | ✔ | ✔ | ✖ | ✖ | ✖ | ✖ |
| Create/edit roadmaps and dashboards | ✔ | ✔ | ✔ | ✔ own | ✖ | ✖ |
| View roadmaps and dashboards | ✔ | ✔ | ✔ | ✔ (permitted spaces only) | ✔ | ◐ |
| Manage projects and teams | ✔ | ✔ | ◐ own space | ✖ | ✖ | ✖ |
| Use Viva (read) | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ |
| Viva write actions (after confirm; as the person, so the same limits as editing by hand; the ticket rows are marked `via: viva`) | ✔ | ✔ | ✔ | ✔ | ✖ | ◐ |
| Receive a Viva preview (`POST /ai/message` proposes only for spaces the person may edit; a preview is stored for 10 minutes, at most 5 waiting) | ✔ | ✔ | ✔ | ✔ | ✖ | ◐ |
| Confirm a Viva preview (`POST /ai/confirm`: only the person it was made for, and Edit on every space it touches is checked again at confirm; a Guest needs an Edit grant on the space) | ✔ | ✔ | ✔ | ✔ | ✖ | ◐ |
| Undo what Viva did (`POST /ai/undo`: only the person who confirmed, within 24 hours, once, with Viva on but not needing writes on; Edit on every space involved is checked again at undo; refused with 409 when a ticket changed since; the status goes back under the hand-edit status rule for the person's level now, so Edit cannot undo into a status only Manage may set: 400) | ✔ | ✔ | ✔ | ✔ | ✖ | ◐ |
| Export data | ✔ | ✔ | ◐ own space | ◐ own view | ✖ | ✖ |
| Run import | ✔ | ✖ (separate break-glass role) | ✖ | ✖ | ✖ | ✖ |

## Rules
- A role never exceeds what the identity provider and Lira membership allow; disabled users have no access regardless of any cached session.
- Results of search, dashboards, exports and AI context only include data in spaces the caller can view.
- Every denied attempt on an object the caller can see exists in a log; for objects they must not know about, the API returns `404`.
- Any change to this table needs product-owner and security-lead approval and updates the tests in the same change.

## Ticket status moves (decided 13 Nov 2026, built 5 Dec 2026)
Manage on the space (Owner, Admin, or a Manage grant, the "Space Admin" above; a "Managers" team is given Manage) creates a ticket in any status and moves it anywhere. Edit (a Member or Guest given the space) creates only in Backlog or To Do and moves one step forward or back (Done to In Progress reopens). A Viewer cannot change tickets at all (403). The server decides (`api/src/tickets/statusRules.ts`, tests in `tickets.int.test.ts`); the screens only hide what it would refuse.

## Open items
The tables for groups are not in `../01-architecture/LLD.md` yet.

Guest scope at launch; whether Members may create spaces; whether Viewers may comment.
