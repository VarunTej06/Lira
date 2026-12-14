# Manual test checklist (after the code-quality and component refactor)

Use this once after the 9 Nov 2026 refactor, and again before any release until browser tests (Playwright) exist.
No behaviour was meant to change anywhere. **If anything looks or acts different from before, that is a bug: note the screen, the steps and what you saw.**

How to run it
- Use a **copy** of your workspace if you can (`LIRA_DATA_DIR`), or accept that testing edits `data/`.
- Start with `npm run dev` in `lira-app/`. Test in **dark and light mode** (Settings, Appearance) for sections marked ◐, and walk the main screens once in each of the six palettes (section A26).
- Open the browser console once (F12): there should be **no red errors** while you work through the list.
- Tick each box. "Expect" says what you should see.
- The same cases are in `Lira-manual-test-cases.xlsx`. After adding a section here, copy it into the workbook with `python docs/04-quality/sync-manual-cases.py A25` (workbook closed in Excel).

---

## A. The screens that were reworked (A1–A33)

### A1. Ticket popup (open any ticket)  ◐
The popup keeps an unsaved copy ("draft") of the ticket. This is the riskiest change.
- [ ] Open a ticket. Expect: title, description, status, priority, assignee, labels, dates all as saved. Nothing says "unsaved".
- [ ] Change the **priority**, then press **Save changes**. Expect: popup closes, "Changes saved" card appears, board shows the new priority.
- [ ] Open the same ticket, change nothing, press **Save changes**. Expect: it just closes; **no** "saved" card.
- [ ] Change the title only, close with **X**. Expect: "Discard changes?" with *Discard changes* and *Keep editing*. *Keep editing* keeps the popup; *Discard* closes and the ticket is unchanged.
- [ ] Repeat with **Escape** and with a click outside the popup. Expect: same prompt when there are changes, plain close when there are none.
- [ ] Clear the title and Save. Expect: "Title needed" message, nothing saved, popup stays.
- [ ] Change **type** Task to Bug. Expect: history shows "changed issue type from Task to Bug" after saving.
- [ ] Change type to **Epic** on a ticket that has a parent. Expect: the parent/epic link disappears.
- [ ] Change a ticket **with child tickets** to **Subtask**. Expect: a "Convert to subtask" question; *Convert* works, cancelling keeps the type; after Save the children are detached.
- [ ] Pick a **parent/epic** from the parent control, then clear it. Expect: the parent shows, then disappears; "Epic" shown correctly for task under epic.
- [ ] Turn **Blocked** on, choose one or two blocking tickets, Save. Expect: Blocked pill shows; the blocking tickets show "blocks"; turning it off removes both.
- [ ] Add a **comment** (Ctrl+Enter also sends). Expect: saved **at once** (no Save needed), appears in history.
- [ ] Edit your own comment. Expect: the new text is saved at once. Another person's comment cannot be edited.
- [ ] Add a **child ticket** from the popup. Expect: it appears under the ticket with the same assignee; progress bar updates when you finish children.
- [ ] Open ticket A, then ticket B. Expect: B shows its own data; none of A's edits leak into B.
- [ ] **Delete** a ticket (More menu). Expect: confirmation, then the ticket is gone.
- [ ] While the popup is open, scroll the page behind it. Expect: the page behind does not scroll; after closing it scrolls again.

### A2. Create ticket dialog  ◐
- [ ] Open **Create** from the top bar. Expect: "Create Issue in <space>"; Title field focused; status "To Do"; priority "Medium"; current sprint selected and marked "(current)".
- [ ] From a board column "+ Add", Expect: status matches that column.
- [ ] From the **Sprints** page "Add ticket": Expect: a **Space** picker is shown and required; parent list says "Select a space first…" until a space is chosen.
- [ ] Click **Create Issue** with an empty title. Expect: "Title is required".
- [ ] Type **Epic**. Expect: parent control replaced by the "Epics are top-level" note, and the **Sprint** field disappears.
- [ ] Type **Task / Bug**. Expect: "Epic (optional)" list of the space's epics, or "No epics in <space> yet".
- [ ] Type **Subtask** with no parent, then Create. Expect: "Choose the task this subtask belongs to". With a parent, it saves.
- [ ] Fill title, priority High, labels "a, b", due date, description with bold text, Create. Expect: ticket appears on the board with those values and the key of the space.
- [ ] After creating, open Create again. Expect: the form is **empty** again.
- [ ] Press **Cancel** after typing. Expect: closes; reopening shows an empty form.
- [ ] Check the **suggestions** under the title (duplicates, labels, likely epic) still appear while typing.

### A3. Rich text editor (ticket description, comments)  ◐
- [ ] In a description: bold, italic, underline, strikethrough, bullet list, numbered list, checkbox list, quote, code. Expect: each works and the button highlights while the cursor is inside it.
- [ ] **Text style** menu: Normal, Heading 1, 2, 3. Expect: menu closes after choosing; clicking elsewhere also closes it; the button shows the current style.
- [ ] **Text colour** and **Highlight** menus: eight and six swatches; choosing applies; **Escape** closes the menu.
- [ ] **Link**: select text, add a web address, apply; then clear it. Expect: link added, then removed.
- [ ] **@mention**: type @ and pick a person. Expect: mention chip appears.
- [ ] **Add attachment** (paperclip): add a file, a picture, a web link. Expect: picture appears in the text; file/link appear as links; all join the ticket's Attachments.
- [ ] **Paste a screenshot** (Ctrl+V). Expect: it is inserted as a picture named "screenshot-<time>".
- [ ] Drag a file into the editor. Expect: inserted like the paperclip.
- [ ] Add a file **over 2 MB**. Expect: "File not stored" message; the name stays in the text.
- [ ] Click a stored file link in a saved description. Expect: it downloads.
- [ ] **Undo / Redo** buttons are greyed when there is nothing to undo; work after typing.
- [ ] **Comments** use the short toolbar (no Text style, colour, highlight, quote, code, clear formatting). Expect: that is all that is missing.
- [ ] Saved comments display **read-only** with no toolbar.
- [ ] Open another ticket while editing. Expect: the editor shows the other ticket's text.

### A4. Roadmap: item dialog  ◐
- [ ] Open a roadmap and **Add item**. Expect: title "Add roadmap item (epic)", button "Add item".
- [ ] Banner offers **Create a new epic in <space>** or **Use an existing epic**. With *existing*, the list shows only epics of that space that no other item uses; choosing one fills an empty title.
- [ ] A roadmap **without a space** with "new epic": red warning and Add item disabled.
- [ ] Add item is disabled for: empty title, end before start (message shown), "+ New lane…" with no name, "existing epic" with none chosen.
- [ ] Choose **+ New lane…**, name it, save. Expect: the lane appears.
- [ ] Open an existing item with an epic. Expect: "This item is the epic LIRA-n" and **Open epic** works; status note "(follows the epic on the board)".
- [ ] Change the **status** of an existing item, save. Expect: the epic's board status follows.
- [ ] **Checklist**: add (button and Enter), tick, remove; "x/y done" updates; blank entries ignored. Expect: the progress slider is locked when a checklist exists.
- [ ] A checklist saved under a task shows the **task link**; clicking opens it.
- [ ] **Depends on**: tick and untick other items; each row shows "ends <date>". Save and reopen: ticks kept.
- [ ] **Remove** on an existing item asks first; none on a new item.
- [ ] **Cancel** closes without saving.

### A5. Roadmap: planner view
- [ ] Open a roadmap, **Planner**. Expect: lanes, epic bars and ticket chips as before, milestone lines, today line.
- [ ] Summary line: "N tickets shown · M without a due date".
- [ ] Ticket **without a due date** has a dashed border; with a date, solid. Hover titles say "Due ..." or "No due date: drag to schedule".
- [ ] **Click** an epic bar. Expect: the item dialog opens (a plain click must not move it).
- [ ] **Click** a ticket chip. Expect: the ticket popup opens.
- [ ] **Drag** an epic bar a few days. Expect: a small tip shows the new dates while dragging; on release the dates change, length stays the same.
- [ ] Drag the **left edge** and the **right edge**. Expect: only that end moves.
- [ ] Drag a **ticket chip** to another day. Expect: its due date changes.
- [ ] Drag near the left or right edge. Expect: the calendar scrolls.
- [ ] Right mouse button does nothing. Collapse and expand lanes and epics; **+ add ticket** under an epic still works.

### A6. Sprints page  ◐
- [ ] Open **Sprints**. Expect: four tabs (Sprint, Planning, Reports, Epics); Sprint selected; Burndown and Velocity charts.
- [ ] Switch through all four tabs and back. Expect: content changes each time; the underline slides.
- [ ] Pick a **past sprint with unfinished tickets**. Expect: blue prompt "<sprint> ended with N unfinished ticket(s)"; **Carry over and close** opens the close dialog.
- [ ] A yellow notice when unfinished tickets sit in **ended sprints**; **Move to <current sprint>** moves them and shows a toast.
- [ ] Tick tickets in the list. Expect: a blue bar "N selected" with **Move to** (sprint list), **Next sprint**, **Clear**.
- [ ] **Jump to a space** buttons (all-spaces view only) show counts and open the space.
- [ ] A space's own **Sprints tab** (locked to one space): no "Jump to a space", only that space's tickets.
- [ ] **Edit spaces** for a sprint: dialog "Spaces in <sprint>"; Save shows "Sprint spaces updated"; Cancel discards.
- [ ] Switch sprint or space. Expect: selection and filters reset.

### A7. Create sprint dialog  ◐
- [ ] **Create sprint**: starts on Monthly with the first free month chosen; twelve months shown, marked Current / Already planned / Free.
- [ ] Choose a month already planned. Expect: button reads **Open sprint**.
- [ ] **Weekly**: start date and name; preview shows "Nov 9 – Nov 15 · 7 days".
- [ ] **Number of days**: day count field plus a full-width name; 0 and more than the maximum disable Create.
- [ ] Choose a start that **overlaps** an existing sprint. Expect: red "Overlaps the sprint starting ..." and Create disabled.
- [ ] Type a **goal**, pick only some spaces, Create. Expect: the goal shows on the sprint; only those spaces can add tickets.
- [ ] Close and reopen. Expect: the form starts fresh.

### A8. Viva (floating chat)  ◐
- [ ] Ask "Show blocked tickets". Expect: a normal answer with suggestion chips; clicking a chip sends it.
- [ ] "Move LIRA-n to done". Expect: a **refined goal** box, then **Confirm / Cancel** buttons.
- [ ] Confirm. Expect: "Confirmed", the ticket moves, and **Undo (1 ticket)** appears; Undo restores it and shows "Undone".
- [ ] Cancel another one. Expect: "Cancelled, nothing changed".
- [ ] "Create a bug called test": preview shows the space and any duplicate; confirm creates it; the reply has an **Open** link to the ticket.
- [ ] "Break down LIRA-n into subtasks": four subtasks listed in the preview; Docker/Kubernetes/CI/interview/exam words give matching subtasks.
- [ ] "Plan next sprint from my backlog": preview lists tickets that fit the capacity.
- [ ] "Build me a sprint health dashboard": reply has **Open dashboard**.
- [ ] "Show tasks in AP" (any space key or name): the right space is recognised.
- [ ] In the small **info** chat (read-only mode), ask it to change something. Expect: "Read-Only Mode" message pointing to the agent.
- [ ] With a model configured (Settings): questions go to the model; changes still use confirm and undo.

### A9. Filter dropdowns (Priority, Status, Labels, sprint)  ◐
- [ ] Open each. Expect: checkbox list; count badge on the button once something is ticked; button highlights.
- [ ] **Labels** has a search box; typing narrows; "No match" when nothing fits.
- [ ] **Clear** link clears only that filter.
- [ ] Open one near the **bottom** of the window. Expect: it opens **upward** and fits; near the top it opens downward; never wider than the window.
- [ ] **Escape**, a click elsewhere, resizing the window, and scrolling the page close it; scrolling inside the list does not.
- [ ] Sprint filter (single choice): radio buttons, choosing closes it, button shows "Sprint: <value>".

### A10. Filters page (results table)  ◐
- [ ] Open **Filters**. Expect: "Showing X of Y work items".
- [ ] Headings **Key, Summary, Status, Priority, Updated** sort when clicked (again reverses); Type, Space, Assignee do not.
- [ ] Click a **row**: popup opens. Click the **space chip**: the space opens, not the ticket.
- [ ] Labels show up to three, then "+N". Blocked tickets have a red Blocked badge. Status badge colours: Done green, In progress amber, To do blue, other grey.
- [ ] Assignee shows initials avatar and name, or "Unassigned".
- [ ] Filters matching nothing: "No work items matched your filters" and **Reset all filters** works.
- [ ] Open the page from a preset in the Filters menu of the top bar. Expect: the preset applies once and is not re-applied after you change filters.

### A11. Confirm / alert / prompt dialogs  ◐
- [ ] Trigger a **delete** (ticket, space or dashboard). Expect: red warning icon, main button says **Delete**, Cancel works.
- [ ] Trigger a plain yes/no (for example Discard changes). Expect: button says what the caller named it (or **Confirm**).
- [ ] Trigger a notice (for example "Title needed"). Expect: blue "i" icon, one **OK** button.
- [ ] Trigger a question with a text box (for example rename or new lane). Expect: pencil icon, text box focused, **Enter** confirms, empty or Cancel gives nothing.
- [ ] **Escape** and a click outside: a notice counts as seen, a question as "no", a text prompt as cancelled.

### A12. Date picker (any date field)  ◐
- [ ] Click a date field. Expect: calendar opens under the field; on a field near the bottom of the window it opens **above**; never off the left or right edge.
- [ ] Pick a day. Expect: the field shows it and the calendar closes. Month and year arrows and chooser work; Monday is the first column.
- [ ] A field that allows clearing shows a small **x**; clicking it empties the date without opening the calendar.
- [ ] **Escape**, a click elsewhere, resizing or scrolling the page close the calendar. A disabled field does not open.

### A13. Project page header
- [ ] Open **Projects**, then a project. Expect: "All Projects / <name>" at the top; **All Projects** goes back.
- [ ] **Create Issue** (top right) opens the create dialog with status To Do.
- [ ] Banner shows initials in the space colour, name, key, category (if any), description (or the default text), lead, "Created <date>".
- [ ] The **Space** button opens that space; a project with no space says "No linked space".
- [ ] Six tabs: Overview, Board, Tickets, Sprints, Technical Details, Settings. The open one is blue; **Board and Tickets show the ticket count**; each tab opens its content.

### A14. Ordering, search and board columns
- [ ] Board and list: sort by each option (rank, priority, due date, updated, key, title). Expect: same order as before; tickets without a due date last.
- [ ] Top-bar search finds by key, title, label and assignee; the best match comes first.
- [ ] Drag a ticket **between** two others, to the top and to the bottom of a column. Expect: it stays where dropped after reload.
- [ ] Board search/priority/label filters hide the right cards; empty columns say so.

### A15. Notifications and sprint reports
- [ ] Bell: overdue, due soon, blocked and assigned-to-me tickets are listed, newest relevant first; the count matches.
- [ ] **Reports** for a sprint: scope added, removed and carried-over tickets listed under the right heading; totals match the board.

### A16. Roadmap timeline header
- [ ] Zoom **Weeks, Months, Quarters**. Expect: months/years on top, weeks (Monday dates), month names or Q1-Q4 below; widths line up with the bars and today line.
- [ ] A range that starts mid-month or mid-quarter: the first and last cells are shorter, not misaligned.

### A17. Board bar, sidebar menus and roadmap page header  ◐
- [ ] Board bar: search box (with the small x), "me" avatar filter, Priority / Status / Labels dropdowns, **Clear filters**, **Group** menu all work as before.
- [ ] Board bar **...** menu: Board settings, Space settings, Hide/Unhide, Archive/Unarchive (menu closes first), WIP limits (label opens settings, switch turns them on/off), Bulk actions, Export view to JSON.
- [ ] Sidebar: hover a space, press its **...** button. Expect: menu opens under it (above if the space is near the bottom), stays inside the window, closes on scroll or resize; star, settings, hide, archive, delete all work. Same for project and sprint rows.
- [ ] Sidebar sections: the header count, the **+** button and minimise/expand animation still work.
- [ ] Roadmap page header: name, "Epics in <space>" (or the picker when none), description, **Export CSV** (file named after the roadmap and the day), **Milestone**, **Add epic**, and the **...** menu (Rename, Edit description, Delete with confirmation).
- [ ] Roadmap page: the red/amber banner "N dependency problem(s)" only when an epic starts before something it depends on ends; the notice bar (created/linked epic or error) can be dismissed.
- [ ] Sprint planning: backlog on the left, sprint on the right; drag across, + and −; capacity box, bar colour (green, amber from 90 %, red when over), over-committed warning, "no story points" warning; a closed sprint is read-only.
- [ ] Dashboards: **Add widget** gallery (search, ticks after adding), widget **settings** (title, what to count, group by, list, limit, weeks, own filters), **Alerts**, **Weekly snapshot** and the tickets-behind-a-number popup.
- [ ] App start: the "Initializing Lira" screen shows briefly, then the app; creating a ticket from a project page preselects the project's space; deleting a project keeps its tickets.

