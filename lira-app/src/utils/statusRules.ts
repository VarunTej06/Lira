import type { Space } from '../types/space';
import { isHosted } from './edition';
import { newTicketStatus } from './newIssue';
import { STATUS_LIST } from './status';

/** Said when a move is refused. */
export const STEP_MESSAGE = 'Move one step at a time';
const position = (status: string): number => STATUS_LIST.findIndex(s => s.id === status);

/**
 * Whether a ticket of the space may move from one status to another. Hosted edition only, the rule the server enforces
 * (api/src/tickets/statusRules.ts): Manage moves anywhere; Edit moves one step either way, so anyone can reopen a Done ticket.
 * The server decides in the end; this only keeps the screen from offering what it would refuse.
 */
export function canMoveStatus(space: Pick<Space, 'myLevel'> | undefined, from: string, to: string): boolean {
  if (!isHosted() || from === to) return true;
  const target = position(to);
  if (target < 0) return false;
  const start = position(from);
  return space?.myLevel === 'manage' || start < 0 || Math.abs(start - target) === 1;
}

/** Where a new ticket of the space may start: every status for Manage and in the local edition; otherwise Backlog or To Do, as the server requires. */
export const startStatus = (space: Pick<Space, 'myLevel'> | undefined, wanted: string): string =>
  !isHosted() || space?.myLevel === 'manage' ? wanted : newTicketStatus(wanted);
