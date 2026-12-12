/** What the team learned when the sprint closed. */
export interface Retro {
  wentWell: string[];
  didnt: string[];
  actions: { text: string; done: boolean }[];
  savedAt?: string; // ISO
}

export interface SprintMeta {
  goal?: string;
  completedAt?: string; // ISO, set when the sprint was formally closed
  /** Story points the team can take on in this sprint. Planning warns when the sprint goes over it. */
  capacity?: number;
  retro?: Retro;
  /** Spaces working in this sprint. Missing = every space. Stored under the "all" scope. */
  spaceIds?: number[];
}

/** The lengths a custom sprint can have; a calendar month is not custom. */
export type CustomKind = 'weekly' | 'biweekly' | 'days';
export interface SprintDef { start: string; end: string; kind: CustomKind; name?: string }
