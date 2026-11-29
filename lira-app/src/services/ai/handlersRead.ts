import { descriptionToText } from '../../utils/richText';
import { v4 as uuidv4 } from 'uuid';
import type { ChatMessage } from './types';
import type { AgentContext } from './context';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';

// Handlers that only read: status matrix, priority breakdown, space and epic lists, status queries and keyword search.

/**
 * E. CROSS-SPACE STATUS BREAKDOWN MATRIX
 */
export async function handleStatusMatrix(c: AgentContext): Promise<ChatMessage | undefined> {
  const { now, allIssues, allSpaces, refinedGoal, refinedMetadata } = c;

  if (refinedGoal.intent === 'matrix') {
    let text = `### **Workspace Status Breakdown Across All Spaces** (${allSpaces.length} Spaces, ${allIssues.length} Tickets)\n\n`;
    text += `| Space | Key | Backlog | To Do | In Progress | Done | Total |\n|---|:---:|:---:|:---:|:---:|:---:|:---:|\n`;

    let totalBacklog = 0;
    let totalTodo = 0;
    let totalInprogress = 0;
    let totalDone = 0;

    allSpaces.forEach(s => {
      const issues = allIssues.filter(i => i.spaceId === s.id);
      const b = issues.filter(i => i.status === 'backlog').length;
      const td = issues.filter(i => i.status === 'todo').length;
      const ip = issues.filter(i => i.status === 'inprogress').length;
      const d = issues.filter(i => i.status === 'done').length;

      totalBacklog += b;
      totalTodo += td;
      totalInprogress += ip;
      totalDone += d;

      text += `| **${s.name}** | \`${s.key}\` | ${b} | ${td} | ${ip} | ${d} | **${issues.length}** |\n`;
    });

    text += `| **Workspace Total** | n/a | **${totalBacklog}** | **${totalTodo}** | **${totalInprogress}** | **${totalDone}** | **${allIssues.length}** |\n`;

    return {
      id: uuidv4(),
      sender: 'assistant',
      text,
      timestamp: now,
      refinedPrompt: refinedMetadata,
      actionTaken: {
        type: 'summary',
        details: 'Cross-space status breakdown matrix',
      },
      suggestedActions: [
        'What is in progress across all spaces?',
        'Show all Epics across spaces',
        'Show tickets in Atmos',
      ],
    };
  }

  return undefined;
}

/**
 * F. PRIORITY DISTRIBUTION BREAKDOWN
 */
export async function handlePriorityBreakdown(c: AgentContext): Promise<ChatMessage | undefined> {
  const { now, allIssues, allSpaces, refinedGoal, refinedMetadata } = c;

  if (refinedGoal.intent === 'priority_breakdown') {
    let text = `### **Priority Distribution Across All Spaces** (${allIssues.length} Tickets)\n\n`;
    text += `| Space | Key | Highest | High | Medium | Low | Total |\n|---|:---:|:---:|:---:|:---:|:---:|:---:|\n`;

    allSpaces.forEach(s => {
      const issues = allIssues.filter(i => i.spaceId === s.id);
      const highest = issues.filter(i => i.priority === 'highest').length;
      const high = issues.filter(i => i.priority === 'high').length;
      const medium = issues.filter(i => i.priority === 'medium').length;
      const low = issues.filter(i => i.priority === 'low' || i.priority === 'lowest').length;
      text += `| **${s.name}** | \`${s.key}\` | ${highest} | ${high} | ${medium} | ${low} | **${issues.length}** |\n`;
    });

    return {
      id: uuidv4(),
      sender: 'assistant',
      text,
      timestamp: now,
      refinedPrompt: refinedMetadata,
      suggestedActions: ['Show status breakdown of all spaces', 'What is in progress across all spaces?'],
    };
  }

  return undefined;
}

type SpaceReplyArgs = { space: Space; spaceIssues: Issue[]; now: Date; refinedMetadata: ChatMessage['refinedPrompt'] };

function spaceStatusReply({ space, spaceIssues, now, refinedMetadata }: SpaceReplyArgs, status: string): ChatMessage {
  const filtered = spaceIssues.filter(i => i.status === status);
  if (filtered.length === 0) {
    return {
      id: uuidv4(),
      sender: 'assistant',
      text: `In **${space.name}**, there are currently **0 tickets** in **${status.toUpperCase()}**.\n\nTotal tickets in this space: **${spaceIssues.length}**.`,
      timestamp: now,
      refinedPrompt: refinedMetadata,
      suggestedActions: [
        `Show all tickets in ${space.name}`,
        `What is in progress in ${space.name}?`,
        `Workspace overview`,
      ],
    };
  }

  const list = filtered.map(i => `- **${i.key}** [${i.type}]: **${i.title}** (Priority: \`${i.priority}\` | Assignee: ${i.assignee || 'Unassigned'})`).join('\n');
  return {
    id: uuidv4(),
    sender: 'assistant',
    text: `### **${space.name}**: ${status.toUpperCase()} (${filtered.length} items):\n\n${list}`,
    timestamp: now,
    refinedPrompt: refinedMetadata,
    suggestedActions: [
      `Show all tickets in ${space.name}`,
      `Tell me about ${filtered[0].key}`,
      'What is in progress across all spaces?',
    ],
  };
}