### A18. Reports, calendar, roadmaps list, filters page, sprint summary, dashboard header  ◐
- [ ] **Reports** (board ... menu or space actions): four numbers on top (Total, Done, In Progress, Story Points with rates), a "N high priority" flag only when there are some, **Status Breakdown** and **Priority Distribution** tabs switch the donut, the legend and the bars; the progress sentence changes at 40 % and 75 %; an empty space says "No issues on board".
- [ ] **Calendar** view: month and year in the title, the chooser jumps to any month (Escape and an outside click close it), **Today**, previous and next month; weeks start on Monday; today is tinted; tickets sit on their due day with the right colour (done green, blocked red, in progress blue, high priority red); "+N more" expands and "Show less" folds.
- [ ] Calendar: drag a ticket onto another day (due date changes, "Drop on a day to schedule" shows while dragging) and drag one from **Without a due date** onto a day; the tray folds and unfolds; "Every ticket has a due date." when none are left.
- [ ] **Roadmaps** list: four tiles, tabs **Active / Starred / Archived** with counts, search (name, description, space key), sort (Recently updated, Name, Progress), empty states ("No roadmaps yet" with a Create button, "No roadmaps match").
- [ ] Roadmap card: space or "No space", description, progress and status chips, lanes, dates, next milestone ("5d: Launch"); click or Enter opens it; the star toggles without opening; the **...** menu has Rename, Duplicate, Archive/Unarchive, Delete (asks first) and closes on a click elsewhere.
- [ ] **Filters** page controls: search box with x, four presets with counts, "N of M" and Reset, and the six dropdowns (Space, Status, Priority, Type, Assignee, Tags & Team) each with its summary text, a tick on chosen values, only one open at a time.
- [ ] **Sprint** summary: name, dates, days left, Closed badge and date, spaces and **Edit**, **Create ticket** (hidden for a past sprint), **Complete sprint** / **Retrospective**, goal box (Save and Cancel appear after a change, Enter saves), progress bar with a "today" mark, six status tiles.
- [ ] Sprint ticket box: heading with fold button, select-all (half-ticked when some are ticked), title and colour follow the Status filter, count "N of M" when filtered, tickets ordered In progress, To Do, Backlog, Done.
- [ ] **Dashboard** header: click the name to rename (Enter saves, Escape cancels), star, alert badge, Customise, Add widget, Alerts, Snapshot, **Export** (PNG, Print, Markdown, JSON file named after the dashboard), **Share**, **...** (Duplicate, Delete with confirmation); a missing dashboard shows "This dashboard does not exist".
- [ ] Ticket popup: quick actions (**Child issue** asks for a title; not on subtasks), parent pill opens the parent, title click-to-edit (Enter saves, Escape cancels), description, **Attachments** count includes files from comments, **Child work items** progress bar (epics and tasks only), checklist (tasks only).
- [ ] Project page tabs and header (see A13) and the sidebar **Spaces** list: choosing a space keeps your tab when you are already inside a space.

### A19. Documents, list view, project cards, create-ticket hints
- [ ] **Documents & Notes** (space actions): the template names the space the first time; typing shows "Unsaved changes" and the word and character counts; **Save** saves, shows a saved card and closes; **Ctrl+S** saves without closing; Done closes.
- [ ] Documents: **Bold, Italic, Heading, Bullet, Checklist, Code** wrap the selected text (or the word "text") and keep it selected; **Copy** says "Copied!"; **Export .md** downloads `<KEY>-docs.md`; **Reset** asks first and restores the template.
- [ ] Documents **Preview**: headings, bullets, numbered items, checklist ticks (done ones struck through) and paragraphs are drawn; an empty note says "This document is empty."
- [ ] **List** view (space tab): sort by clicking any heading (again reverses; the arrow shows the direction), the search box filters by key, title and assignee, the board filters apply, labels show three and "+N", Blocked badge, empty state text.
- [ ] List view paging: 10 / 15 / 25 / 50 rows per page, "Showing a–b of n", Prev and Next stop at the ends, sorting or searching returns to page 1.
- [ ] **Projects** grid cards: name, key, category, description (or default text), space tag (or "Unlinked Space"), lead initials, "N issues (M done)" with the bar; clicking opens the project, the standup button does not.
- [ ] **Create ticket** hints under the title: possible duplicates (clickable), label chips (hidden once typed), a priority chip only when it differs, an epic chip only for tasks and bugs; clicking a label adds it to the comma-separated list.
- [ ] Notifications bell, "show me <ticket>" in Viva (title, space, type and priority, status, people, due date, parent epic, subtask progress, description preview), and board tab/page links (browser Back and Forward, refresh on a shared link) still work.

### A20. Capacity tab of a space
- [ ] Open a space, then **Capacity**. Expect: one row per person, busiest first, with total, To Do, In Progress, Blocked, Done, overdue and story points (a ticket with no points counts as 1); unassigned work shows as "Unassigned".
- [ ] Team totals at the top (tickets, done, in progress, points, overdue) match the sum of the rows.
- [ ] Quick chips (**Mine, In progress, Blocked, High priority, Overdue**) each narrow the list correctly; picking a person narrows to them; "Clear" shows only while a filter is on.
- [ ] The board bar filters (search, "me", Priority, Status, Labels) also narrow this view; an overdue ticket is one that is not done with a due date in the past.
- [ ] Group by **Status** (five columns, Blocked is the flag), **Priority** (low and lowest together), **Assignee** and **Epic / Parent** (progress per epic, an epic with no children shows 100 % when done, else 0 %); points and shares add up.

### A21. Themes and light palettes (13 Nov 2026; more palettes were added later, see A26)  ◐
Reference screens: `docs/04-quality/ui-references/`.
- [ ] Settings, Appearance. Expect: a Dark and a Light card, each showing its three colours; Dark is selected in a new workspace; there is no accent colour picker.
- [ ] Choose **Light**. Expect: "Choose a light palette" appears with **Sorrel** (selected) and **Fawn**; the page behind does not change; "Not saved yet" shows.
- [ ] Pick **Fawn**, **Save**. Expect: cream page, brown navigation and text, baby blue buttons with brown labels; the dialog closes.
- [ ] Reopen, pick **Sorrel**, **Save**. Expect: off-white page, sage frame and navigation, tomato red buttons with white labels.
- [ ] Choose **Dark**, **Save**. Expect: black page, silver text, yellow buttons with black labels.
- [ ] Choose another theme or palette, then **Cancel**. Expect: nothing changes; reopening shows the saved choice.
- [ ] Gear menu, System settings. Expect: choosing Light shows the light palettes; Save applies the choice.
- [ ] Reload the page, and open Lira in a browser that has never opened it (dev server running). Expect: the saved theme and palette are shown from the first moment.
- [ ] In each theme walk the board, list, calendar, summary, sprints, roadmaps, dashboards, filters, projects, For you, a ticket popup and the Viva chat. Expect: no white label on a yellow or baby blue button, no leftover navy bars or purple gradients, every text readable.

### A22. Space icons, app switcher and sidebar speed (13 Nov 2026)  ◐
- [ ] Sidebar, board header, summary, filters, calendar, projects, For you. Expect: every space shows a line icon like the navigation icons; no emoji anywhere.
- [ ] A space created before this change. Expect: it shows the icon that matches its old emoji (clipboard, trophy, book ...), or a folder.
- [ ] Create space (sidebar +) and Create project with a new space. Expect: a grid of 24 line icons, the chosen one highlighted and shown in the preview; the new space appears with that icon.
- [ ] Edit a space, change only its name, save. Expect: its icon is unchanged.
- [ ] Space dropdowns (create ticket, sprint filter, all tickets) and Viva's answers. Expect: the space name without an emoji in front.
- [ ] Start-up screen and Settings, Plan. Expect: both say v3.4.
- [ ] Logo (top bar, start-up screen, browser tab). Expect: a hexagon holding a gold open book; on load the left page settles with a small shake, then the right page; it does the same when the logo is hovered, and keeps moving while Liraspaces starts. With "reduce motion" on in the system it stands still.
- [ ] Avatars (top right, board cards, ticket popup, filters, capacity). Expect: all in the button colour of the theme, with a readable label.
- [ ] Collapse and expand the sidebar several times on a full board. Expect: it slides quickly, without stutter, and the rows do not jump or re-wrap while it moves.

### A23. Ticket popup: child issues, links, comments, labels (13 Nov 2026)  ◐
- [ ] Open an epic. Expect: a "Child issues" section right below Attachments, saying "No tickets linked." when it has none; a "Linked issues" section below it.
- [ ] Epic, **Child issue**. Expect: a dialog listing only the other tasks of the space (not bugs, subtasks or tasks already under it), with a box to name a new task.
- [ ] Type a name and press Enter. Expect: the dialog closes and the new task is listed under Child issues, in To Do.
- [ ] Open that new task. Expect: its Parent is the epic; it has its own Child issue button, which offers and creates subtasks.
- [ ] Epic, Child issue, tick two existing tasks, **Add as child issues**. Expect: both appear under Child issues; each shows the epic as Parent.
- [ ] Open a subtask. Expect: no Child issue button and no Child issues section; Link issue is there.
- [ ] **Link issue**. Expect: every other ticket is offered, of any type, status (also Done) and space; search and the type chips narrow the list.
- [ ] Tick three tickets. Expect: each gets a dropdown with relates to, blocks, is blocked by, duplicates. Choose a different one for each, **Link tickets**. Expect: all three are listed under Linked issues with their relation; "You have unsaved changes" shows.
- [ ] **Save changes**, then open each linked ticket. Expect: "relates to" shows on both; the ticket this one blocks is switched to Blocked and shows "is blocked by" this one; the ticket this one is blocked by shows "blocks"; the duplicated ticket shows "is duplicated by".
- [ ] Choose "is blocked by" for a ticket. Expect: the Blocked switch of this ticket turns on with that ticket listed.
- [ ] Remove a link with its X, Save changes. Expect: the link is gone from the other ticket too; a ticket that was blocked only by this one is unblocked.
- [ ] Link a ticket, then close the popup and choose Discard changes. Expect: no link on either ticket.
- [ ] Write a comment, do not press its Save, press **Save changes**. Expect: a dialog with Save comment, Discard comment and Keep editing.
- [ ] Choose **Save comment**. Expect: the comment and the ticket are saved and the popup closes. Reopen: the comment is there.
- [ ] Repeat and choose **Discard comment**. Expect: the ticket is saved, the comment is not, the popup closes.
- [ ] Repeat and choose **Keep editing** (or press Escape). Expect: nothing is saved, the popup stays open with the comment still in the box.
- [ ] Write a comment and close the popup with X. Expect: "Discard changes?" is asked.
- [ ] Paste a very long text (several pages) as a comment and save it. Expect: all of it is saved.
- [ ] In the comment box and in the description, type a slash. Expect: "/" is typed; the cursor stays in the box and the search box does not take over. Outside any text box, "/" still jumps to search.
- [ ] Below the comment box. Expect: only Cancel and Save; the line about pasting screenshots and Ctrl+Enter is gone.
- [ ] Labels in the ticket popup: press + Add, type a label, press Enter; type another, press comma. Expect: each is added and the cursor stays in the box; Escape closes the box; the same label is not added twice.
- [ ] Create ticket dialog: type a label and press Enter in the Labels box. Expect: the ticket is not created; a comma is added so the next label can be typed.
- [ ] Add a label to an epic, Save changes. Expect: its tasks, their subtasks and the bugs under any of them show the label, with a dashed outline and no X.
- [ ] Add a label to a task (not its epic), save. Expect: its subtasks and bugs get it; the epic and the other tasks do not.
- [ ] Remove the label from the epic, save. Expect: it is gone from everything below, except where it was also typed on the ticket itself.
- [ ] Create a ticket with a parent chosen, and a child with Child issue. Expect: both have the labels of the parent straight away.
- [ ] Change a ticket's Parent to another epic, save. Expect: it loses the old epic's labels and gets the new one's.

### A24. New-ticket status and space colours (13 Nov 2026)  ◐
- [ ] Create ticket dialog. Expect: Status offers only Backlog and To Do.
- [ ] Board, "+ Add" in the In Progress or Done column. Expect: the dialog starts on To Do. "+ Add" in Backlog starts on Backlog.
- [ ] Ask Viva to create a ticket "in progress". Expect: the ticket is created in To Do.
- [ ] Create space, and Create project with a new space. Expect: no colour swatches; an icon grid only.
- [ ] Sidebar, board header, summary, filters, calendar, projects, For you, sprint planning. Expect: every space tile and chip uses the colours of the theme; no space has a colour of its own.
- [ ] Edit an existing space and save. Expect: nothing about its look changes.

### A25. Roadmap layout (13 Nov 2026)  ◐
- [ ] Open a roadmap. Expect: one strip with the four numbers and the status bar, and the timeline directly below the toolbar, not at the bottom of the page.
- [ ] Timeline with a short roadmap (a month or two). Expect: the calendar spans the whole panel, with no empty area to the right; bars are wide enough to tell apart.
- [ ] Switch Weeks, Months, Quarters. Expect: the calendar still fills the panel in each; only the header rows change for a short roadmap.
- [ ] A long roadmap (a year or more) in Weeks. Expect: it keeps its scale and scrolls sideways.
- [ ] Look at the first and last dates. Expect: the calendar starts a few days before the first item and ends a few days after the last; no empty months.
- [ ] Several milestones close together. Expect: their labels sit in separate rows and none overlaps another; the milestone row grows as needed.
- [ ] Collapse and expand the sidebar, and resize the window. Expect: the calendar re-fits the new width.
- [ ] Drag a bar, and drag its edge. Expect: it follows the pointer day by day and lands on the day shown, as before.
- [ ] Planner. Expect: it fills the panel the same way; dragging an epic bar or a ticket chip lands on the day under the pointer.
- [ ] Today button. Expect: today's line is in view.

### A26. Six palettes (14 Nov 2026)  ◐
Reference screens: `docs/04-quality/ui-references/`.
- [ ] Settings, Appearance, Dark Mode. Expect: "Choose a dark palette" with Pace (selected in a new workspace) and Blackridge.
- [ ] Pick **Blackridge**, Save. Expect: jet black page, smoke grey secondary text, cherry red buttons with white labels.
- [ ] Choose Light Mode. Expect: four palettes: Sorrel, Fawn, Mossgrove, Tidewell.
- [ ] Pick **Mossgrove**, Save. Expect: white cards on a pale green page, emerald navigation and links, tangerine buttons with dark green labels.
- [ ] Pick **Tidewell**, Save. Expect: pearl white page, ink navy navigation and text, electric coral buttons with navy labels.
- [ ] Pick Blackridge for dark, switch to Light and pick Tidewell, switch back to Dark without saving. Expect: Blackridge is still the one picked; each mode remembers its own choice.
- [ ] Save in Light, later switch to Dark and save. Expect: Dark comes back in the dark palette you last saved, and Light later in the light one.
- [ ] Gear menu, System settings. Expect: the palette pills are those of the chosen mode (two for dark, four for light) and Save applies the choice.
- [ ] Reload the page in Blackridge, Mossgrove and Tidewell. Expect: each comes back as saved.
- [ ] In each of the three new palettes walk the board, a ticket popup, sprints, roadmaps, dashboards, filters and the Viva chat. Expect: every label on a button is readable, links are readable, and no screen falls back to another palette's colours.

### A27. Flat design pass (18 Nov 2026)  ◐
- [ ] Open the board, a ticket popup, a dropdown, a dialog and Viva in any palette. Expect: no drop shadows anywhere; panels are separated by borders and surface steps; nothing glows.
- [ ] Hover buttons, cards, icons and the Viva button. Expect: colour changes only; nothing grows, slides or tilts.
- [ ] Look at dialog backdrops. Expect: a plain dim layer, no blur behind it.
- [ ] Look at corners. Expect: small, even rounding everywhere; nothing pill-shaped except round avatars and dots.
- [ ] Open Viva. Expect: a flat panel in the navigation colour, the product mark as its picture, no sparkle icon, no glow, no purple.
- [ ] Look at epics, labels, categories and anything that used to be purple. Expect: the accent colour of the palette in use, or ochre for epics.
- [ ] Look at status colours (red, green, amber, blue) in light and dark palettes. Expect: four muted hues only, readable on every page colour.
- [ ] Calendar view and the roadmap Now/Next/Later board. Expect: no coloured stripe down the side of a card; a thin full outline or a small coloured dot instead.
- [ ] A blocked ticket. Expect: the flames still rise, with a flat outline instead of a glow.
- [ ] Read any message from Viva, the standup agenda and the sprint report. Expect: no em dashes.
- [ ] Reload the page with a slow connection (browser tools, Slow 3G). Expect: a grey skeleton of the app while it starts, then the real screen; with "reduce motion" on, the skeleton does not pulse.
- [ ] Open Dashboards, Roadmaps, Projects, Sprints and Filters for the first time. Expect: a grey page skeleton for a moment, then the page.
- [ ] Open a ticket for the first time after loading, and Viva. Expect: both open correctly (they load when first used).

### A28. Top bar and quick page changes (18 Nov 2026)  ◐
- [ ] Look at the top bar. Expect: no nine-dot app switcher; the Lira mark and name sit alone at the left, on the page colour, not in the dark box.
- [ ] Look at the dark box. Expect: it holds only Your work, Filters, the search field and Create, centred on the screen.
- [ ] Look at the right side. Expect: the bell, the settings gear and your avatar sit outside the box, each in its own dark circle; PC Saved has no circle and is readable in every palette.
- [ ] Open Your work, Filters, the bell and the account menu. Expect: each panel opens under its control and closes on Escape or a click outside.
- [ ] Click Projects, Sprints, All tickets and Roadmaps one after another, quickly. Expect: the highlight in the sidebar keeps up (about a tenth of a second per step) and each page appears at once, without a long grey skeleton after the first second of use.
- [ ] Narrow the window to phone width. Expect: the mark, the box (search and Create) and the three circles all fit with no sideways scroll.
- [ ] Open Viva from its round button at the bottom right, and Backup from Settings. Expect: both still work now that the switcher is gone.

### A29. Sidebar rows all the same size (18 Nov 2026)  ◐
- [ ] Look down the left sidebar: For you, Projects, Sprints, All tickets, Roadmaps, then spaces, projects and sprints. Expect: every row has the same height, the same text size and weight, and the icons line up in one column.
- [ ] Hover a space, a project and a sprint. Expect: the row keeps its size and the "..." button appears at the right without moving the name much.

