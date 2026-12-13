# Viva AI Copilot & Autonomous Agent Module (`src/components/ai`)

> React components and client services powering the omnipresent, non-blocking AI Copilot and Autonomous Agent in Lira.

---

## Module File Structure

```
src/components/ai/
├── LiraAIAvatar.tsx           # Viva AI SVG brand avatar
├── VivaAIChatbot.tsx          # Launcher, chat card (grows out of the launcher), settings, confirm / undo buttons
├── VivaParts.tsx              # The launcher, header, thinking dots, message list and composer
├── ChatBubble.tsx             # One message (local Confirm / Undo buttons, or the hosted proposal card)
├── ChatMarkdown.tsx           # Bold, code and tables inside a reply, as React nodes (no HTML)
├── VivaSettings.tsx           # The settings tab; VivaSettingsCards.tsx holds its spaces, key and model cards
├── useVivaPanel.ts            # Focus on open, follow the conversation, Escape leaves the maximised view before closing
├── useVivaChat.ts             # The conversation; in the hosted edition sends changes to the server
├── vivaRoute.ts               # Hosted: does Viva's server answer this message (a change to propose, or plain chat), or the browser's exact-number engine?
├── useVivaProposal.ts         # Hosted: the proposals the server stored, by message: confirm, cancel, undo and their phases
├── VivaProposalCard.tsx       # Hosted: the "Viva proposes" card (lines, time left, Confirm, Cancel, Undo, live status)
├── useCountdown.ts            # Time left to confirm or to undo
├── OrgVivaSettings.tsx        # Hosted, Owner and Admin: "Viva for this workspace" card in the settings tab
├── useOrgVivaSettings.ts      # Its draft, checks and one save of the changed fields
└── README.md                  # this file
```

The hosted edition talks to the server through `src/services/vivaServer.ts` (message, confirm, undo, with a sentence for every refusal) and `src/services/aiSettingsApi.ts` (settings).

The logic lives in `src/services/ai/` (`src/services/aiAgentService.ts` re-exports it):

```
src/services/ai/
├── agent.ts            # processUserMessage: refine the prompt, then the model or the built-in handlers
├── intent.ts           # What is being asked: space, ticket, status, sprint, standup, risk
├── handlersRead.ts     # Searches, status tables, epics, overview
├── handlersWrite.ts    # Move a ticket, add subtasks, create a ticket
├── handlersDashboard.ts# Dashboard answers
├── spaceMatch.ts       # Which space a message names
├── handlersSprint.ts   # Plan a sprint, summarise one, standup digest, risk radar
├── sprintInsights.ts   # The pure logic behind those four (capacity, risk, idle tickets, digest)
├── preview.ts          # "Please confirm" text for every change
├── confirm.ts, undo.ts # Run a previewed change, remember how to take it back
├── suggest.ts          # Duplicates, labels, priority, epic while creating a ticket
├── provider.ts         # Gemini or an OpenAI-compatible server
├── gemini.ts           # Gemini client and the prompt (ticket text flattened and marked as data)
├── settings.ts         # System instruction, provider, keys, confirm switch
├── subtasks.ts, context.ts, types.ts
```

---

## Component Overview

### `LiraAIAvatar.tsx`
Renders Viva's picture: the product mark on a flat tile in the navigation colour of the theme. Props: `size` (default 48), `className`.

### `VivaAIChatbot.tsx`
The floating launcher and the chat card.

