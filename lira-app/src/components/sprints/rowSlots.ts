/**
 * The one table of widths for the details on the right of a ticket row. Every row of every list uses it,
 * so a column holds the same detail on every row and a missing value leaves its slot empty instead of
 * pulling the rest to the left. The space and sprint slots hide below `lg` and points below `md`, on every row alike,
 * so the columns that stay still line up.
 */
export const ROW_SLOT = {
  space: 'w-14 hidden lg:flex',
  sprint: 'w-16 hidden lg:flex',
  priority: 'w-5 flex',
  status: 'w-20 flex',
  points: 'w-6 hidden md:flex',
  avatar: 'w-5 flex',
  due: 'w-36 flex',
  note: 'w-40 flex',
  when: 'w-28 flex',
} as const;

/** The key column's width, sized for a long key such as ATMOS-12. */
export const ROW_KEY = 'w-16';

export type RowSlotName = keyof typeof ROW_SLOT;