/** The rows of the space overview table, in order. */
const OVERVIEW_ROWS: { label: string; pick: (i: Issue) => boolean }[] = [
  { label: 'Backlog', pick: i => i.status === 'backlog' },
  { label: 'To Do', pick: i => i.status === 'todo' },
  { label: 'In Progress', pick: i => i.status === 'inprogress' },
  { label: 'Blocked (flagged)', pick: i => !!i.blocked },
  { label: 'Done', pick: i => i.status === 'done' },
];

function spaceOverviewReply({ space, spaceIssues, now, refinedMetadata }: SpaceReplyArgs): ChatMessage {
  let text = `### **${space.name}** (\`${space.key}\`): ${spaceIssues.length} Total Tickets:\n\n`;
  text += `| Column | Count | Tickets |\n|---|:---:|---|\n`;
  for (const { label, pick } of OVERVIEW_ROWS) {
    const picked = spaceIssues.filter(pick);
    text += `| **${label}** | ${picked.length} | ${picked.map(i => `\`${i.key}\``).join(', ') || 'None'} |\n`;
  }
  text += '\n';

  if (spaceIssues.length > 0) {
    text += `**Sample tickets in this space:**\n`;
    spaceIssues.slice(0, 5).forEach(i => {
      text += `- **${i.key}** [${i.status.toUpperCase()}]: ${i.title}\n`;
    });
  }

  return {
    id: uuidv4(),
    sender: 'assistant',
    text,
    timestamp: now,
    refinedPrompt: refinedMetadata,
    actionTaken: {
      type: 'summary',
      details: `${space.name} summary`,
    },
    suggestedActions: [
      `What is in progress in ${space.name}?`,
      `Create task in ${space.name}`,
      'Show all spaces overview',
    ],
  };
}

/**
 * G. SPECIFIC SPACE QUERY
 */
export async function handleSpaceQuery(c: AgentContext): Promise<ChatMessage | undefined> {
  const { now, allIssues, refinedGoal, refinedMetadata } = c;
  if (refinedGoal.intent !== 'space_query' || !refinedGoal.targetSpace) return undefined;

  const space = refinedGoal.targetSpace;
  const args: SpaceReplyArgs = { space, spaceIssues: allIssues.filter(i => i.spaceId === space.id), now, refinedMetadata };
  return refinedGoal.targetStatus ? spaceStatusReply(args, refinedGoal.targetStatus) : spaceOverviewReply(args);
}

/**
 * H. EPICS LIST ACROSS ALL SPACES
 */
export async function handleEpicsList(c: AgentContext): Promise<ChatMessage | undefined> {
  const { now, allIssues, spacesMap, refinedGoal, refinedMetadata } = c;

  if (refinedGoal.intent === 'epics_list') {
    const allEpics = allIssues.filter(i => i.type === 'epic');
    if (allEpics.length > 0) {
      let text = `### **All Epics Across Workspace (${allEpics.length} Epics):**\n\n`;
      allEpics.forEach(e => {
        const space = spacesMap.get(e.spaceId);
        const children = allIssues.filter(i => i.parentId === e.id || i.epicId === e.id);
        const doneChildren = children.filter(c => c.status === 'done').length;
        text += `- **${e.key}**: **${e.title}**\n`;
        text += `  - Space: **${space?.name}** | Status: **${e.status.toUpperCase()}** | Priority: \`${e.priority}\`\n`;
        text += `  - Progress: ${doneChildren}/${children.length} tasks completed\n`;
      });

      return {
        id: uuidv4(),
        sender: 'assistant',
        text,
        timestamp: now,
        refinedPrompt: refinedMetadata,
        suggestedActions: allEpics.map(e => `Tell me about ${e.key}`),
      };
    }
  }

  return undefined;
}

type ListedStatus = {
  heading: (count: number) => string;
  detail: (i: Issue) => string;
  moreLabel: string;
  suggestedActions: string[];
};

const priorityOf = (i: Issue) => `Priority: \`${i.priority}\``;