* **Props**: `isOpen`, `onClose`, `onToggle`, `activeSpace`, `spaces`, `onSelectIssue`, `initialPrompt`, `onClearInitialPrompt`.
* **Open and close** use Framer Motion (`AnimatePresence`): the card grows out of the round launcher and shrinks back into it. Messages slide in from their own side and the suggestion chips pop in one after another.
* **Confirm and Undo (local edition)**: when a prompt would change tickets, Viva replies with a preview and **Confirm / Cancel** buttons (`msg.pending`). After a confirmed change the reply carries an **Undo** button (`msg.undo`). Undo works until the page is reloaded.
* **Hosted edition: the server applies changes (ADR-0014).** Every message is sent to `POST /ai/message` except those the browser answers from exact numbers (`vivaRoute.ts`, one table of intents); plain chat comes back as an ordinary reply, a change as a card. Viva's reply may carry a **"Viva proposes"** card (`VivaProposalCard`): the lines the server wrote from the stored preview, the time left (10 minutes), **Confirm** and **Cancel**. Confirm applies exactly that preview; the card then lists what was done with **Undo**, which the server keeps for 24 hours, and the board is refreshed from the server. Expired, already used and conflict (a ticket changed since) are said in a sentence, with Confirm disabled; a network failure puts the card back to waiting so Confirm can be tried again. Viva off, writes off, the hourly limit and the monthly budget are said the same way. Undo works even when writes are switched off (Viva must be on). The exact-number answers (counts, lists, summaries, risk radar, stand-up, sprint plans, dashboards) keep the existing path, which always waits for Confirm in the hosted edition. Cancel only closes the card; the stored preview expires on its own. A refusal the app has no code for (400, 403, 422 or an unreadable answer) ends the card with the server's sentence, because the preview is already spent; only a 5xx is offered again. A second Confirm while one is on its way is not sent, and a late failure never replaces Applied. "One step at a time" (`status_step`) ends a confirm or closes an undo with a sentence. Picking another provider in the settings card empties the model name.
* **Settings tab**: system instruction, "confirm before changing anything" (local edition only; the hosted server always asks), model choice (built-in, Gemini, OpenAI-compatible with base URL, model and key). In the hosted edition an Owner or Admin also gets the card **"Viva for this workspace"**: turn Viva on, let it propose changes, choose the provider and model from those the server offers (the keys stay on the server), and set the monthly token budget (only an Owner may go above the default). Members and Viewers, and the local edition, do not see it.

---

## What it can do

| You say | What happens |
|---|---|
| "Move AP-10 to in progress", "Create a bug login crashes in Certifications", "Break down AP-10 into subtasks" | Preview, Confirm, change, Undo |
| "Plan next sprint from my backlog" | Picks backlog tickets by priority within the sprint's capacity, only from spaces that work in that sprint. Preview, Confirm, Undo |
| "Summarise this sprint" / "next sprint" | Counts, time passed, status (on pace, watch, at risk), high-priority work still open |
| "Write my standup" | Done and started since the last working day, what is in progress, blockers |
| "Show the risk radar", "which tickets are idle" | Sprints behind their time, over-committed sprints, tickets idle 5 days or more, overdue tickets |
| "Show all spaces with number of tickets in each status", "What is in progress?", "Search for docker" | Tables and lists across every space (read-only) |

Anything else goes to the configured model when there is one; otherwise to the built-in answers.

---

## Animations

The chat card opening and closing, the messages and the suggestion chips use Framer Motion (see `src/components/common/motion.tsx`). The typing dots are CSS (`typing-bounce` in [`src/index.css`](../../index.css)).

---

## Settings keys

All are mirrored to `data/settings.json`, except the API keys, which go to `data/private/secrets.json` (git-ignored). They are never sent to tablets or phones.

| Key | Description |
|---|---|
| `lira_ai_system_instruction` | System instruction for the agent. Defaults to `DEFAULT_SYSTEM_INSTRUCTION`. |
| `lira_ai_provider` | `local`, `gemini` or `openai`. If unset: Gemini when a key exists, otherwise local. |
| `lira_gemini_api_key` | Google Gemini key (secret). |
| `lira_ai_base_url`, `lira_ai_model`, `lira_ai_api_key` | OpenAI-compatible server (for example `http://localhost:11434/v1`, `llama3.1`). The key is a secret. |
| `lira_ai_confirm_writes` | `0` turns the confirmation off. On by default. |

---

## Tests

Behaviour tests run in Vitest with an in-memory IndexedDB: `src/services/aiAgent.test.ts`, `aiIntent.test.ts`, `aiPhase6.test.ts` (preview, confirm, undo, sprint prompts, standup, risk, suggestions, provider) and `aiSecurity.test.ts` (prompt injection, key in a header).

```bash
npm test
```
