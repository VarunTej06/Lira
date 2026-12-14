import { db } from '../../db/db';
import type { Space } from '../../types/space';
import { refineUserPrompt, SEARCH_REQUEST } from '../../services/ai/intent';

type Intent = ReturnType<typeof refineUserPrompt>['intent'];

/**
 * The answers the browser builds from every ticket, description and sprint it holds (exact counts and lists, which the server's model,
 * given at most 75 tickets with no text, could only estimate), and the sprint plan, which is applied in the browser. Everything else goes
 * to Viva's server: the three writes it can propose (create, status move, subtasks) and plain chat ('overview' is what an unrecognised
 * message becomes). Listed as a table so a new intent has to choose a side: the Record type fails to compile until it does.
 */
const ANSWERED_IN_BROWSER: Record<Intent, boolean> = {
  matrix: true, priority_breakdown: true, status_query: true, space_query: true, epics_list: true, search: true, ticket_detail: true,
  sprint_plan: true, sprint_summary: true, standup_digest: true, risk_radar: true, dashboard_build: true,
  create_issue: false, status_transition: false, subtask_breakdown: false, overview: false,
};

/** In the hosted edition: does Viva's server answer this message (a change to propose, or plain chat) rather than the browser's exact-number engine? */
export async function goesToServer(text: string, activeSpace: Space | undefined, spaces: Space[]): Promise<boolean> {
  const issues = await db.issues.toArray();
  const { intent } = refineUserPrompt(text, spaces, issues, activeSpace);
  // The engine turns any text over three letters into a keyword search; only a real request to search stays in the browser.
  if (intent === 'search' && !SEARCH_REQUEST.test(text)) return true;
  return !ANSWERED_IN_BROWSER[intent];
}
