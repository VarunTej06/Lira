import { z } from 'zod';
import { AI_PROVIDER_IDS, MODEL_NAME } from '../config';
import type { Role } from '../access/org-access';

/** Fits the integer column, and is far above any sensible monthly use. */
export const MAX_BUDGET = 1_000_000_000;

/** What an Owner or Admin may change. Any one field alone is enough; null clears a choice. Unknown fields are refused. */
export const settingsSchema = z.strictObject({
  enabled: z.boolean().optional(),
  writesEnabled: z.boolean().optional(),
  provider: z.enum(AI_PROVIDER_IDS).nullable().optional(),
  model: z.string().regex(MODEL_NAME, 'Use letters, digits, dots, dashes and underscores (at most 64).').nullable().optional(),
  monthlyTokenBudget: z.number().int().min(0).max(MAX_BUDGET).nullable().optional(),
}).refine(v => Object.values(v).some(x => x !== undefined), { message: 'Send at least one setting.' });

export type SettingsInput = z.infer<typeof settingsSchema>;

export interface StoredSettings { enabled: boolean; writesEnabled: boolean; provider: string | null; model: string | null; monthlyTokenBudget: number | null }

export const FIELDS = ['enabled', 'writesEnabled', 'provider', 'model', 'monthlyTokenBudget'] as const;

/** The names (never the values) of the fields a change would alter, in a fixed order, for the audit record. */
export const changedFields = (current: StoredSettings, input: Partial<StoredSettings>): string[] => FIELDS.filter(f => input[f] !== undefined && input[f] !== current[f]);

/** What is stored once a change is made. A new provider without a model drops the old model, which belongs to the old provider. */
export function mergeSettings(current: StoredSettings, input: SettingsInput): StoredSettings {
  const merged: StoredSettings = { ...current, ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) };
  return input.provider !== undefined && input.provider !== current.provider && input.model === undefined ? { ...merged, model: null } : merged;
}

/** An Admin may lower the budget, reset it to the default, or keep what an Owner set; only an Owner may put it above the platform default. */
export function checkBudgetRaise(role: Role, wanted: number | null, current: number | null, platformDefault: number): boolean {
  if (role === 'owner' || wanted === null || wanted <= platformDefault) return true;
  return wanted === current;
}
