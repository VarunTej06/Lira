import { db } from '../../db/db';
import type { Space } from '../../types/space';
import { refineUserPrompt } from '../../services/ai/intent';

/** The writes the server can propose (api/src/ai/actions.ts): a ticket created, moved to a status, given subtasks. Sprint plans stay in the browser. */
const SERVER_WRITES = ['create_issue', 'status_transition', 'subtask_breakdown'];

/**
 * In the hosted edition: does this message ask for a change the server handles? Reads (summaries, the risk radar, the stand-up)
 * keep their existing path, which answers from exact numbers.
 */
export async function isServerWrite(text: string, activeSpace: Space | undefined, spaces: Space[]): Promise<boolean> {
  const issues = await db.issues.toArray();
  return SERVER_WRITES.includes(refineUserPrompt(text, spaces, issues, activeSpace).intent);
}