### A30. Name and logo: Liraspaces (19 Nov 2026)  ◐
- [ ] Look at the browser tab on any page. Expect: the title ends in "Liraspaces" (for example "Board · Liraspaces"), and the icon is the hexagon with the gold book. In a dark browser theme the hexagon is cream; in a light one it is navy.
- [ ] Look at the top bar, the empty home screen and the start-up screen. Expect: the hexagon logo, with the name "Liraspaces" next to it in the top bar and on the home screen, and "Initializing Liraspaces v..." at start-up. The top bar name still fits on one line at a narrow window.
- [ ] Open Settings. Expect: the title "Liraspaces Settings & Administration" and, under About, "Liraspaces Community Edition v...".
- [ ] Read the Share window, the account menu's Log out message, the Devices tab, the Dashboards, Roadmaps and attachment messages, and Viva's example prompt. Expect: they say "Liraspaces" where they mean the app.
- [ ] Open the space, projects and roadmap that you named "Lira". Expect: they keep the name "Lira"; only the app name changed.
- [ ] Add the site to the phone home screen (or look at `public/lira-icon.png`). Expect: a navy square with the hexagon and gold book, not the old L.

### A31. Public pages of the hosted edition (19 Nov 2026)  ◐
Run `npm run hosted` in a terminal (it builds the hosted edition, then serves it at http://localhost:5175 and does not touch `data/`). Leave it running, and run `npm run dev` in another terminal to see the local app at http://localhost:5173 beside it.
- [ ] Open `/`. Expect: a fixed top bar (logo set in from the left edge, Features, Solutions, Guides, Templates, a search button, Sign in, Get it free), the headline "Everything you are working on and learning, in one place.", an email bar with Sign up and a Google button (greyed out until Google is set up on the server, A40), and the large sample space below. There is no Pricing anywhere. Light mode looks like Sorrel (off-white, sage frame, tomato red buttons); dark mode looks like Pace (black, silver text, yellow buttons).
- [ ] Scroll down the landing page. Expect: the top bar stays at the top and the page moves beneath it.
- [ ] Press "Light mode" or "Dark mode" in the top bar (wide windows). Expect: the page switches, and the choice is the same one the app uses.
- [ ] Click Features, then Solutions, then Templates. Expect: each opens a list; Escape, a click elsewhere or scrolling closes it. Features items go to "What is inside"; the others go to the "Still baking" page.
- [ ] Open `/signup`, `/terms`, `/privacy` and `/notice`. Expect: the top bar has no search button on any of them (only the landing page keeps it).
- [ ] Click the search button and type "privacy", then "zzzz". Expect: the Privacy Policy is listed and opens when clicked; for "zzzz" it says "Nothing found".
- [ ] In the email bar press Sign up empty, then with "abc", then with "asha@example.com". Expect: "Enter your email." then "Enter an email like you@example.com." then the get-started page with the email already filled in.
- [ ] On the get-started page (`/signup`). Expect: a window titled "Get started with Liraspaces" over a grey drawing of the app, the email field, Sign up, a Google button (greyed out until Google is set up on the server, A40), "Already have an account? Log in", and a × that returns to the landing page. A valid email moves to a second step asking for a name and a password (10 characters or more) for that email, with "Use a different email".
- [ ] Open `/login`. Expect: nothing but the card and the two scenes: no top bar, no footer, no search. A centred card (logo, "Log in to continue", Email, Password, Remember me with a small "i" whose tooltip says 30 days, Log in, Google (greyed out until Google is set up, A40), "Can't log in?" and "Create an account"). On a wide window two flat scenes sit in the bottom corners: a work board with a chart, tickets and a plant on the left, and an arched library window with books and a graduation cap on the right. Both stay visible in light and dark mode. Empty fields show "Enter your email." and "Enter your password.". With the API running (A33), a wrong password shows "The email or password is not correct." and a right one opens the app.
- [ ] Open `/terms`, `/privacy` and `/notice` from the footer. Expect: each shows a draft notice, names WorldXAdmins and the contact email, and the tab title ends in "Liraspaces".
- [ ] Open `/app`. Expect: the app, with its own addresses under `/app` (for example `/app/for-you`), and refresh keeps you on the same page. Click the logo. Expect: the "Still baking" page.
- [ ] Open an address that does not exist, such as `/nothing`. Expect: the landing page.
- [ ] Narrow the window to phone width. Expect: no sideways scrolling; the top bar keeps the logo mark, search, Get it free and a Menu button that lists the pages; the email bar stacks; the sample board becomes one column.
- [ ] With `npm run dev` (local edition) open `/` and `/login`. Expect: the app as before and no landing page.

### A32. Landing page, the rest of the sections (19 Nov 2026)  ◐
Same way of running as A31 (`npm run hosted`, then http://localhost:5175).
- [ ] Press the sun or moon button in the top bar. Expect: the page switches between light (Sorrel) and dark (Pace); in dark mode the button shows a sun, in light mode a moon; nothing else moves.
- [ ] Click into the email field on the landing page and on `/signup`. Expect: the focus box goes around the whole bar (field and Sign up button together) with a small gap, not hard against the button.
- [ ] Scroll the landing page. Expect, in order: the hero and sample space, "What is inside", "More than project management" (Search, Viva, Roadmaps and dashboards, each with a picture, alternating sides), "Liraspaces is better with documents and files" (with the Includes list and four example cards, one dark), the black band, "Discover the latest", "Your data", the black closing band, and the large grey footer.
- [ ] Reach the black band. Expect: it is black in light mode too; "Liraspaces for the AI era" and a second line "> connect anywhere" whose word "anywhere" is typed letter by letter, stays for two seconds, then clears and is typed again, and again each time you scroll to the band, with a blinking block caret; "WORKS WITH" shows only "Any MCP agent" with a note that it is coming soon; three columns with dot icons, two of them marked COMING SOON.
- [ ] Move the mouse over the black band. Expect: faint dots light up around the pointer and fade as it moves away. With "reduce motion" on in the system, or on a phone, the dots stay still.
- [ ] Scroll to "Discover the latest". Expect: the cards slide in from the right once and stay. Use the arrows, the mouse wheel or a swipe: the row scrolls a card at a time, the left arrow is switched off at the start and the right arrow at the end. Six cards: four "UPDATE" and two "COMING SOON".
- [ ] Read the closing band and the footer. Expect: "Plan, learn and deliver in Liraspaces" with two gold words, a "Get Liraspaces free" button to the sign-up page; the footer has Contact us, PRODUCT, RESOURCES and LEGAL columns, no Pricing, Careers or Press kit.
- [ ] Narrow the window to phone width. Expect: no sideways scrolling of the page; the row of cards still scrolls sideways inside itself; the sections stack to one column.

### A33. Sign-up, log-in and the app behind them (19 Nov 2026)
Needs the API and a database: the rehearsal in `infra/azure-playground/`, or the API run locally (see `api/README.md`) behind the web container.
- [ ] Open `/signup`, enter an email, press Sign up, then give a name and a password of at least 10 characters and press Create account. Expect: the app opens at `/app` with its own sample data. Refresh the page. Expect: you are still signed in.
- [ ] Open `/signup` again with the same email in capitals. Expect: "An account with this email already exists." and a Log in link; nothing else changes.
- [ ] Open `/login` in a private window and log in with a wrong password. Expect: "The email or password is not correct." The same message for an email that has no account.
- [ ] Give five wrong passwords for one email, then the right one. Expect: "Too many wrong attempts. Wait a few minutes and try again."
- [ ] Log in with "Remember me" ticked, then without. Expect: both work; with the tick the browser's cookie (developer tools, Application, Cookies) lasts about 30 days, without it about 12 hours. The cookie is marked HttpOnly and Secure.
- [ ] Open `/app` in a private window without logging in. Expect: you are sent to `/login`, and the app never shows.
- [ ] In the account menu (top right of the app) press Log out. Expect: you land on `/login`; pressing the browser's Back button does not show the app, and `/app` sends you to `/login` again.
- [ ] Stop the API (or block `/api/`) and open `/app`. Expect: "Liraspaces could not check your session" with a Try again button, and the app does not show.
- [ ] Open `https://<address>/api/me` directly. Expect: a plain JSON answer with `"code":"unauthorised"` when not signed in, and no stack trace anywhere.
---

## B. Things that changed everywhere (quick sweeps)

### B1. Dialogs start fresh when opened (affects ~25 dialogs)  ◐
For each: open, type something, close, reopen. Expect: empty / reset, not the old text.
- [ ] Create space, Create project, Create sprint, Create ticket, Widget gallery, Dashboard alerts, Weekly snapshot, Standup (Agenda/Schedule/Team), Attach picker, Blocker picker, Customise sidebar, Settings, Close sprint, Documents, Attachments, Forms.
- [ ] **Customise sidebar**: Cancel discards edits; reopening shows the saved layout.
- [ ] **Settings**: an unsaved theme or light-palette choice is dropped on reopen.
- [ ] **Documents / Attachments / Forms** (space actions): first open shows the sample content, later opens show your saved content.

### B2. Saved settings (now go through one storage door)
- [ ] Change theme, light palette, sidebar layout, hidden/archived spaces, starred spaces, profile name, language, notifications. Reload the page. Expect: all remembered.
- [ ] Hide a space, archive another, **Unhide all**. Expect: lists update and survive reload.
- [ ] Open a space, go to **For you**, reload. Expect: you land on the same space; if that space was deleted you land on CERT or the first space.
- [ ] Clear browser data and reload (dev server running). Expect: everything comes back from `data/`.

### B3. Colours and text sizes (look only)  ◐
- [ ] Ticket type icons, priority colours, status badges, avatars, charts, donuts: each keeps its own colour (green done, amber in progress, red blocked, purple epic) in all three themes.
- [ ] Small text (badges, captions, dashboard labels, table headers) looks the same size as before; no text suddenly bigger or smaller.
- [ ] Every palette: nothing unreadable. Button labels are black on yellow (Dark), white on tomato red (Sorrel), brown on baby blue (Fawn).

### B4. Dates and "today"
- [ ] **For you**: greeting and date line show today; "days left" correct.
- [ ] **Calendar** view: today highlighted; month grid starts on Monday.
- [ ] **Date picker** (any date field): opens on the current value or today; month/year chooser works; min/max respected.
- [ ] Roadmap **today line** and "Now" markers are on today.
- [ ] Capacity view date ranges start from today.

### B5. Dashboards (numbers were restructured)
- [ ] Open each dashboard template. Expect: every widget draws (stat cards, bars, donut, trend, throughput, burndown, burnup, cumulative flow, lists, blocked, progress, workload, due strip, roadmap, summary).
- [ ] Click a **stat card**: the ticket list behind it opens, and its length matches the number.
- [ ] Click a bar or donut slice: its tickets open.
- [ ] Change dashboard filters (space, sprint, range, assignee, priority, type, label). Expect: numbers change and make sense.
- [ ] Build one **from a sentence** ("my bugs this week"): the note lists what it understood.
- [ ] **Export**: Markdown snapshot and picture export both work; the snapshot text lists every widget.
- [ ] Alerts: set a goal; it turns red when breached.

### B6. Descriptions from older tickets
- [ ] Open an old ticket whose description was Markdown (headings, lists, `- [ ]` tasks, quotes, code blocks). Expect: shown formatted; a list that starts a line right after a paragraph still becomes a list.

### B7. Server and data (dev server)
- [ ] Create, edit, delete a ticket; check `data/spaces/<KEY>.json` changed and the status bar shows "PC Saved".
- [ ] Delete a space with tickets: its file is removed and its tickets are not lost (see `data/spaces/_orphans.json` if any were left).
- [ ] `npm run test:health` passes.
- [ ] Open `http://localhost:5173/api/health` in the browser. Expect: `"status":"ok"` with counts.
- [ ] Phone/tablet (`npm run dev:lan`): the link with `?key=` works, the plain address from another device is refused.

---

## C. Browser console and build
- [ ] No red errors in the console during sections A and B.
- [ ] `npm run test:all` passes.
- [ ] `npm run build` succeeds and `npm run preview` opens the app (it cannot save to disk; that is expected).

## D. Record the result
- [ ] Note the date, browser, theme(s) tested and any failures in the pull request.
- [ ] For each failure: screen, steps, expected, actual, a screenshot.

### A35. Hosted edition: spaces and tickets live on the server (20 Nov 2026)  ◐
Needs the hosted app running against the API (a cloud rehearsal, A33). Sign up with a new email.
- [ ] Sign in with the new account. Expect: an empty workspace, no sample spaces or tickets.
- [ ] Create a space, then a ticket in it. Expect: both appear, the ticket key starts with the space key and counts up (KEY-1, KEY-2), even if you create tickets in two browser tabs.
- [ ] Reload the page, then open the site in another browser and sign in. Expect: the same space and tickets in both.
- [ ] Change a ticket's status in one browser, wait a few seconds, reload the other. Expect: the new status.
- [ ] Change the same ticket in both browsers, one after the other, without reloading the first. Expect: the later save does not silently overwrite: the first browser ends up showing the other's version.
- [ ] Delete a ticket, then a space. Expect: gone after a reload, in both browsers.
- [ ] Stop the API (or go offline), change a ticket, start it again. Expect: the change reaches the server within seconds.
- [ ] Create a project and a roadmap, change the theme, sign out, then sign in again in a private window. Expect: the project and roadmap are there (shared with the organisation) and the theme is yours.
- [ ] Sign in as a second person on the same browser. Expect: none of the first person's projects or settings show.
- [ ] Open a ticket, Attachments section. Expect: a drop zone, "No files yet.", then after choosing a picture and a PDF both are listed with their size. Download opens a download (not a page); Remove deletes the file. A .html file is refused with a message. Paste a screenshot into the description: expect a message that says to add files in the Attachments section, and nothing is pasted.
- [ ] Known gaps (not bugs yet): links to Drive, OneDrive or Dropbox and files while creating a ticket (add them afterwards); the Viva AI key is still only in the browser; two people saving the same roadmap at once: the later save wins.

### A36. Teams, access and invitations (20 Nov 2026)  ◐
Needs the hosted app against the API (a cloud rehearsal). Use two browsers (or one normal and one private window): the owner in one, the invited person in the other.
- [ ] As the owner, open the account menu, **Settings**, then **Users** in the rail. Expect: the owner listed as Owner (the People, Teams and Access tabs are now the pages Users, Teams and Access, A62).
- [ ] People: invite an email with role Member. Expect: since email is not connected, a message with a link to copy, shown once; the invitation is listed under "Waiting to join".
- [ ] In the other browser, sign up with that email (or log in), open the copied link, press Accept invitation. Expect: "You have joined" and the app opens with no spaces at all.
- [ ] Try the same link again, and a link opened by a different account. Expect: "not valid any more", and "sent to a different email address".
- [ ] Teams: make a team, tick the new person, Save people. Delete a second team. Expect: the card shows the count; deleting asks first.
- [ ] Access: choose Space, then a space, give the team View. In the invited person's browser reload. Expect: that space is listed and its tickets can be read, but creating or changing a ticket is refused.
- [ ] Change the team to Edit. Expect: after a reload the person can add, change and delete tickets and files, but cannot rename the space or create a new one.
- [ ] Change it to Manage. Expect: they can rename the space; they still cannot create a new space.
- [ ] Choose Project, Roadmap and Dashboard in Access. Expect: the list shows their names; a grant on one does not show the others to that person.
- [ ] Owner: set the person's role to Viewer. Expect: even with Manage granted they can only view. Set Admin, then switch off "Can manage people and access": that Admin sees everything but the Teams page says they have no access.
- [ ] Remove the person. Expect: they lose every space at once.
- [ ] A new account (no invitation). Expect: no sample projects, roadmap or forms.
- [ ] Known gaps (not bugs yet): buttons are not hidden for a person who may only view (the server refuses the change); stand-ups; email is not sent.

### A37. Stand-up calls (21 Nov 2026)  ◐
Needs the hosted app against the API, an owner and a second person who is a Member (see A36).
- [ ] As the owner open the account menu, **Settings**, then **Calls** in the rail. Expect: "No calls are scheduled for you." and a Schedule a call button.
- [ ] Schedule one for the second person (or a team): title, a start time, 15 minutes, a Google Meet link, tick the guest. Expect: it appears under Upcoming with "Invited: ..." and a Join call button; a note says nobody was emailed because email is not connected.
- [ ] Try a link on another site (for example https://example.com/x) and one starting with http://. Expect: refused before sending, with a message naming Google Meet and Microsoft Teams.
- [ ] Try to schedule with nobody ticked. Expect: "Invite at least one person or team."
- [ ] As the second person open Calls. Expect: the call, a Join call button that opens the link in a new tab, and no Schedule, Change or Delete buttons and no guest list.
- [ ] A third person who is not invited. Expect: the page lists nothing.
- [ ] As the owner Change the call (new time), then Delete it after the question. Expect: the second person sees the new time after a reload, and the call is gone after the delete.
- [ ] A call in the past. Expect: it moves to Earlier, dimmed, with its Join link still shown.

### A38. Repeating stand-ups, Google and the calendar (21 Nov 2026)  ◐
Same set-up as A37. The Google lines need Google set up first (`docs/03-sop/google-setup.md`); everything else works with a pasted link.
- [ ] Schedule "Every weekday" "For 1 month". Expect: the list shows one entry, "Next: ..." and "Every weekday until <date>"; the calendar shows a small dark chip with the time and title on each weekday of the series, and clicking a chip opens the Meet link in a new tab.
- [ ] Try "For 1 week", "For a number of days" (10) and "Until a day I choose". Expect: the last day shown after saving matches (7 days counting the first; 10 days counting the first; the chosen day).
- [ ] Change the series' last day. Expect: the calendar follows after a reload. Delete the series. Expect: the question mentions the whole series, and every chip is gone.
- [ ] Owner: on the Calls page press Connect Google (needs Google set up: docs/03-sop/google-setup.md). Expect: Google's sign-in and permission page, then back with "Google is connected." and the account's email on the page; an Admin sees no connect button.
- [ ] Schedule with the link left empty. Expect: a meet.google.com link on the call; each invited person gets an email from the connected account (time in the call's time zone, the link, and "It repeats ..." for a series), and the page says how many emails were sent.
- [ ] Disconnect Google. Expect: scheduling without a link is refused with a message to paste one or connect Google.

### A53. Storyboards (24 Nov 2026)  ◐
Both editions. Navigation, **Storyboards** (it can be hidden or moved in the sidebar settings). A storyboard is a board for thinking and planning: a map of ideas in the middle, and over it boxes, ellipses, sticky notes, text, lines, arrows and comments, as in a drawing program. Its page and URL stay `/mindmaps`.
- [ ] Open **Storyboards**. Expect: four tiles (Storyboards, Ideas, Linked to tickets, Changed this week), **All** and **Starred** tabs, a search, a sort list, and a card for each storyboard with a small coloured picture of it (shapes included), its number of ideas and who made it.
- [ ] **New storyboard**. Expect: a dialog with a name and seven starting points that are different boards, not one tree with other words: Blank; Mind map (a topic with branches); Brainstorm (a wall of sticky notes and the top picks as a map); Meeting notes (columns of sticky notes for Agenda, Notes, Decisions and Actions, with a small map of decisions under them); Retrospective (went well, to improve and actions in three colours of notes); Decision (the question, the options as a map, criteria and risks as notes, and the decision); Flowchart (steps, a yes and a no, joined by arrows). **Cancel** and Escape close it. Make one of each and open it. Expect: nothing overlaps anything.
- [ ] Look at the page. Expect: a bar on top (back, the name you can edit, a star, Board and Outline, search, Import outline, Export), a dark strip of tools on the left, the board filling the page, the controls bottom right (undo, redo, zoom, fit, keys), a panel on the right when something is selected, and nothing hidden behind the strip.
- [ ] Zoom. Expect: with the pointer on the board, the wheel, a trackpad pinch, or Ctrl and the wheel zoom the board only (the percentage changes); the rest of Lira does not get bigger or smaller and the page does not scroll. With the pointer outside the board, the page behaves as usual. Fit to screen shows everything, shapes included.
- [ ] Ideas. With **nothing selected** press **Add an idea**. Expect: a new branch of the central idea, open for typing. Select an idea: a small plus at its end adds an idea under it. **Tab** adds under, **Enter** next to it, F2 or double click edits, Delete removes with its branch (never the central idea), Space folds. Add several branches and several levels to a template. Drag an idea anywhere: it moves with its branch and stays there (the central idea moves the whole map); drag the small square at its corner to change its width. Hold Shift and drop it on another idea to put its branch under that idea instead.
- [ ] Shapes. Press **Box**, **Ellipse**, **Sticky note** or **Text**, then click the board. Expect: the shape appears where you clicked, open for typing (Ctrl+Enter or clicking away keeps the words, Escape keeps the old ones), and the tool is done. Drag a shape to move it; select it and drag any of its eight handles (corners and sides) to resize it, the opposite side staying put; use the arrow keys to nudge it (Shift for small steps), double click to edit it again, Delete to remove it. Place many of them.
- [ ] Lines. Press **Line** or **Arrow**, click one item, then another (a shape or an idea of the map, in any mix). Expect: a line from edge to edge (an arrowhead for Arrow); a line can also start or end on empty board (click the spot instead of an item); Esc stops. Click a line: it shows a dot at each end and one in the middle. Drag the middle dot to bend it into a curve (double click it to straighten); drag an end dot onto another item to join it there, or onto empty board to leave it free, which makes the line longer or shorter. The panel offers Arrowhead, Dashed, a Curve slider, a colour and Delete. Delete a shape: its lines and comments go too.
- [ ] Text style. Select an idea or a shape and press **Bold**, **Italic** and **Underline** in the toolbar or the panel, or Ctrl+B, Ctrl+I, Ctrl+U. Expect: the whole text changes and the buttons show what is on; a shape also has Small, Medium and Large and a colour.
- [ ] Comments. Press **Comment** and click an idea, a shape or an empty spot. Expect: a small box to write in, with Comment and Cancel; the comment appears as a numbered pin at the corner of what it is about, with who wrote it and when. Click a pin: the box shows with a pencil (edit; the box then says "(edited)"), a tick (resolve; the pin goes grey, and again to open it), and a bin. Delete an idea: its comments go too.
- [ ] Boxes fit their words. Expect: a short idea ("Ideas") has a short box and its branch line reaches the word with only a small gap, a long idea has a wider box up to a limit and is cut with dots after that; a width you set yourself is kept.
- [ ] Colour of branches. Expect: each main branch has its own colour, its lines bend with rounded corners and thin out, and twigs follow. Choose a colour with the palette tool or in the panel; **Auto** goes back.
- [ ] Notes and tickets. Type a ticket key (try LIRA-1) and a note on an idea. Expect: the key above the idea, a dot for the note, and the title in the panel.
- [ ] Search ideas rings matches with a dashed line. **Outline** lists the ideas indented; clicking one selects it; **Board** goes back.
- [ ] **Undo** and **Redo** (corner or Ctrl+Z, Ctrl+Y) after drawing, moving, styling, commenting and editing the map. Expect: each goes back and forward, shapes and comments included.
- [ ] The template tool (left strip). Expect: a list of the seven; choosing one asks first, then replaces everything (shapes too), and Undo brings the old board back.
- [ ] **Import outline** replaces the ideas (a text with none changes nothing). **Export**: Picture (PNG), Drawing (SVG), Outline (Markdown) and Data (JSON) download; the picture shows the map, shapes, lines and arrows in their colours (comments are not drawn); the data holds everything.
- [ ] Back on the list: star one (it shows under Starred), copy one (the copy has its own shapes), delete one. Expect: delete asks first; **Cancel**, Escape and **Delete** all work. Reload the page. Expect: everything is as left. Local edition: the storyboards are in the data folder's `mindmaps.json`; an older one opens as before. Hosted: another member does not see yours until you share it (Access, kind storyboard); an Owner sees all of them.
- [ ] **Tidy up the ideas** (left strip). Expect: off until an idea was moved or resized; then it puts every idea back in its automatic place and width, and Undo brings your arrangement back. Shapes are not touched.
- [ ] Change a template. Make Meeting notes, then move a sticky note, resize a column heading, bend an arrow of the Flowchart, add and delete notes. Expect: nothing in a template is fixed; it is all ideas and shapes like any you draw.

### A60. Giving tickets to people, one by one or from an epic (24 Nov 2026)  ◐
Both editions. Hosted: an Owner, a member who was given a space, a viewer of that space, a team member and a person with no access to it.
- [ ] Open a ticket and look at **Assignee**. Expect: a list that starts with Unassigned. Hosted: it holds the Owner, the Admins and the people who were given this space (directly or through a team), and not people who may only look, not people with no access, and not the sample names (Alex Morgan, Sarah Connor, Dev Team). Local edition: you, and the sample team.
- [ ] Hosted: choose a person as a ticket's Assignee, wait a second, reload the page. Expect: the same person is still shown (the server stores them by account, not by typed name), and a person who changes their display name in Settings shows under the new name on that ticket.
- [ ] Hosted: Board, Bulk actions, Reassign To a name that two people of the organisation share. Expect: both are listed; choosing the second gives the selected tickets to that very person (open a ticket: the right one is shown after a reload). A change that sets only a name (Viva, a child ticket) to a shared name shows "Two people are called ...: choose them from the list." and the ticket keeps its old assignee.
- [ ] Hosted: Settings, Import a workspace whose tickets name an assignee who is not in the organisation (and one who is). Expect: before importing, a line says assignee names are matched to people; after, "N tickets left unassigned: names not found in this organisation: ..." and the matched tickets have their assignee.
- [ ] Choose a person. Expect: their picture appears and the ticket is saved with them. Choose Unassigned: the picture goes. A ticket that is already given to someone who is no longer in the list still shows them.
- [ ] Open an epic that has several tasks (or a task with subtasks that are tickets). Expect: the list of its work has an **Assigned to** column with a list on each row.
- [ ] Split the work: give the first task to one person, the second to another, the third to a third, from the list itself, without opening any of them. Expect: each is saved at once and the row does not open the ticket; the same people are on the tickets when you open them; a status can still be changed in place.
- [ ] Hosted, as a person who may only view the space. Expect: the lists on the rows are greyed and cannot be changed.
- [ ] Hosted, ask for the list of people of a space you have no access to (for example from another browser session). Expect: it is refused as not found; and the list never shows emails or roles.

### A59. Story box: leaving, inviting, putting a ticket back, the time (24 Nov 2026)  ◐
Both editions, inside a story box (A58). Hosted: an Owner or Admin, one team with a member, and one other person.
- [ ] With a ticket on the estimation window, click **Storyboards** (or any other item) in the left sidebar, or a space, or the top bar. Expect: a dialog "Leave this page?" with **Stay** and **Leave**. **Stay** and Escape keep you in the box; **Leave** goes where you clicked. The same when you press the browser's back button or reload: the browser asks too.
- [ ] With no ticket on the stage, click the sidebar. Expect: you leave at once, nothing is asked.
- [ ] Hosted: press **New story box**. Expect: **Who takes part** lists the teams and the people who are not Owners or Admins (who always take part), and says so. Choose a team and a person and make the box. Expect: the box opens; a moment later both appear under **Participants**; the person sees the box in their list and can vote. If the invitation fails, a message says how many and why. Local edition: there is no such list.
- [ ] Open a box before any ticket is put up. Expect: **Participants** is already below the two boxes with everyone listed, status Ready, points "–", and "Voting starts when a ticket is put up".
- [ ] Put a ticket on the stage, then press **Put the ticket back**. Expect: with no votes it goes back at once; with votes it asks first ("The points already given for it are dropped"). Then put another ticket up first. The button works in every phase until the points are confirmed, and only people who run the box see it. A ticket already sized cannot be put back.
- [ ] Next to **Time to vote on each ticket** press the small pencil. Expect: a list of 1 to 10 minutes with a tick and a cross; the tick saves, the cross leaves it as it was. The new time applies to the tickets put up from then on (check the clock of the next one); the one already on the stage keeps its time. No pencil in a closed box or for someone who does not run the box.

### A58. Story box planning room (24 Nov 2026)  ◐
Both editions. Navigation, **Story boxes**. Hosted: an Owner or Admin plus a second person who may view the space (A46), each in their own browser. This replaces the table of points of A54.
- [ ] Open **Story boxes**. Expect: an overview page like Sprints: four tiles (Open boxes, Closed boxes, Tickets sized, Points boxed), a chart of points boxed in the last boxes, **Current story boxes** as cards with a progress bar, three to a row in two rows inside one box, and any more boxes continue to the right under a scroll bar at the bottom of the box, and **All story boxes** as a table (status, about, made by, date, vote time, sized x/y, progress, points) with the closed ones as history. Clicking a card or a row opens the box; **All story boxes** (top left) comes back.
- [ ] **New story box** (a dialog). Expect: **Make the box** stays off until a **Time to vote on each ticket** (1 to 10 minutes) is chosen; nothing is chosen for you, and the list is empty again each time a box is made. Cancel and Escape close the dialog.
- [ ] Open the box. Expect: a heading with three tiles (tickets sized, points boxed, time to vote); two boxes side by side, **Yet to be sized** (tickets without points, no epics) and **Sized** (with the total points), each ticket on a line like in the stand-up (type, key, title, space), scrolling up and down inside its box when there are many; under them a dashed stage saying how many minutes each ticket is open.
- [ ] Drag a ticket from Yet to be sized onto the stage. Expect: it leaves the lane, rises onto the stage with a countdown (for example 02:00) and a bar that shrinks, a row of cards, and your hand of cards. Press **Start voting** on another ticket while one is up: there is no such button.
- [ ] Do the same with the keyboard (Tab to **Start voting** on a card, Enter). Expect: the same result.
- [ ] Press a card. Expect: it lifts and your card on the table turns solid. Press another: it changes. Press the same again: it is taken back. Do this while the time still runs.
- [ ] Hosted, second person: the stage appears within a few seconds with the same ticket and clock (within a second of the first person's). Give a card. Expect: the first person's table shows your card solid and the participants list says you voted and when, but not what; the points column says Hidden.
- [ ] Hosted, second person: open the browser's network view. Expect: nothing in what the server sent shows the first person's points before the reveal.
- [ ] Let the time run out. Expect: the clock goes, your cards are disabled, the stage says time is up and waiting for the facilitator; nobody's points are shown yet.
- [ ] As the Owner press **Reveal points** (also before the time is up). Expect: the cards flip one after another showing each person's points; average, middle and range are shown with a suggested value; the participants list shows each person's points; the second person sees the flip too and no Confirm button.
- [ ] Press **Vote again**. Expect: all points are cleared and the clock starts again. Vote, reveal again, choose the final points and press **Confirm**. Expect: the card drops down and out, then appears in **Sized** with a drop animation and its points; the ticket page shows the story points; the stage is empty again.
- [ ] A second person, not an Admin: no **Start voting**, no dragging, no **Reveal points**, no **Confirm**, no **Close the box**; only the hand.
- [ ] **Close the box** while nothing is up. Expect: a message says it is closed and there is no stage; back on the overview it is listed as Closed in **All story boxes** and no longer under Current. A point sent anyway is refused.
- [ ] **Delete** (red, top right of a box). Expect: a dialog asks first. **Cancel** closes it and keeps the box; **Escape** closes it and keeps the box; **Delete** removes the box and goes back to the overview. The same for every other dialog in the app.
- [ ] Turn on "reduce motion" in the system settings. Expect: nothing flies or flips, the cards just change.
- [ ] A box made before this change: it opens and starts rounds with 5 minutes.

### A57. Change many tickets at once (24 Nov 2026)  ◐
Both editions. Filters page (All tickets).
- [ ] Open Filters. Expect: a tick box beside each ticket's type and one in the Type heading; no bar yet.
- [ ] Tick one ticket. Expect: a bar "1 selected" with Status, Priority and Assignee lists (each "no change"), **Apply** (off) and **Clear**. Ticking does not open the ticket; clicking elsewhere on the row still does.
- [ ] Tick the heading box. Expect: every shown ticket is ticked. Change a filter so some tickets leave the list. Expect: the count drops to the ones still shown.
- [ ] Choose a priority and Apply. Expect: "Updated N tickets", the table shows the new priority, the ticks clear, and **Undo** is offered. Press Undo. Expect: each ticket has its old priority again.
- [ ] Choose a status and an assignee together. Expect: both change and nothing else does. "Unassigned" clears the person.
- [ ] Hosted edition, a person with View on a space and Edit on another. Expect: tickets of the View space have a greyed tick box with the tip "You can only view this space"; the heading tick and Apply skip them.
- [ ] Hosted edition, a Viewer who can only view everything. Expect: no tick boxes at all.
- [ ] Hosted edition: the same changes are seen by another person after a moment, and a change the server refuses is counted as "could not be changed".

### A56. Saved filters (24 Nov 2026)  ◐
Both editions. Filters page.
- [ ] Open Filters with nothing chosen. Expect: a row "Saved filters" that says none yet, and **Save current filter** is off with the tip "Choose some filters first".
- [ ] Type a search, or choose a status, space or assignee. Expect: **Save current filter** turns on. Press it, type a name, press Save. Expect: a button with that name appears and looks selected, and **Save current filter** is off again with the tip "These filters are already saved".
- [ ] Try a blank name, a name that is already used (in capitals too) and a very long name. Expect: a message each time and the form stays open; the message goes when you change the name. Escape or Cancel closes the form without saving.
- [ ] Clear the filters, then press the saved button. Expect: the same search and choices come back, the same tickets are listed, and the sort is as it was; the button looks selected. Hover it: a line says what it does, for example "Alpha · bug".
- [ ] Change one choice. Expect: the saved button is no longer selected.
- [ ] Reload the page. Expect: the saved filters are still there. Local edition: they are in `data/settings.json`. Hosted edition: they are yours only; another person does not see them.
- [ ] Press the small cross on one. Expect: it asks first; No keeps it, Delete removes it. Tickets are not touched.
- [ ] Save 50 filters. Expect: the 51st is refused with a message to delete one.

### A55. Command palette (24 Nov 2026)  ◐
Both editions, any page.
- [ ] Press **Ctrl+K** (Cmd+K on a Mac), also while typing in a field. Expect: a box opens in the upper middle with the cursor in the search field and the pages listed under "Go to", then your spaces and the two actions (scroll down). Press Ctrl+K again: it closes.
- [ ] Type `mind`. Expect: only "Storyboards". Press Enter. Expect: the Storyboards page opens and the box closes.
- [ ] Type part of a ticket's key or title (for example `LIRA-3` or `homelab`). Expect: a "Tickets" group with matches and each ticket's status on the right. Press Enter. Expect: the ticket opens in its popup and Escape closes the popup, without having to click first.
- [ ] Type something that matches nothing. Expect: "Nothing matches ..." and Enter does nothing.
- [ ] Use the arrow keys, Home and End. Expect: the highlighted row moves and wraps round; moving the mouse over a row highlights it; a click opens it. Tab keeps the cursor in the box.
- [ ] Press Escape, or click outside the box. Expect: it closes and the cursor goes back to where it was.
- [ ] Choose **Create a ticket** and **Create a space**. Expect: the usual dialogs open.
- [ ] Hosted edition: **Settings**, **Calls** and **Users and teams** are listed under Go to; the local edition does not list them.
- [ ] With a screen reader or the accessibility panel of the browser. Expect: a dialog named "Command palette", a search box that announces the chosen result, and result groups.

### A54. Story boxes (24 Nov 2026)  ◐
Superseded by A58 for voting: the table of points under **Your points** was replaced by the planning room. Creating, closing, history and deleting below still apply. Both editions. Navigation, **Story boxes**. Hosted: use an Owner or Admin and a second person invited to a space (A46).
- [ ] As the Owner press **New story box**, choose **Space** and a space, give it a name, **Make the box**. Expect: it opens with every ticket of that space (no epics), and is listed under Open.
- [ ] Make another by **Sprint**. Expect: the tickets of that sprint from every space, with a Space filter.
- [ ] Press a number under **Your points** for a ticket. Expect: it is highlighted, "1 votes, average N" and your name with the points appear, a suggested value appears. Press it again: your points are taken back.
- [ ] Hosted, as the second person (view access to the space): open the box. Expect: the same tickets; you can press your own points and see the Owner's; you cannot close, delete, apply or change the final points; no **New story box** button.
- [ ] As the Owner, wait about ten seconds. Expect: the second person's points appear without a reload.
- [ ] Press **Use** next to a suggested value, then **Apply suggested points**. Expect: tickets without points get them (ticket pages show the story points); tickets that had points keep them. Change a ticket's points from its dropdown.
- [ ] Search tickets, tick **Without points only**. Expect: the list narrows.
- [ ] **Close the box**. Expect: it moves to History, the point buttons are disabled for everyone, a message says it is closed; a point sent anyway is refused. **Reopen** brings it back.
- [ ] Hosted: a sprint box is not visible to the second person until it is shared with them (Access, kind Story box). A person with no access to a space cannot vote on its tickets.
- [ ] **Delete** asks first, removes the box and its votes; points already on tickets stay.

### A52. Import a local workspace (24 Nov 2026)  ◐
Hosted app, signed in as the Owner. Use a copy of the local data folder (never the real one), for example copy `data/` to a temporary folder first and leave `private` out.
- [ ] Settings, **Import** (rail, under Workspace). Expect: a short explanation and two file choices (Files or a zip, and a data folder); nothing is shown yet.
- [ ] Choose the copy's `lira-workspace.json`. Expect: "Found N spaces, N tickets, ..." and an Import button; nothing has been sent (the sidebar is unchanged).
- [ ] Choose the whole data folder copy instead (including `projects.json`, `dashboards.json`, `roadmaps` and `private`). Expect: spaces and tickets found, plus projects, roadmaps and dashboards; the secrets folder is never read; files it does not use are listed under "Not used".
- [ ] Press Import. Expect: "Importing x of y", then "Imported N spaces, N tickets, ...". The new spaces appear in the sidebar with their tickets.
- [ ] Open an imported epic. Expect: its children are under it, links and blockers point at the right tickets, comments and labels are there, and ticket keys are new (the space's own counter).
- [ ] Import the same files again. Expect: before pressing Import, "N tickets skipped: already imported" and "Imported into the spaces already here: ..."; after, no new space, no ticket twice, and projects, roadmaps and dashboards that were already there unchanged ("skipped: already here").
- [ ] Sign in as a member with view access only to an imported space and import the same files. Expect: that space comes in with a new key (for example AI2), and the report says what was left out and why.
- [ ] Sign in as a member with Edit (not Manage) on an imported space and import the same files. Expect: the preview says that space is not imported because importing into it needs Manage; the report lists it; nothing is added to it.
- [ ] Import a file whose tickets have a status such as `review` or `closed`. Expect: the preview and the result say how many tickets had their status moved; they arrive as In Progress and Done.
- [ ] Zip the copy of the data folder (with `private` and a `.bak` file inside) and choose the zip. Expect: the same "Found ..." as the folder; the secrets folder and backups are not read.
- [ ] Choose a zip over 50 MB, a damaged zip (rename a text file to `.zip`), and a JSON file over 50 MB. Expect: each is refused with a line saying why ("is larger than 50 MB", "is not a zip file"); the other files chosen with them are still read.
- [ ] Include `sprints.json` (with a sprint goal and a planned sprint). Expect: "N sprint settings" in Found; after Import, the Sprints page shows the goal on the imported space and the planned sprint; importing again adds none.
- [ ] Projects, roadmaps and dashboards. Expect: they point at the new spaces; a dashboard filtered on a space shows that space's tickets.
- [ ] Files attached to tickets. Expect: they are not imported (stated on the page).
- [ ] Sign in as a member who is not an Owner or Admin. Expect: the Teams page is not offered, so there is no import.

### A51. Two-step sign-in and leaked passwords (24 Nov 2026)  ◐
Hosted app with the Google key set (Security shows the Turn on button), a phone with an authenticator app, and `BREACH_CHECK=true`.
- [ ] Sign up with the password `password123`. Expect: refused with a message that the password appears in a list of leaked passwords. A long unusual password is accepted.
- [ ] Use Forgot password and choose `password123` as the new one. Expect: the same refusal, and the old password still works.
- [ ] Settings, **Security** (rail, under Account). Expect: "Off" and **Turn on**. Press it. Expect: a key to type into the app and a link; type the key into the authenticator app, type its six digits, press **Turn on**. Expect: ten recovery codes, shown once.
- [ ] Start again and type a wrong code. Expect: a message and nothing switched on; log out and in still works without a code.
- [ ] Log out, log in with the password. Expect: a page "Enter your code", no app behind it. Type the six digits. Expect: you are in. Type the same code again at a later login within the same 30 seconds. Expect: refused, wait for the next code.
- [ ] Log in and type five wrong codes. Expect: after the fifth the login must be started again.
- [ ] Log in and use a recovery code (with or without the dash). Expect: it works once; the second time it is refused.
- [ ] Security, **Turn off**: with no code the button is off; with a wrong code a message; with the right code it turns off and the next login has no second step.
- [ ] Sign in with Google. Expect: no code page (Google has its own). For a Google-only account, Security refuses to turn it on and says to use Google's.
- [ ] Leave a login on the code page for more than ten minutes. Expect: the code is refused with a message to log in again.

### A50. Live updates between people (24 Nov 2026)  ◐
Hosted app, two browsers (or a normal and a private window) signed in as two people who can both see the same space, for example the Owner and a person invited with Can edit (A46).
- [ ] Both open the same space's board. In one, create a ticket. Expect: it appears in the other within a second or two without reloading.
- [ ] In one, drag a ticket to another column, rename it, change its assignee. Expect: the other shows each change within a second or two.
- [ ] In one, delete a ticket. Expect: it disappears in the other.
- [ ] While one person is typing a change that has not been saved yet, the other saves a change to a different ticket. Expect: the typing is not lost and the other ticket updates.
- [ ] The Owner creates a new space and shares it with the second person (Access tab, give access). Expect: the space appears in the second person's sidebar without reloading. Take the access away. Expect: it disappears.
- [ ] The second person has no access to a space where the Owner creates tickets. Expect: nothing changes for them, and nothing about that space is visible anywhere.
- [ ] Switch the network off for the second person for a minute, change tickets as the first, switch it on again. Expect: within seconds everything is up to date.
- [ ] Log the second person out in another tab. Expect: that window stops updating (it is asked to log in again on the next action).
- [ ] Open the same app in seven tabs as one person. Expect: the app keeps working; the seventh tab shows no live updates until another is closed.
- [ ] In one browser rename a roadmap, add a project, make a storyboard or a story box. Expect: the other browser shows it within a second or two without a reload (unless it has unsaved changes of its own, which are never overwritten).
- [ ] (5 Dec 2026) The Owner schedules, edits and deletes a stand-up call that invites the second person, who has Stand-up calls (or the calendar, or a space's Calls window) open. Expect: each change shows within a second or two without a reload. A person not invited sees no call appear.
- [ ] (5 Dec 2026) Owner and an Admin both signed in: the Owner changes a shared setting (a sprint goal or definition, a team in the local teams list). Expect: the Admin's screen shows it without a reload, unless the Admin has an unsent change of their own, which is kept. A Member sees no change and no error.
- [ ] (5 Dec 2026) Owner and an Admin both on Teams: the Owner sends an invitation, then revokes it; another invitation is accepted. Expect: the Admin's pending list and people list follow each step without a reload.
- [ ] Note: a person's own preferences (theme, layout) and reminder switches are not live between their tabs; they show after a reload.

### A49. Lighter theme picker (24 Nov 2026)  ◐
Open Account settings, Appearance.
- [ ] Look at the choices. Expect: two options, **Dark** and **Light**, each one a single rectangle of three colours with no gap or line between them and its name beside it; no description text, no tick circle, no big boxes.
- [ ] Under them. Expect: the heading "Choose a dark palette" (or light) and one rectangle with a name for each palette: Pace and Blackridge for dark; Sorrel, Fawn, Mossgrove and Tidewell for light.
- [ ] Under those. Expect: a short list for the chosen palette: each of its three colours with its name and what it paints (for Pace: Black, the page and the panels; Silver, text and thin lines; Yellow, buttons and the selected item).
- [ ] Pick another palette, then Light and another palette. Expect: the list changes at once to match; the Dark and Light rectangles show the colours of the palette chosen for each; the selected option has a coloured border.
- [ ] Press Save and reopen. Expect: the saved choices are selected. Check both modes and every palette, on a narrow window too.

### A48. Calls in the Google calendar (24 Nov 2026)  ◐
Needs Google set up with the Calendar API enabled and the calendar.events permission on the consent screen (docs/03-sop/google-setup.md), and a second person with a mailbox.
- [ ] As the Owner open Calls. If Google was connected before this version, Expect: the panel says invitation emails are sent from the account and shows **Allow calendar invitations**. Press it, agree at Google. Expect: back on Calls, the panel now says each call goes into the calendar, and the button is gone.
- [ ] Schedule a call for the second person with no link. Expect: an event with the Meet link appears in the Owner's Google Calendar, the second person gets Google's calendar invitation (not a second email from the app), and Calls lists it as before.
- [ ] Change the time and the title of the call. Expect: the same event moves in the calendar and the second person is told of the change.
- [ ] Make a daily call with a last day, then change its last day. Expect: one repeating event that ends on the last day (at the call's own time of day), not a separate event for each day.
- [ ] Delete the event in Google Calendar, then change the call in Liraspaces. Expect: the event is made again.
- [ ] Delete the call in Liraspaces. Expect: the event disappears from the calendar and the second person is told it is cancelled.
- [ ] Disconnect Google and connect again without ticking the Calendar permission. Expect: calls still work, the panel offers **Allow calendar invitations**, and new calls email the invitation from Gmail as before.

### A47. Reminders by email (24 Nov 2026)  ◐
Needs email set up (docs/03-sop/email-setup.md) and two people with mailboxes you can read.
- [ ] Calls page. Expect: a box "Reminders by email" with two switches, both on. Without email set up Expect: both are disabled and the box says email is not set up.
- [ ] Schedule a call that starts in about 20 minutes and invite the second person. Wait until it is 15 minutes away. Expect: within a minute the second person gets "Reminder: ... starts in 15 minutes" with the time and the link; the person who scheduled it (not invited) gets nothing.
- [ ] Wait another few minutes. Expect: no second email for the same call.
- [ ] Make a repeating call (daily) and invite a team. Expect: each member gets one reminder per day.
- [ ] The second person switches off the call reminder and a new call comes up. Expect: they get nothing; the other invited people still do.
- [ ] Give a ticket to the second person (their exact name as assignee) with a due date of tomorrow. Expect: after 07:00 UTC they get "Due tomorrow: KEY" once; none for a done ticket, and none when two people in the organisation have the same name.
- [ ] The same person has no access to the ticket's space. Expect: no email.

### A46. Invite someone to one space (24 Nov 2026)  ◐
Hosted app. You are the Owner with at least two spaces that have tickets, and a project, a roadmap and a dashboard tied to the first space (plus ones tied to the other, and a dashboard across both). Use a second address you can open (or copy the link when email is not connected).
- [ ] People tab, **Invite**: type the address, choose the space, the access (Can view, Can edit or Can manage) and a role. Expect: choosing a space removes Admin from the roles and shows four switches (Linked projects, Linked roadmaps, Dashboards of this space only, Sprints), all on; the pending list says the space and the access.
- [ ] Open the invitation link in a private window, press **Create an account** and sign up with that address. Expect: after signing up you come back to the invitation and can press **Accept invitation** (confirm the address first when email is set up, A45).
- [ ] After accepting. Expect: "Open the shared workspace" and "Open my workspace"; press **Open my workspace**: you land in your own, empty workspace, never in the inviter's.
- [ ] Open the account menu. Expect: two entries, **My workspace** (in bold) and the inviter's workspace with "(invited)". Press the second. Expect: the app reloads in the shared workspace and stays there until you log out; after logging out and in you are in your own again.
- [ ] In the shared workspace. Expect: only the invited space in the sidebar, with a small **Invited** tag after its name; no other space; no Teams page content. Open the space: every ticket of it is listed.
- [ ] Projects, roadmaps, dashboards. Expect: only the project and roadmap tied to the invited space and the dashboard that uses only that space; nothing tied to the other space, none for a dashboard across both spaces.
- [ ] As the Owner, People tab, **Access**, kind **Space**, the invited space. Expect: a list "People invited to this space" with four switches per person. Switch off **Projects**; the person reloads. Expect: the projects are gone and roadmaps and dashboards stay. Switch off **Sprints**. Expect: the Sprints section and pages are gone for them, tickets still show.
- [ ] Invite someone with all switches off. Expect: they see the space's tickets and comments and no project, roadmap or dashboard.
- [ ] With **Can edit**: create a ticket, change one, comment, add a project and a roadmap for that space. Expect: it works; a project for another space is refused. With **Can view**: Expect: you can read everything but cannot create or change anything. With role **Viewer** and access Can edit: Expect: view only.
- [ ] As the invited person try to invite someone, rename or delete the space. Expect: not possible.
- [ ] As the Owner open the same space. Expect: no **Invited** tag for you, and you see what they created.
- [ ] Try to open another space of that organisation by its address while invited to one. Expect: not found, nothing leaks.
- [ ] Sign up with Google, then use Forgot password for that address. Expect: an email saying to use the Google button, no reset link; no password is ever asked for a Google account.

### A45. Confirm your email and reset your password (24 Nov 2026)  ◐
Needs email set up (docs/03-sop/email-setup.md) and a mailbox you can read. Without email set up only the last three lines apply.
- [ ] Sign up with email and password using your own address. Expect: an email "Confirm your email for Liraspaces" with a link to the site; in the app a small box at the bottom left asks you to confirm.
- [ ] Press **Send it again** in that box, then once more, then a third time. Expect: new emails the first times; then a message that a link was sent a moment ago.
- [ ] Open the link. Expect: "Your email is confirmed" and **Open Liraspaces**; the box is gone after you reload the app. Open the same link again: "This link did not work".
- [ ] On the log-in page press **Forgot password?**, enter your address. Expect: "Check your email", the same text for an address that has no account, and an email only for the real one.
- [ ] Open the reset link, type 5 characters and save. Expect: "Use at least 10 characters." Then a new password. Expect: "Password changed"; the old password no longer logs in, the new one does; an email says the password was changed.
- [ ] Use the reset link a second time, and one older than an hour. Expect: "expired or was already used" with a link to ask again.
- [ ] Be logged in on a phone, reset the password on the laptop. Expect: the phone is logged out.
- [ ] Invite a second address to your organisation; sign that person up but do not confirm; open the invitation. Expect: it asks them to confirm the address first. After confirming it works.
- [ ] Without email set up: open **Forgot password?** and send. Expect: a message that email is not set up; no confirm box in the app.

### A44. Already signed in: the public pages open the app (21 Nov 2026)  ◐
Hosted app, an account that is signed in.
- [ ] Sign in, then close the tab (do not log out) and open the site address again. Expect: you land in your workspace, not on the landing page.
- [ ] Close the whole browser, open it again and go to the site. Expect: the same.
- [ ] While signed in open the landing page and then `/login` by typing the address. Expect: each sends you to the app.
- [ ] Open `/signup`, `/terms` and `/privacy` while signed in. Expect: they show as normal, no redirect.
- [ ] Log out, then open the site address. Expect: the landing page.
- [ ] Sign in without **Remember me**, then leave the browser closed longer than the session hours. Expect: the landing page, and logging in asks for the password.
- [ ] On a phone sign in, then turn on **Desktop site**. Expect: you land in the app and stay signed in.

### A43. The call agenda lists every open ticket (21 Nov 2026)
Use a space that has more than ten To do tickets and more than ten Backlog tickets (the LIRA space does), and its Stand-up button.
- [ ] Open the Agenda tab, "By status". Expect: "Up next · To do" lists every To do ticket (its count in the heading equals the rows below it) and "Backlog" lists every backlog ticket, not only the first 8 and 6. Done tickets appear only under "Done in the last 24 hours".
- [ ] Switch to "By person". Expect: each person's card lists all their To do tickets under "Next" and all their backlog tickets under "Backlog", not three.
- [ ] Open a sprint call. Expect: the same lists, for the tickets of that sprint only; epics are never listed.
- [ ] Press "Copy call notes" and paste. Expect: the notes still give the top of each list only (8 To do, 5 backlog); this is deliberate, the notes are a summary.

### A42. Comment icon on the tickets of a call (21 Nov 2026)  ◐
Open a sprint, project or space call from its Stand-up button (the Agenda tab).
- [ ] Move the mouse over a ticket row. Expect: a small comment icon appears just before the note badge (for example "Overdue by 11d"); move the mouse away and it disappears.
- [ ] Do this in "By status" for every group (needs an update, blocked, in progress, done, up next, backlog), and in "By person" on the tickets of a person's card. Expect: the same icon.
- [ ] Press the icon. Expect: a box opens under the row, the ticket does not open, and the call stays open.
- [ ] Type a comment and press Post (or Ctrl+Enter). Expect: the box closes; open the ticket and the comment is in its activity, by you.
- [ ] Press the icon, then Cancel, or press Escape. Expect: the box closes and nothing is saved. Post is greyed out while the box is empty.
- [ ] Click the title, key or badge of a row. Expect: the ticket still opens as before.
- [ ] Use Tab to reach a row's icon. Expect: it becomes visible while it has the keyboard focus.
- [ ] Open the Calls page (Settings, Calls) and the hosted call list. Expect: no ticket rows there, so no icon.

### A41. Google sign-up connects Google for calls (21 Nov 2026)  ◐
Needs the same set-up as A40. Use a Google account that has never been used here, and `https://test.liraspaces.com`.
- [ ] On the landing page press **Google** in the sign-up bar. Expect: Google's page lists, besides your name and email, creating Meet links and sending email; agree to all of them.
- [ ] Back in the app open the account menu, **Stand-up calls**, then **Manage calls**. Expect: the page says Google is connected as your address and does not offer **Connect Google**.
- [ ] Schedule a call and leave the link empty. Expect: a `meet.google.com` link and an invitation email to the people invited.
- [ ] Log out, open `/login` and press **Google**. Expect: Google asks only who you are; you are signed in; Calls still shows Google as connected.
- [ ] Sign up with email and password instead. Expect: the Calls page offers **Connect Google**.
- [ ] Sign up with Google but untick the Meet or email permission. Expect: you are signed in, and Calls offers **Connect Google**.

### A40. Sign up and sign in with Google (21 Nov 2026)  ◐
Needs Google set up (docs/03-sop/google-setup.md), both redirect URIs in the Google client, and your Google account listed as a test user while the app is in Testing. Use `https://test.liraspaces.com`.
- [ ] Open `/login` and the landing page. Expect: the Google button, with the Google "G", is on (it says just "Google"). Without Google set up on the server it is greyed out.
- [ ] Press it with a Google account that has never been used here. Expect: Google's account chooser, then the permission page asking only to see your name and email; then the app opens signed in, with an empty workspace. The account menu shows your Google name and email.
- [ ] Log out and press Google again. Expect: the same account, no second workspace.
- [ ] Try to log in with that email and any password. Expect: "The email or password is not correct."
- [ ] Sign up with email and password for an address that you also own at Google, log out, then use Google with it. Expect: you are signed in to that account; the old password no longer works.
- [ ] Press Google and then Cancel at Google's page. Expect: back on the log-in page with "Google sign-in did not work. Try again, or use your email and password."
- [ ] Open `/api/auth/google/callback?code=x&state=y` directly. Expect: the log-in page with the same message, and nobody is signed in.

### A39. Fixes after the first look at the hosted app (21 Nov 2026)  ◐
Hosted app, a brand new account.
- [ ] Open the landing page, then log in, then open the app. Expect: light theme on all of them. Switch to dark on the landing page, log in: the app is dark too. Log out and in again, in another browser: your choice is still there.
- [ ] In the app press the logo at the top left. Expect: the For you page opens; you stay signed in and never land on the public pages.
- [ ] A new account: open Projects, Sprints, Roadmaps, the board and Forms. Expect: nothing is there, no sample projects, no sprints, no roadmap, no forms.
- [ ] Make a project. Expect: no letters badge before its name or in the sidebar; under the name it says "Owner:" with your own name; the project owner field starts with your own name.
- [ ] Landing page in dark mode, the black band. Expect: the blinking cursor is the same gold as the word "anywhere", while the word is typed.
- [ ] Scroll to "Discover the latest", away and back. Expect: the cards fly in quickly from the far right edge, one after another, each overshooting a little to the left before it settles.
- [ ] Open a project, press its call button (Project sync). Expect: a popup with the calls of that project; the call button is one button, with no second button beside it. As Owner the popup has Schedule a project sync, Change and Delete on a call, and a Manage calls button. Schedule one from the popup, change it, delete it.
- [ ] In the popup press Manage calls. Expect: the popup closes and the Calls page with every kind of call, filter buttons (All calls, Stand-ups, Project syncs, Sprint calls, Space calls), and Schedule a call with a choice of what it is for; a call made here shows in that project's popup.
- [ ] As a member invited to a call: press the call button on that project. Expect: a popup with the call and Join, and no Manage calls button and nothing to schedule, change or delete.

### A34. Scroll animations, names and project page (20 Nov 2026)  ◐
- [ ] On the landing page scroll to the black band, away, and back. Expect: each time, only the word "anywhere" is typed out one letter at a time (the words before it are already there) and the cursor blinks. With reduced motion on, it just appears.
- [ ] Scroll the "Discover the latest" boxes into view, away and back. Expect: the cards come in from the far right edge of the screen, fast, the first one first and each next one starting when the one before has arrived, like a train; again every time you scroll to the section. With reduced motion they simply appear.
- [ ] Footer. Expect: "Operated by WorldXAdmins, India"; the legal pages name WorldXAdmins.
- [ ] Open For you. Expect: no "Recent activity" panel.
- [ ] Open a project. Expect: the project initials sit in a small badge right before the project name; under it the lead shows as "Lead:", then the avatar, then the name (the signed-in person's name when no lead is set).

### A61. Viva answering through the Liraspaces server (24 Nov 2026)  ◐
Hosted edition only. Needs the server set up with `AI_PROVIDERS` and a key (see `api/README.md`). Try once with it not set up.
- [ ] Open Viva's settings. Expect: the **Model** list offers the built-in engine and **Liraspaces server**, and no Gemini or OpenAI-compatible choice; the Gemini key box is not shown. In the local edition the old choices and the key box are still there.
- [ ] Choose Liraspaces server, Save, and ask a question about tickets ("What is blocked?"). Expect: an answer that mentions only tickets you can see; the header says **Liraspaces server**.
- [ ] As a member who has no access to one space, ask about everything. Expect: nothing from that space appears in the answer.
- [ ] Ask Viva to create or move a ticket. Expect: the usual preview with Confirm and Undo, made by the built-in engine, not the model.
- [ ] With the server not set up (or the provider down), ask a question. Expect: Viva still answers with the built-in engine and no error is shown.
- [ ] Ask more than 30 questions in an hour (or lower the limit). Expect: the server answers are paused and the built-in engine answers instead.

### A62. Settings: users, teams and what each can reach (27 Nov 2026)  ◐
Hosted edition. Sign in as the owner, with at least one member invited, one team, and something shared with them (A46, A56).
- [ ] Open the account menu. Expect: **Profile**, **Settings** and **Log out**; Teams and access, Security and Calls are no longer listed there. Press **Settings**. Expect: a page with a rail on the left in three groups (Identity and management: Users, Teams, Access; Account: Account settings, Security; Workspace: Calls, Notifications, Import) and **Account settings** open.
- [ ] Press **Users**. Expect: the heading "Your people", three counts (people, teams, waiting to join), the invite form and the people list, each person with a round face, their teams and one line of what they reach ("2 spaces, 1 project", or "Everything" for the Owner and Admins). Press a person's name. Expect: the row is highlighted and a panel opens beside the list (below it on a narrow screen) with their name, role, teams and **Access** grouped by Spaces, Projects, Roadmaps and so on, each line with "Directly" or "Team <name>" and the level.
- [ ] In that panel change a level and press **Remove** on a direct line. Expect: the list updates. A line that comes through a team shows its level as a label, with no Remove and no level box. **Close** shuts the panel. Under **Give access** choose a kind, a thing and a level, press **Give access**. Expect: the row appears.
- [ ] Open the owner or an Admin. Expect: no table, only a line saying they can always reach everything.
- [ ] Press **Teams**, then a team's name. Expect: its members and its own Access table, changed the same way. **All teams** goes back.
- [ ] Press **Access**. Expect: "Who can reach what": a table with teams and people in rows and the things of the chosen kind in columns; the buttons Spaces, Projects, Roadmaps, Dashboards, Story boxes and Storyboards switch the columns. The Owner and Admins show one line, "Reaches everything". Change a cell. Expect: the level is saved; set it to **None**. Expect: the access is taken away. A person in a team that has access shows "Can edit via <team>" under their own cell. Under it, **Work on one thing in detail** opens the older per-thing editor, including what else of a space an invited person sees.
- [ ] Press **Import**, **Calls**, **Notifications** and **Security** in turn. Expect: each opens inside Settings with the rail still on the left, and does what it did before (A46, A56, A59, Account menu items).
- [ ] Sign in as a Member who may not manage access and open Settings. Expect: the rail shows only Account settings, Security, Calls and Notifications; typing `/settings/users` shows "You do not have access to manage people and teams here."
- [ ] Open the old addresses `/teams` and `/calls`. Expect: they land on Users and Calls inside Settings.
- [ ] Open the command palette (Ctrl+K) and type "settings". Expect: Settings, Calls and Users and teams are listed in the hosted edition only.

### A63. Hosted edition: Pace in dark, Mossgrove in light, one button (27 Nov 2026)  ◐
Hosted edition. The local edition is unchanged (all six palettes, Appearance in its Settings dialog).
- [ ] Open the app. Expect: a round sun or moon button on the top bar, just left of the notification bell, styled like the other round buttons on the bar.
- [ ] Press it in light mode. Expect: the whole app turns dark with the Pace palette; the button now shows the sun. Press it again. Expect: light with the Mossgrove palette. Reload. Expect: the choice is remembered.
- [ ] Press the gear on the top bar. Expect: the dialog opens on General; the list on the left has no **Appearance**, and there is no way to pick another palette anywhere.
- [ ] If this browser once saved another palette (for example Sorrel), reload. Expect: light is Mossgrove and dark is Pace.
- [ ] Open the local edition (`npm run dev`). Expect: no button on the bar, the gear opens on Appearance, and all six palettes can still be chosen.

### A64. Keyboard and screen reader basics after the code-health pass (29 Nov 2026)  ◐
Both editions. Use only the keyboard for the first four steps.
- [ ] Open a space's Summary, the Capacity view (by assignee and by epic), a project's Overview, the notification bell and the calendar. Press Tab. Expect: each ticket row or card in them gets a visible focus ring, and Enter or Space opens the ticket, as a click does.
- [ ] On a ticket's attachments area press Tab until it is focused, then Enter. Expect: the attach picker opens.
- [ ] In Create space, Create project, Create issue, the roadmap item and milestone dialogs, the stand-up Schedule and Team tabs, Profile and General settings and the form builder, click a field's label. Expect: the cursor goes into that field. With a screen reader, each field is read with its label.
- [ ] Open any dialog and press a button that is not Save or Create (Cancel, Close, Add a field, a chip). Expect: it does only its own job; the dialog is never submitted by it.
- [ ] Open a storyboard and zoom with the buttons. Expect: the zoom figure (100%) changes as before.
- [ ] Open Settings, Security, and start two-step sign-in. Expect: the setup key is shown and can be selected as before.
- [ ] Hosted edition: sign up 21 times from one network within 15 minutes. Expect: the 21st says "Too many new accounts from this network. Wait a few minutes and try again." and no account is made.

### A65. Button groups, toggle rows and lists after the third code-health pass (29 Nov 2026)  ◐
Both editions. Look for layout changes as well as behaviour.
- [ ] Open the storyboard (shape panel, colours, view switch), Appearance settings, Create sprint, a story box (Vote hand, Teams and People), the command palette and the Access matrix. Expect: each group of buttons looks exactly as before (no border, no extra space) and wraps the same way on a narrow window.
- [ ] Open Board settings, Bulk actions, Notification settings and the "link a space" choice in Create project. Click a row's text, then its checkbox or radio. Expect: each click toggles it once. Press Tab to the checkbox and Space. Expect: it toggles too.
- [ ] Open a roadmap and drag a bar, then press Today. Expect: the bar moves as before and the view scrolls to today. Open a roadmap whose items have no epics. Expect: the epics are made once, as before.
- [ ] Open a ticket, type a title without saving, then add a comment. Expect: the typed title stays. Open another ticket. Expect: a fresh draft.
- [ ] Ask Viva for something that answers with a table and with **bold** text, and open the dashboards, sprint reports and roadmap timeline. Expect: everything draws as before, with no warnings in the browser console.
- [ ] Open the command palette (Ctrl+K), a delete confirmation and the ticket crash screen, and click the dimmed backdrop. Expect: each closes; clicking inside the box does not. Escape closes the palette.
- [ ] Click a ticket title in the popup and a dashboard name. Expect: each opens for editing as before; with Tab they are reachable and Enter opens them too.
- [ ] In an empty board column press Tab to "Add issue" and Enter. Expect: the create dialog opens.
- [ ] On the calendar, Tab to a ticket chip and press Enter. Expect: the ticket opens. Dragging a chip to another day still moves its due date.
- [ ] Click anywhere on a roadmap card, a project card, a sprint planning card, a sprint ticket row and a stand-up ticket row. Expect: each opens, and its own buttons (star, menu, standup, move, select, comment) do only their job. Tab reaches each card's name; Enter opens it.
- [ ] Drag a planning card between Backlog and Sprint, and a board card between columns. Expect: both still move. On the board, Tab to a card and press Enter. Expect: it opens; Space still lifts it to move.
- [ ] Open a ticket's attachments (hosted and local) and the board's Attachments dialog. Tab to the drop area and press Enter. Expect: the file picker opens; dropping files still works.

### A66. Widgets, storyboard and cards after the fifth code-health pass (29 Nov 2026)  ◐
Both editions. Use the mouse first, then only the keyboard.
- [ ] Open any date field. Expect: the month shows as before; Tab reaches each day and Enter picks it; the small x beside a filled date clears it without opening the calendar.
- [ ] Create sprint: pick each sprint length with the mouse, then with the arrow keys. Expect: the cards highlight as before and a focus ring shows when using the keyboard.
- [ ] Open a ticket and switch Blocked on and off, with the mouse and with the arrow keys. Expect: the pill slides and the blocker picker opens as before.
- [ ] Open a filter (status, assignee, labels) on the Filters page and the board. Expect: the same list, now with tick boxes; search still narrows it; a single-choice filter allows one.
- [ ] Command palette (Ctrl+K): arrow keys and Enter run the highlighted item; clicking an item runs it.
- [ ] Storyboard: click an idea, double-click it to edit (the box takes the cursor), add a child with +, fold and unfold, double-click a shape and a line handle, open and write a comment. Expect: all as before. Press Tab into the board and use the arrow keys: the selected idea is read out by a screen reader.
- [ ] Board: drag a card by its title and by its empty area. Expect: both drag. Click the card to open it; its menu and parent pill do only their job.
- [ ] Customise sidebar: drag a row by its grip to reorder; open a row's menu and click inside it (stays open), then outside (closes).
- [ ] Attach a file from a ticket: click the dashed area (the picker opens) and drop a file on it. Paste a link (the link box takes the cursor).
- [ ] Print a sprint report (Ctrl+P). Expect: only the report prints, as before.
- [ ] Switch to dark mode and look at status, priority and type badges on the board, in a ticket, in sprint planning and on a dashboard. Expect: the same soft tints as before, never a pale light-mode badge; in light mode, unchanged.

### A67. After the sixth code-health pass: same screens, smaller parts (29 Nov 2026)  ◐
Both editions. Nothing should look or behave differently; this is a quick pass over the screens whose code was split.
- [ ] Board: open a ticket, drag a card, use the card menu and WIP limits, open Board settings, Bulk actions, Attachments and Documents. Expect: as before.
- [ ] Filters page, For You, a space's Summary and Capacity, Projects (overview, a project's tabs, create a project), Sprints (overview, planning, reports, all tickets), Stand-ups (schedule, team, agenda), Settings (users, teams, access, security, devices). Expect: as before.
- [ ] Roadmaps (timeline drag, planner, item and milestone dialogs), Storyboards (draw, edit, comment), Dashboards (wizard, home, a dashboard), Story boxes, Viva chat and its settings, the top bar (search, notifications, your work, account menu), the sidebar (sections, customise). Expect: as before.
- [ ] With a screen reader or the browser's accessibility panel: icon-only buttons (close, clear search, remove attachment, card menu) are read with a name; the account button is read starting with your initials.
- [ ] Local edition: save tickets, settings and a snapshot, then reload. Expect: everything is kept; the terminal shows the LAN address through Vite when started with `dev:lan`.

### A68. Ticket rows line up on every page (29 Nov 2026)  ◐
Both editions. Use tickets with different statuses (Backlog, To Do, In Progress, Done), some with and some without story points, a sprint, a carried-over mark or a Blocked flag. Check at full width and again with the window about 720 px wide.
- [ ] For You, "Assigned to me" and "Overdue & due soon". Expect: on every row the space key, sprint chip, priority, status, story points, avatar and the sprint select sit in the same column; a ticket with no points leaves an empty gap instead of moving the rest; a long status is cut with "..." and shows in full on hover.
- [ ] Sprints, a sprint's ticket list and All tickets (with and without grouping by sprint). Expect: the same columns on every row; the Blocked tag sits before the title and does not move the columns.
- [ ] Sprint planning, both lists (Backlog and Sprint). Expect: status, points and avatar line up on every card; the + and - button is at the right edge.
- [ ] A space's List view, a project's Tickets tab and the Filters results. Expect: type, key, status, priority, assignee and dates are in one column each, as they come from a table.
- [ ] Stand-ups, Agenda tab, "Needs an update", "Blocked" and "In progress". Expect: the note pill and the avatar are in the same place on every row; a long note is cut with "..." and shows in full on hover.
- [ ] At about 720 px on each page above. Expect: no sideways scroll of the page; the space key and sprint chip are hidden below about 1024 px and the story points below about 768 px, on every row alike, and the other columns stay lined up; the title takes what is left (up to two lines, full text on hover); no column overlaps another.


### A69. Progress rings and recent activity line up (29 Nov 2026)  ◐
Both editions. Check in light and dark mode, at a normal width and on a very wide screen (about 2560 px).
- [ ] A space's Capacity tab, header card on the right. Expect: "Sprint progress", then "92 of 104 done" and "3 in progress" in small grey text; the ring beside it shows the percent (88%) in its centre, clear of the arc; at 100% the three digits still do not touch the ring; with a sprint of no tickets it reads "0 of 0 done" and "0 in progress" with 0% in an empty ring.
- [ ] A space's Summary tab, header card on the right. Expect: "Completion rate" with "92 of 104 done" under it; the percent (88%) is shown once, in the centre of the ring, clear of the arc, also at 100%; a space with no tickets reads "0 of 0 done" and 0%.
- [ ] Projects, open a project, Overview, "Recent Activity". Expect: on every row the status pill (In Progress, Done, Backlog) starts at the same place and the date (Today, Yesterday, 4 days ago) lines up on the right edge; the title takes the space between and is cut with "..." when long; a long status or date is cut and shows in full on hover.
- [ ] With a screen reader or the accessibility panel: each ring is read as a picture with a name such as "88% done".

### A70. Failures that now show, and sign-in limits (30 Nov 2026)  ◐
Delete messages: local edition. Sign-in limits and uploads: hosted edition.
- [ ] Delete a ticket while the save fails (local edition: make the data folder read-only, or stop the dev server, then confirm the delete). Expect: "Could not delete. Try again." under the buttons; the dialog stays open and Cancel works; closing and reopening the dialog clears the message.
- [ ] Card menu on the board, and the status button in an open ticket's side panel. Expect: a screen reader reads each status button by the status shown on it.
- [ ] Hosted: try to log in with a wrong password more than 20 times within a minute from one browser. Expect: a "too many attempts" message and the request refused (429) until the minute is over; a correct log-in works again after it.
- [ ] Hosted: attach a PNG, a PDF, a .docx and a .md file to a ticket. Expect: all upload and download. Attach a file named page.html or picture.svg. Expect: refused with a clear message.

### A71. People and teams, local edition (30 Nov 2026)  ◐
Gear menu, Settings, **People and teams** (local edition only; the hosted edition keeps its Users and Teams pages). Use a copy of your workspace.
- [ ] Open Settings. Expect: **People and teams** is in the left list under Workspace Settings, after Profile; the page says "People here are for assigning and stand-ups. Nobody signs in and no email is sent."
- [ ] With no people. Expect: "No people yet. Add the first person." and, under Teams, "No teams yet."
- [ ] Add a person with a name and an email. Expect: the row shows the name, the email and "0 teams"; the form empties.
- [ ] Add a person with an empty name, then one with a bad email. Expect: a red message beside the form ("Name: Enter a name", "Email: Enter a valid email address") and nobody is added.
- [ ] Press **Edit** on a person, change the name, press **Save**. Expect: the row shows the new name. Press **Edit** then **Cancel**: nothing changes.
- [ ] Add a team, press **Members**, tick two people. Expect: "2 members"; each of those people shows "1 team".
- [ ] Press **Rename** on the team, give it a new name, **Save**. Expect: the new name shows; an empty name is refused with a message.
- [ ] Press **Remove** on a person. Expect: a confirmation; **Cancel** keeps them; **Remove** takes them out of the list and out of every team.
- [ ] Press **Remove** on a team. Expect: a confirmation; the people stay.
- [ ] Reload the page. Expect: the people and teams are still there, and data/teams.json holds them (check a copy of the workspace, not your own).
- [ ] Open a stand-up call for a space. Expect: the people from the stand-up still show with their emails; a person whose email is not a valid address is left out.
- [ ] Walk the page with the keyboard only. Expect: every field has a visible label, Tab reaches every button, Enter submits a form, the member list is one group named after the team.
- [ ] Dark and light mode. Expect: text, borders and the red messages are readable in both.

### A72. People tab of a space and a project, local edition (30 Nov 2026)  ◐
Use a copy of your workspace. Add two people and one team with members in Settings, People and teams first.
- [ ] Open a space. Expect: a **People** tab follows **Capacity** in the tab bar.
- [ ] Open the **People** tab with no people or teams in Settings. Expect: "No people or teams yet. Add them in Settings, People and teams."
- [ ] Open it with people and a team. Expect: "No team linked yet." and "No one linked yet."; "Everyone who can be assigned here: 0 people".
- [ ] Choose a team, press **Add**. Expect: the team shows with its member count and a **Remove** button; it leaves the choice; its members appear in "Everyone who can be assigned here".
- [ ] Choose a person, press **Add**. Expect: the person shows with their email; the count and the names update; a person who is also in the linked team is listed once.
- [ ] Press **Remove** on a team and on a person. Expect: each leaves the list and the names update.
- [ ] Open the stand-up of the space. Expect: a person linked on the People tab is in its list.
- [ ] Reload the page. Expect: the links are still there.
- [ ] Open a project, then its **People** tab (between **Technical Details** and **Settings**). Expect: the same panel, with its own links, worded for a project.
- [ ] In Settings, remove a linked person and a linked team. Expect: they are gone from the People tab of the space and the project.
- [ ] In Settings, People and teams, make a removal fail by filling the browser storage (or blocking it). Expect: a red message beside the person, team or member list, and nothing removed.
- [ ] Hosted edition (`npm run hosted`). Expect: no People tab on a space or a project.
- [ ] Walk the tab with the keyboard only. Expect: every choice has a visible label, Tab reaches Add and every Remove, Enter on the choice and Add works.
- [ ] Dark and light mode. Expect: text, borders and the red messages are readable in both.

### A73. Who a ticket can be given to, local edition (30 Nov 2026)  ◐
Use a copy of your workspace. Add three people in Settings, People and teams, and link two of them to a space on its People tab.
- [ ] Open a ticket of that space and open its Assignee list. Expect: Unassigned, the two linked people and you (once each, sorted); the third person and the old sample names (Alex Morgan, Sarah Connor, Dev Team) are not offered.
- [ ] Open a ticket of a space with nobody linked. Expect: only Unassigned and you, with the hint "Link people or teams on the space's People tab to assign them." under the Assignee in the ticket.
- [ ] With the ticket open, link another person on the space's People tab. Expect: the list gains that person without a reload.
- [ ] Give a ticket to someone, then unlink them from the space. Expect: the ticket still shows them as its assignee, and the list still holds their name.
- [ ] Board, Bulk actions, Reassign To. Expect: the same people as the ticket list, plus Unassigned; Apply gives the chosen person (with their initials) to the selected tickets, and Unassigned clears it.
- [ ] In Settings, People and teams, rename a person who has tickets (an epic too) and press Save. Expect: those tickets, in the board and the ticket view, now show the new name and initials; tickets of others are unchanged.
- [ ] Change only a person's email. Expect: their tickets are not touched.
- [ ] Hosted edition (`npm run hosted`). Expect: the Assignee list is the space's members from the server, as before.
- [ ] Walk the Assignee list with the keyboard only. Expect: it opens and chooses with the keyboard and its label is read out.
- [ ] Dark and light mode. Expect: the list and avatars are readable in both.

### A74. Assignee filter and team capacity (30 Nov 2026)  ◐
Use a copy of your workspace with two teams in Settings, People and teams, and tickets given to their members.
- [ ] Sprints page, ticket list. Expect: the filter row shows Status, Space and Assignee; Assignee lists the teams ("Team: X") first, then people, then Unassigned, and has a search box.
- [ ] Choose a team. Expect: only its members' tickets show and the count reads "n of total". Choose a person and Unassigned together. Expect: both kinds show. Press Clear filter. Expect: all three filters reset.
- [ ] Remove a person in Settings, then filter by their name. Expect: their older tickets are still found by name, and their former team no longer matches them.
- [ ] All tickets page. Expect: the same Assignee filter; "Showing x of y" updates and the list goes back to the first page.
- [ ] Space, Capacity, group by assignee with no teams set up. Expect: no Person or Team choice, the people view as before.
- [ ] With teams set up. Expect: a "Group assignees by" choice of Person and Team, Person chosen. Choose Team. Expect: one card per team with its members' tickets; a person in two teams is in both; unassigned tickets and people in no team are under "No team".
- [ ] Hosted edition (`npm run hosted`). Expect: Assignee offers only the people found on tickets and Unassigned; Capacity has no Team choice.
- [ ] Use the Assignee filter and the Person or Team choice with the keyboard only. Expect: both work and their labels are read out.
- [ ] Dark and light mode. Expect: the filter and the team cards are readable in both.

### A75. Teams on stand-ups, the sprint page, mentions and initials (30 Nov 2026)  ◐
Use a copy of your workspace with two teams (each with members) and a few saved people in Settings, People and teams.
- [ ] Open a space's stand-up, Team tab. Expect: an "Add a person or team" choice lists the teams first ("Team: X"), then saved people not on the call yet.
- [ ] Choose a team and press Add to call. Expect: its members appear in the list, ticked for the invite, the team shows under the list with its member count, and the Team (n) count goes up.
- [ ] Add a person who is also in that team. Expect: they are listed once.
- [ ] Remove the team with its trash button. Expect: the team and the members who came only through it leave the list; people added by hand stay.
- [ ] Open the stand-up of a project, then of a sprint of the same space. Expect: the teams linked at space level are on the call too.
- [ ] Open the stand-up of a sprint across all spaces after linking teams in two spaces. Expect: the teams of both spaces are on the call, each once.
- [ ] Sprints page with a team linked to the sprint's call. Expect: a line "Teams: A, B" under the page title; with none linked, no line.
- [ ] Sprint ticket list, Assignee filter. Expect: the sprint's teams come first in the list, then the other teams, people and Unassigned.
- [ ] Type @ in a ticket description or comment in the local edition. Expect: the people in the directory and you are offered, and no sample names such as Alex Morgan or Dev Team.
- [ ] On the board grouped by Assignee, drag a ticket to a person called "Varun Tej". Expect: the ticket shows the initials VT, like any other two-word name.
- [ ] Hosted edition (`npm run hosted`). Expect: the mention list is as before.
- [ ] Use the Add a person or team choice and the Remove team button with the keyboard only. Expect: both work and their labels are read out.
- [ ] Dark and light mode. Expect: the team list and the choice are readable in both.

### A76. Dropdown colours, assignees of the space only, grouped call agenda (30 Nov 2026)  ◐
Use a copy of your workspace with two spaces, a person linked to each, and one team linked to the first.
- [ ] Dark mode: open the Assignee choice of a ticket and the "Choose a team" choice of a People tab. Expect: the open list uses the theme's dark surface and light text, the chosen row is tinted with the theme's accent colour, and no light blue row or white list shows.
- [ ] Light and the other themes: open the same choices. Expect: the list uses the theme's own surface and text, readable and not a different colour from the page.
- [ ] Open a ticket of the first space, Assignee. Expect: Unassigned, you, the people linked to the space and the members of its linked team; nobody linked to the second space.
- [ ] Open a ticket of the second space, Assignee. Expect: its own linked people and you; not the first space's people or team members.
- [ ] Unlink a person on the space's People tab and open a ticket again. Expect: they are gone from the list; a ticket already given to them still shows them as its assignee.
- [ ] Open a ticket of a space with nobody linked. Expect: Unassigned and you only, and the line "Link people or teams on the space's People tab to assign them."
- [ ] Board, Bulk actions, Reassign To in a space with nobody linked. Expect: you and Unassigned, with the same line below.
- [ ] Open a sprint call (Sprints page, call button), Agenda. Expect: three buttons By status, By person, By space in a group named "Group the agenda", By status pressed, and the agenda as before.
- [ ] Press By person. Expect: both are pressed; each person has a block with the status sections of their tickets. Press By status off. Expect: the person cards as before.
- [ ] Press By space with By person and By status on. Expect: a block per space, inside it a block per person, inside it the status sections. Tickets with no space are under "No space" and tickets nobody has under "Unassigned".
- [ ] Try to switch off the last pressed button. Expect: it stays pressed.
- [ ] Spaces filter beside the buttons (only when the call has tickets from two or more spaces). Choose one space. Expect: the counts at the top (Need an update, In progress, ...) and the agenda cover only that space; clearing brings all back. With many spaces a search box narrows the list.
- [ ] Copy call notes with several groupings on and one space chosen. Expect: the pasted notes follow the same grouping and only list that space's tickets.
- [ ] Use the three buttons and the Spaces filter with the keyboard only. Expect: Tab reaches each, Enter or Space presses it, and the pressed state is read out.
- [ ] Dark and light mode. Expect: the buttons, the filter and the grouped blocks are readable in both.

### A77. Status moves one step at a time, hosted edition (5 Dec 2026)  ◐
Hosted. An Owner, a Member and a Guest given Edit on a space, a Member given Manage on it, and a Viewer. Local edition: check once that none of this applies there.
- [ ] As the Member with Edit, Board: drag a To Do card to In Progress, then back to To Do. Expect: both moves are kept after a reload.
- [ ] As the Member with Edit: drag a To Do card to Done. Expect: the card stays in To Do and a short toast says "Move one step at a time".
- [ ] As the Member with Edit: move a Done ticket to In Progress (drag or the ticket's Status menu). Expect: it is reopened and kept.
- [ ] As the Member with Edit: open a To Do ticket, Status. Expect: Backlog, To Do and In Progress can be chosen; Done is greyed out and its tooltip says "Move one step at a time. Someone who manages this space can move it further."
- [ ] As the Guest with Edit: the same two checks. Expect: the same.
- [ ] As the Member with Manage and as the Owner: drag a Backlog card to Done; open a ticket and choose any status. Expect: allowed, kept after a reload.
- [ ] As the Member with Edit: Filters page, tick 10 tickets of the space (some in To Do, some in In Progress), Set status Done, Apply. Expect: the In Progress ones move, and the line says "Updated N tickets; M of 10 skipped: one step at a time".
- [ ] As the Member with Edit: Board, Bulk actions, Select all, Change Status to Done, Apply. Expect: only the In Progress tickets move, and the message ends with "M of N skipped: one step at a time". The status list shows Backlog, To Do, In Progress, Done.
- [ ] As the Viewer: open a ticket of the space. Expect: nothing can be changed (as before).
- [ ] Local edition: drag a Backlog card to Done and bulk-move tickets two steps. Expect: allowed, no toast, nothing skipped.
- [ ] Use the ticket's Status menu with the keyboard only. Expect: the greyed-out choices are skipped or cannot be pressed, and the tooltip text is available.
- [ ] Dark and light mode. Expect: the greyed-out statuses and the toast are readable in both.
- [ ] Board: hover the Add button of In Progress and Done. Expect: "Add issue (new tickets start in To Do)"; pressing it opens Create with Status To Do, and the Status choice offers only Backlog and To Do (both editions).
- [ ] As the Member with Edit: edit a roadmap item whose epic is in Backlog, set the item to Done, Save. Expect: the epic keeps Backlog and a notice says "Epic ... keeps its status. Someone who manages this space must move it." As the Owner: the epic moves to Done.
- [ ] As the Member with Edit: ask Viva "move <a To Do ticket> to done". Expect: "Not moved ... Someone who manages this space must move it to Done", and the ticket stays in To Do. "move it to in progress" works.
- [ ] Hosted, any refused change (for example two browsers, the Owner removes the Member's grant, then the Member renames a ticket). Expect: one message "Change not saved" with the server's reason, the ticket shows the server's value again, and the browser's network panel shows no repeated requests every 5 seconds. With the server stopped, a change is retried every 5 seconds until it comes back.
- [ ] As the Member with Edit: Roadmap of the space, create epics for an item that is Done. Expect: its epic (and checklist task) is created in To Do, with no error. As the Owner: the epic is created in Done.

### A78. Palette, keyboard shortcuts, pinned filters, ticket templates (5 Dec 2026)  ◐
Use a copy of your workspace with two spaces (one with the key CERT), a project and a sprint.
- [ ] Ctrl+K, type part of a project name. Expect: a Projects group with it; Enter opens the project. Type a sprint's name. Expect: a Sprints group; Enter opens the sprint.
- [ ] Ctrl+K, type a ticket key exactly (CERT-12). Expect: that ticket first in Tickets, above CERT-120 and the like; never more than 8 per group.
- [ ] Ctrl+K, type "create bug in CE". Expect: "Create a bug in CERT" under Actions; Enter opens the Create dialog with CERT chosen and the type set to Bug (task and epic likewise). "new task cert" and "add an epic" work too; "create bug in NOPE" offers no such action.
- [ ] On a page with nothing focused press c. Expect: the Create dialog opens. Press g then b. Expect: the board of the current space. Press ?. Expect: "Keyboard shortcuts" lists Ctrl K, /, c, g b and ?; Escape closes it.
- [ ] Type c, g b and ? inside a ticket's title, a description, a comment and the search box. Expect: they are typed, nothing opens. With a dialog open, c does nothing.
- [ ] Open a space, More, Shortcuts. Expect: the menu closes and the same list opens.
- [ ] Filters page, save a filter, press its pin button. Expect: the pin is pressed and "Pinned filters" appears in the sidebar with its name. Click it from another page. Expect: the Filters page opens with that filter applied and the address is plain /filters again. Unpin it. Expect: it leaves the sidebar.
- [ ] Hosted edition (`npm run hosted`): pin a filter, sign out and in again, or open another browser. Expect: the saved filter and its pin are still there, and another account does not see them.
- [ ] Ticket templates (the **From template** row at the top of the Create dialog): fill in type, title prefix, description, labels and priority, Save as template, name it. Open Create again, choose it, Fill in. Expect: the fields are filled and the prefix goes before what was typed (once). Delete it after the question. Expect: it is gone for everyone (hosted: another account of the organisation sees the change after reload).
- [ ] Save as template with nothing filled in, or a name already used. Expect: a dialog saying why; nothing saved.
- [ ] Keyboard only: reach the pin button, the template choice and its buttons; their names are read out. Dark and light mode: the shortcuts list, the Pinned filters heading and the picker are readable in both.

### A79. A refused delete comes back; the server writes the status history (hosted, 6 Dec 2026)
- [ ] As a Viewer, delete a ticket and then a space. Expect: one "Not deleted" message each with the server's reason, and the ticket, and the space with all its tickets, reappear without refreshing the page. With the server stopped, a delete stays gone and is retried until it is accepted.
- [ ] Move a ticket's status (for example To Do to In Progress to Done), then open its history and the cycle-time figures. Expect: each move is recorded with the right time (the server writes it), with no error and no duplicate entries.

### A80. The board's sprint filter shows only that sprint's tickets and open epics (6 Dec 2026)
- [ ] On a space board pick the current sprint. Expect: closed epics of earlier sprints are not in Done; open epics of earlier sprints and epics with a ticket in the sprint still show.
- [ ] Do the same on a project's Board tab. Expect the same result; picking the earlier sprint shows its closed epics.

### A81. The server records when a ticket was done (hosted, 7 Dec 2026)
- [ ] Move a ticket to Done. Expect: its resolved date and cycle time use that moment; reopen it and the resolved date is cleared.
- [ ] Open the dashboards after moving it to Done and back. Expect: throughput counts it once, in the week it was done.

### A82. The server records who did what on a ticket (hosted, 7 Dec 2026)

- [ ] Create a ticket: the reporter is you, and the history says you created it, at the right time.
- [ ] Change the status and other fields: each history entry carries your name and the server's time.
- [ ] Mark a ticket Blocked, then unblock it: the blocked time is set, then cleared.
- [ ] Add a subtask: its time is when you added it.
- [ ] Add a comment: it shows your name and time. Another member cannot edit it (no Edit button, or a refusal message), and your text stays in the box when a comment is refused.
- [ ] A Viewer cannot comment.

### A83. Comments in the hosted edition: own comments only, and files (8 Dec 2026)

- [ ] Two members with the same initials (for example Sara Lane and Sam Lee, both SL) comment on one ticket. Each sees the Edit button only on their own comment, not on the other's.
- [ ] A member who manages the space sees Edit on an older comment that has no recorded author; a member who only edits does not.
- [ ] Post a comment with a file chosen through "Attach files": the comment shows the file, its Download button saves it, and the same file is listed in the ticket's Attachments panel without reopening the ticket.
- [ ] Edit your comment: add a second file and remove the first. The comment shows the new list; the removed file stays in the Attachments panel.
- [ ] Choose a file the server refuses (too big or a blocked kind). Expect: a "Comment not saved" message naming the file, nothing posted, and your text and files still in the box.
- [ ] Put hostile HTML in a ticket description and in a comment (a script tag, an onerror image, a javascript: link). Expect: it is shown as harmless text or removed, nothing runs, and reloading shows the same cleaned text.
- [ ] Assigned-to-me views (For You, "show only my tickets", a project's My tasks, the dashboards' "me" filter) list only tickets given to you, not tickets of someone with the same initials.

### A84. Files are checked for malware, with progress and popups (hosted, 8 Dec 2026)

- [ ] Add a file of a few MB to a ticket's Attachments panel. Expect: a bar fills with a real percentage ("Uploading 64%"); close the ticket and open another page while it uploads, then come back: the upload carried on and the file is in the list.
- [ ] Add three files at once (drop or browse). Expect: all three show their own bar and finish; one failing (for example a blocked kind) shows "Upload failed" with Retry and Dismiss and does not stop the others. Retry sends it again.
- [ ] After the upload ends, watch the file. Expect: a moving bar "Checking for malware" with no Download button, then a popup at the bottom right "<file> uploaded" with View (it opens the ticket) that closes by itself after about 5 seconds; the row shows Download.
- [ ] Upload a text file holding the standard EICAR test string (a harmless test pattern, never a real virus). Expect: the row shows "Blocked: malware found" with Remove, and a popup "Malware detected in <file>. It was not added." that stays until you close it; a screen reader announces it.
- [ ] While a file is still being checked (or blocked), try to download it from the panel and from a comment chip. Expect: there is no Download button, and a download address asked for by hand is refused by the server with a message.
- [ ] Leave a file in the checking state for about a minute (for example with the scanner stopped). Expect: after about a minute "Could not be checked" with Remove and a popup that stays until closed. Then let the scanner answer late: the row and a popup update to "Ready" ("<file> uploaded") or "Blocked" without a reload.
- [ ] Post a comment with two or three files. Expect: every file shows its own bar at the same time; if one is refused nothing is posted, the message names that file and why, the text and files stay, and sending again does not upload the files that already arrived.
- [ ] Sign in as the Owner or an Admin and open the bell after a file was blocked. Expect: an entry "Blocked" naming the file and the ticket, which opens the ticket; a member sees no such entry.
- [ ] Post a comment with a file chosen through "Attach files" and post it at once. Expect: the comment is posted while the file is still being checked; its chip says "Checking for malware" and has no Download until it is clean, then shows Download.
- [ ] With the operating system set to reduce motion, upload a file. Expect: the popups appear and disappear with no sliding, and the checking bar does not pulse.

### A85. Written stand-up notes (hosted, ADR-0013, 11 Dec 2026)

- [ ] As a Member open **Settings**, **Calls**. Expect: the tabs **Calls** (selected) and **Stand-up notes**, and the calls first. Open **Stand-up notes**: a "Stand-up notes: Whole organisation" section with a day switcher (previous day, the date, next day, Today; Today is dimmed but still looks like a button on the current day), the form "My entry" with Done, Doing and Blockers open, and the line "No notes for this day yet." while nobody has written. While it loads, grey rows (a circle and two lines) appear, never a spinner.
- [ ] Write only Doing and press **Save**. Expect: the button reads "Saving", then the form closes into your note as a compact card (your round initials, "You", Edit and Delete) with "Saved at" and the time; reload the page and the text is still there. Press **Edit**: the form opens with your text and the cursor in Done; **Cancel** returns to the card without saving. Press **Save** with all three fields empty or only spaces: the button stays off. Paste more than 2000 characters in one field: a message says at most 2000 and Save stays off.
- [ ] Sign in as a second person and open the same section. Expect: a line "Changed since" the previous working day "(as recorded on the tickets)" once above the notes; your own note as a compact card; a prompt "Write your note for" the day with **Write** if you have none yet while others do; the first person's entry as a card with their round initials and what they wrote, Blockers in the warning colour with a small triangle, and beside it (under it on a phone) the tickets that moved as "KEY title" with the old and new status as coloured chips and an arrow between (a status Lira does not know reads as words, such as "In review", never raw lowercase), or "No status changes".
- [ ] Open the same note in two windows, change and save it in one, then change and save it in the other. Expect: "This note was changed in another window." and **Load the newer one**, which shows the newer text.
- [ ] Press **Delete** on your note's card. Expect: a question first; after you confirm the card is gone for you and for the other person, without a reload, and the "Write your note" prompt (or the open form, when nobody else wrote) takes its place.
- [ ] Have the second person save a note while you watch the page. Expect: it appears within a second or two without a reload.
- [ ] As an Owner or Admin: on the Calls page's **Stand-up notes** tab (the whole organisation) the line "Not written yet:" lists the invited people who have no note for the day, by name; it is not shown to a Member. Open the Notes tab of a space, project or sprint's call popup: the line is not there, whatever the organisation holds.
- [ ] Sign out of the organisation (no active organisation) and open a call popup's Notes tab. Expect: "You are not signed in to an organisation.", never grey rows that stay.
- [ ] Use the previous-day button. Expect: yesterday's notes with your card (and Edit); two days back the notes show without Edit, Write or a form and the line "Notes can be changed until the end of the next day." Next day is off on today. Today returns.
- [ ] On a Monday, the "Changed since" heading says Fri; on a Tuesday it says Mon.
- [ ] Sign in as a Guest given View on a space and open that space's call button, Notes tab. Expect: the notes can be read, there is no form, and the line "You can read these notes but not write them." A Viewer sees the form.
- [ ] Stop the API and reload. Expect: "Stand-up notes could not be loaded." with **Retry**; text typed in the form stays; after the API is back, Retry shows the notes.
- [ ] Write `<b>bold</b> <img src=x onerror=alert(1)>` in a field and save. Expect: it shows as that exact text for everyone, nothing runs.
- [ ] Open a space, project or sprint's call button. Expect: tabs **Calls** and **Notes** in the popup; Notes shows that thing's notes, separate from the organisation's.
- [ ] Keyboard only: reach the tabs, the day buttons, Edit, Delete, the three fields, Cancel and Save with Tab (arrows between tabs are not needed); every control has a visible name when read by a screen reader (the arrows are "Previous day" and "Next day").
- [ ] Sign in as a Guest given View on one space. Expect: the Calls page has no tabs, only the calls; the sprint call popup of a sprint for all spaces has no Notes tab; the space's own call popup still has Notes, read only.

### A86. Sprints kept by the server (hosted, ADR-0015, 11 Dec 2026)

- [ ] As the Owner, open a past sprint with unfinished tickets and press **Close sprint**, with a retrospective. Expect: the sprint reads closed, the unfinished tickets are in the next sprint (their old sprint listed as carried over), and the closed date is today's. Closing it again is not offered.
- [ ] As a Member with Manage on the space, close a sprint of that space. Write a retrospective in the same step. Expect: it closes, the tickets move, and the retrospective is kept (reopen it from the closed sprint to see it); no "only Owners and Admins" popup appears.
- [ ] As a Member with only Edit on the space, press **Close sprint**. Expect: a popup says closing needs Manage access, the dialog stays open, and nothing moved.
- [ ] As the Owner set a goal, a capacity and the spaces of a sprint, and tick a retrospective action. Open the same sprint in a second window (another sign-in). Expect: the second window shows each change within a second or two without a reload.
- [ ] As a Member with only Edit (or no access) on the space, change a sprint's goal. Expect: a popup "Only Owners, Admins and people who manage the space can change sprint details." and the goal goes back to what it was. As a Member with Manage on that space the same change is kept; for a sprint covering all spaces it needs Manage on every one. Deleting a sprint stays for Owners and Admins.
- [ ] Change the same goal in two windows from the same old text. Expect: the second save says someone changed the sprint, and shows the newer goal.
- [ ] As the Owner plan a month ahead, create a weekly sprint with a goal and spaces, then delete a planned sprint. Expect: each shows in the sidebar at once and in a second window; the deleted one is gone from both and its tickets sit in the current sprint. As a Member the same actions are refused with a popup and nothing is left behind.
- [ ] Create a sprint with a goal in a new hosted account, reload. Expect: the sprint, its goal and its spaces are still there; sign out, sign in on another browser, and they are there too.
- [ ] As the Owner give a space's sprint a goal, name that space in an all-spaces sprint (with another space), write a stand-up note and schedule a call for that space, hide and archive it for yourself, then delete the space (Settings, Spaces). Expect: the space and its tickets are gone, and so are its sprint goal, its stand-up note and call, and its place in your hidden and archived lists; the all-spaces sprint now names only the other space; the sprints, notes and calls of the other spaces, and the all-spaces sprints, keep theirs; nobody keeps access to it.
- [ ] Hosted, in a time zone ahead of UTC (for example India): create a ticket at 00:30 on the 1st that has no sprint set (an old import). Expect: it sits in the previous month's sprint, the same on every device, as the server counts the month in UTC.
- [ ] Move tickets to a later sprint with "Move to sprint". Expect: the ticket's earlier sprint is listed as carried over, even after a reload.
- [ ] Sign in as a Guest given View on one space, with a goal set on a sprint for all spaces and on that space's sprint. Expect: the Guest sees the space sprint's goal, never the all-spaces goal or retro.
- [ ] Import a local workspace that has sprints (Settings, Import). Expect: its goals, planned months and custom sprints appear as sprints of the organisation; importing the same file again adds none.
- [ ] Local edition: set a goal, close a sprint and delete a planned sprint. Expect: all as before; the values are saved in `data/` files and nothing is sent to a server.

### A87. Where you're signed in, change password, and re-checking (hosted, 12 Dec 2026)
- [ ] Sign in on two browsers, then open Settings, Security in the first. Expect: "Where you're signed in" lists both, newest used first, each with its device, a network hint and "Active ... ago"; this one has a "This device" badge and no Sign out button; a session made with Remember me shows "Stays signed in".
- [ ] While the list loads (throttle the network), look at that section. Expect: grey rows with no spinner only, then the list; with the server stopped, a message and a "Try again" button.
- [ ] Press "Sign out" on the other browser's row. Expect: a popup says you signed out of it; the row goes from the list; the other browser lands on the log-in page at its next click.
- [ ] Sign in on a second browser again and press "Sign out of all other devices", then Cancel. Expect: nothing is ended. Press it again and confirm. Expect: a popup says how many devices were signed out; only this device is left in the list.
- [ ] In Change password, press the button with both fields empty, then with a new password shorter than 10 characters. Expect: the messages "Enter your current password." and "Use at least 10 characters." appear and nothing is sent.
- [ ] Type a wrong current password with a valid new one. Expect: the message under the field says it is not correct; what you typed stays.
- [ ] Type the right current password and a valid new one. Expect: a popup "Password changed. Your other devices were signed out."; the fields are empty; other browsers are signed out; you stay signed in.
- [ ] Sign in, wait more than 20 minutes, then delete a space (or change someone's role, remove a member, or turn off two-step sign-in). Expect: a "Check that it is you" dialog asks for your password (a code when two-step is on); the right answer completes the action once.
- [ ] In that dialog type a wrong answer three times, then try once more with Cancel. Expect: each wrong answer shows the server's reason and asks again; after the third, or on Cancel, the action does not happen and the original message shows.
- [ ] Signed in with Google only, repeat the sensitive action after 20 minutes. Expect: a "Sign in again" notice at once (no password box), then the log-in page; sign in with Google and the action works.
- [ ] Signed in with Google only, open Settings, Security. Expect: no Change password form; Where you're signed in is still there.
- [ ] Leave a signed-in tab idle past the server's idle limit (or end its session from another browser), then click anything that loads data. Expect: the log-in page opens with "You were signed out after being away for a while. Sign in again."

### A88. Viva changes on the server (hosted, 12 Dec 2026)
- [ ] Sign in as an Owner, open Viva, then Settings. Expect: a card "Viva for this workspace" with a grey skeleton while it loads, then the switches, the provider choice, a model name field and the monthly token budget.
- [ ] Tick "Turn Viva on for everyone in this workspace". Expect: "Let Viva propose changes" becomes available; untick Viva. Expect: that switch is disabled again, with the note "Turn Viva on first; proposing changes needs it."
- [ ] Pick a provider and type a model name, press "Save for this workspace", then reload and open the card again. Expect: "Saved for this workspace." appears and the provider, model and switches are as you left them.
- [ ] Pick "Server default". Expect: the model field empties and is disabled.
- [ ] Type a model name with a space or a symbol and save. Expect: the server's message appears under the model field and nothing is saved.
- [ ] Type "abc" in the budget and save. Expect: a message under the field asks for a whole number of tokens and nothing is sent. Clear the field. Expect: the hint "Empty uses the platform default of ... tokens."
- [ ] Sign in as an Admin and type a budget above the platform default. Expect: a message says only an Owner can set it higher and Save stays disabled; a lower budget saves.
- [ ] Sign in as a Member, then as a Viewer, and open Viva's settings. Expect: no "Viva for this workspace" card. In the local edition the card is not there either.
- [ ] As an Owner, stop the API and open the card. Expect: an error with a Retry button; start the API and press Retry. Expect: the card loads.
- [ ] Run the server with no AI provider (empty `AI_PROVIDERS`) and open the card. Expect: the note "Viva is not set up on this server..." and the controls disabled.
- [ ] Use the whole card with the keyboard only. Expect: every field and button can be reached with Tab, switches and radios work with Space, and messages are read out.
- [ ] With Viva and writes on, ask Viva "move PROJ-1 to Done" (use a ticket one step from Done). Expect: the reply shows a "Viva proposes" card listing "Move PROJ-1 to Done", the time left to confirm, and Confirm and Cancel buttons.
- [ ] Press Cancel. Expect: the card says "Cancelled, nothing changed." and the ticket is unchanged.
- [ ] Ask again and press Confirm. Expect: "Applying" briefly, then the card says "Done" with "Updated PROJ-1", an Undo button and "Undo stays open for 24 hours"; the board shows the new status without a reload.
- [ ] Press Undo. Expect: the card says "Put back" with "Put back PROJ-1" and the ticket has its old status again.
- [ ] Ask Viva "create a task 'Review goals'", press Confirm, then Undo. Expect: the ticket appears after Confirm and is removed after Undo.
- [ ] Ask for a change and wait more than 10 minutes before pressing Confirm. Expect: the card says "This preview ran out of time. Ask Viva again." and Confirm is disabled.
- [ ] Ask for a change, edit that ticket in another tab, then press Confirm. Expect: "A ticket changed since Viva proposed this, so nothing was changed. Ask again." and the ticket keeps your edit.
- [ ] Open the same chat in two tabs with the same proposal and press Confirm in both. Expect: the second says the proposal was already applied or dropped, and nothing is applied twice.
- [ ] Confirm a change, edit the ticket, then press Undo. Expect: a message says a ticket changed after Viva edited it and nothing was changed; your edit is kept and Undo is closed.
- [ ] Ask Viva for a change while Viva is off in Settings. Expect: "Viva is turned off for this workspace. An Owner or Admin can turn it on in Settings."
- [ ] Ask for a change with Viva on and writes off. Expect: "Viva can answer but cannot make changes in this workspace." and nothing is proposed.
- [ ] As a Member who can edit only some spaces, ask Viva for changes in several spaces. Expect: only the editable ones are listed, with a line such as "1 change was left out because Viva has no access to it."
- [ ] Give a ticket the title `<img src=x onerror=alert(1)>`, then ask Viva to move it. Expect: the card shows the title as plain text and no alert opens.
- [ ] Press Confirm and cut the network before the answer comes back. Expect: the card returns to waiting with a note that the server could not be reached, and Confirm works once the network is back (the proposal is applied only once).
- [ ] Use only the keyboard in the chat: reach Confirm, Cancel and Undo with Tab and press them with Enter. Expect: each works, and the card's status line (Applying, Done, Undone) is read out by a screen reader.
- [ ] In the local edition type "move AP-1 to done". Expect: it still previews with the old Confirm and Cancel buttons, and Undo still works until the page is reloaded.
- [ ] In the hosted edition say "hello" to Viva. Expect: an ordinary text reply from Viva with no "Viva proposes" card.
- [ ] In the hosted edition ask "show the risk radar", "write my standup" and "what is in progress?". Expect: the usual answers built from your tickets, as before, and anything that would change a ticket still waits for Confirm.
- [ ] In the hosted edition open Viva's settings. Expect: no "Confirm before changing anything" switch (the server always asks). In the local edition the switch is still there.
- [ ] Confirm a change, then as an Owner or Admin clear "Let Viva propose changes" and press Undo on the card. Expect: the change is put back. Then clear "Turn Viva on" and try Undo on another confirmed change. Expect: "Viva is turned off for this workspace." and nothing is put back.
- [ ] As a Manager, confirm a change that moves a To Do ticket to Done, then have an Owner lower you to Edit on that space and press Undo. Expect: a message says your access lets you move a ticket one step at a time, nothing is put back and Undo is closed.
- [ ] In Viva's settings pick OpenAI, type a model name and save, then pick another provider. Expect: the model name empties at once; save and reload, and the model name is still empty.
- [ ] Press Confirm twice quickly on one card. Expect: the card shows Done with Undo once, and never an error from the second press.
- [ ] Ask Viva to move a ticket to a status that does not exist, such as "move PROJ-1 to sideways". Expect: no card offers the move, and the reply says a change was left out.
