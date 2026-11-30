/** `assignees` is optional so a filter built before the Assignee filter existed still works (nothing chosen). */
export interface SprintFilterValue { statuses: string[]; spaceIds: number[]; assignees?: string[] }

export const EMPTY_FILTER: SprintFilterValue = { statuses: [], spaceIds: [] };

/** How many choices are made across Status, Space and Assignee. */
export const filterCount = (f: SprintFilterValue): number => f.statuses.length + f.spaceIds.length + (f.assignees?.length ?? 0);