/** How each of the capped (first ten) status lists reads. */
const LISTED_STATUSES: Record<string, ListedStatus> = {
  done: {
    heading: n => `Completed Deliverables (${n} items in Done):`,
    detail: () => '',
    moreLabel: 'completed items across spaces.',
    suggestedActions: ['What is in progress?', 'Show status breakdown of all spaces'],
  },
  todo: {
    heading: n => `Items in To Do Across All Spaces (${n} items):`,
    detail: i => ` (${priorityOf(i)} | Assignee: ${i.assignee || 'Unassigned'})`,
    moreLabel: 'items in To Do.',
    suggestedActions: ['What is in progress?', 'Show status breakdown of all spaces'],
  },
  backlog: {
    heading: n => `Items in Backlog Across All Spaces (${n} items):`,
    detail: i => ` (${priorityOf(i)})`,
    moreLabel: 'items in Backlog.',
    suggestedActions: ['What is in To Do?', 'What is in progress?'],
  },
};

function listedStatusReply(c: AgentContext, status: string, spec: ListedStatus): ChatMessage {
  const matching = c.allIssues.filter(i => i.status === status);
  const items = matching.slice(0, 10).map(i => {
    const space = c.spacesMap.get(i.spaceId);
    return `- **${i.key}** [${space?.name || 'Workspace'}]: **${i.title}**${spec.detail(i)}`;
  }).join('\n');
  const more = matching.length > 10 ? `\n- *...and ${matching.length - 10} more ${spec.moreLabel}*` : '';
  return {
    id: uuidv4(),
    sender: 'assistant',
    text: `### **${spec.heading(matching.length)}**\n\n${items}${more}`,
    timestamp: c.now,
    refinedPrompt: c.refinedMetadata,
    suggestedActions: spec.suggestedActions,
  };
}

function inProgressReply(c: AgentContext): ChatMessage {
  const { now, allIssues, spacesMap, refinedMetadata } = c;
  const inProgress = allIssues.filter(i => i.status === 'inprogress');
  if (inProgress.length === 0) {
    return {
      id: uuidv4(),
      sender: 'assistant',
      text: `Currently, there are **0 tasks in progress** across the entire workspace.\n\nReady to pull work from **To Do**!`,
      timestamp: now,
      refinedPrompt: refinedMetadata,
      suggestedActions: ['Show tasks in To Do', 'Workspace overview'],
    };
  }

  const items = inProgress.map(i => {
    const space = spacesMap.get(i.spaceId);
    return `- **${i.key}** [${space?.name || 'Workspace'}]: **${i.title}** (${priorityOf(i)} | Assignee: ${i.assignee || 'Unassigned'})`;
  }).join('\n');

  return {
    id: uuidv4(),
    sender: 'assistant',
    text: `### **Currently In Progress Across All Spaces (${inProgress.length} items):**\n\n${items}`,
    timestamp: now,
    refinedPrompt: refinedMetadata,
    suggestedActions: inProgress.slice(0, 3).map(i => `Tell me about ${i.key}`),
  };
}

/**
 * I. STATUS QUERY ACROSS ALL SPACES (In Progress, Done, To Do, Backlog)
 */
export async function handleStatusQuery(c: AgentContext): Promise<ChatMessage | undefined> {
  if (c.refinedGoal.intent !== 'status_query') return undefined;
  const targetStatus = c.refinedGoal.targetStatus || 'inprogress';
  if (targetStatus === 'inprogress') return inProgressReply(c);
  const spec = LISTED_STATUSES[targetStatus];
  return spec ? listedStatusReply(c, targetStatus, spec) : undefined;
}

/**
 * J. KEYWORD SEARCH ACROSS ALL SPACES
 */
export async function handleKeywordSearch(c: AgentContext): Promise<ChatMessage | undefined> {
  const { now, allIssues, spacesMap, refinedGoal, refinedMetadata } = c;

  if (refinedGoal.intent === 'search' && refinedGoal.searchKeyword) {
    const searchTerm = refinedGoal.searchKeyword.toLowerCase();
    const matches = allIssues.filter(i =>
      i.title.toLowerCase().includes(searchTerm) ||
      descriptionToText(i.description).toLowerCase().includes(searchTerm) ||
      (i.labels?.some(l => l.toLowerCase().includes(searchTerm)))
    );

    if (matches.length > 0) {
      let text = `### **Search Results for "${refinedGoal.searchKeyword}" (${matches.length} matches across spaces):**\n\n`;
      matches.forEach(i => {
        const space = spacesMap.get(i.spaceId);
        text += `- **${i.key}** [${space?.name}]: **${i.title}** (${i.status.toUpperCase()} | \`${i.priority}\`)\n`;
      });

      return {
        id: uuidv4(),
        sender: 'assistant',
        text,
        timestamp: now,
        refinedPrompt: refinedMetadata,
        suggestedActions: matches.slice(0, 3).map(i => `Tell me about ${i.key}`),
      };
    }
  }

  return undefined;
}
