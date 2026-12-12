import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config';
import { changedFields, checkBudgetRaise, MAX_BUDGET, settingsSchema, type StoredSettings } from './settings';

const base = { DATABASE_URL: 'postgres://x', ALLOWED_ORIGINS: 'https://test.liraspaces.com' };
const stored: StoredSettings = { enabled: false, writesEnabled: false, provider: null, model: null, monthlyTokenBudget: null };

describe('the settings a person may send', () => {
  it('accept any one field, and null to clear a choice', () => {
    expect(settingsSchema.safeParse({ enabled: true }).success).toBe(true);
    expect(settingsSchema.safeParse({ provider: null, model: null, monthlyTokenBudget: null }).success).toBe(true);
    expect(settingsSchema.safeParse({ provider: 'openai', model: 'gpt-4o-mini', monthlyTokenBudget: 500 }).success).toBe(true);
  });
  it('refuse an empty body, an unknown field, an unknown provider, a model that could change an address, and a budget out of range', () => {
    expect(settingsSchema.safeParse({}).success).toBe(false);
    expect(settingsSchema.safeParse({ enabled: true, apiKey: 'x' }).success).toBe(false);
    expect(settingsSchema.safeParse({ provider: 'llama' }).success).toBe(false);
    expect(settingsSchema.safeParse({ model: 'a/../b' }).success).toBe(false);
    expect(settingsSchema.safeParse({ model: 'x'.repeat(65) }).success).toBe(false);
    expect(settingsSchema.safeParse({ monthlyTokenBudget: -1 }).success).toBe(false);
    expect(settingsSchema.safeParse({ monthlyTokenBudget: 1.5 }).success).toBe(false);
    expect(settingsSchema.safeParse({ monthlyTokenBudget: MAX_BUDGET + 1 }).success).toBe(false);
  });
});

describe('which fields a change touched', () => {
  it('lists only the fields whose value differs, in a fixed order', () => {
    expect(changedFields(stored, { writesEnabled: true, enabled: false, model: null })).toEqual(['writesEnabled']);
    expect(changedFields(stored, { provider: 'openai', enabled: true })).toEqual(['enabled', 'provider']);
  });
  it('lists nothing when the values are the same', () => {
    expect(changedFields({ ...stored, model: 'm' }, { model: 'm' })).toEqual([]);
  });
});

describe('who may raise the budget', () => {
  it('lets an owner set any budget', () => {
    expect(checkBudgetRaise('owner', 5_000_000, null, 2_000_000)).toBe(true);
  });
  it('lets an admin lower it, reset it to the default, or keep what an owner set, but not raise it above the default', () => {
    expect(checkBudgetRaise('admin', 1_000, null, 2_000_000)).toBe(true);
    expect(checkBudgetRaise('admin', null, 5_000_000, 2_000_000)).toBe(true);
    expect(checkBudgetRaise('admin', 5_000_000, 5_000_000, 2_000_000)).toBe(true);
    expect(checkBudgetRaise('admin', 2_000_001, null, 2_000_000)).toBe(false);
    expect(checkBudgetRaise('admin', 6_000_000, 5_000_000, 2_000_000)).toBe(false);
  });
});

describe('the platform default budget', () => {
  it('is two million tokens a month unless set, and must be a sensible number', () => {
    expect(loadConfig(base).ai.defaultMonthlyTokenBudget).toBe(2_000_000);
    expect(loadConfig({ ...base, AI_DEFAULT_MONTHLY_TOKEN_BUDGET: '500000' }).ai.defaultMonthlyTokenBudget).toBe(500_000);
    expect(() => loadConfig({ ...base, AI_DEFAULT_MONTHLY_TOKEN_BUDGET: '0' })).toThrow(/AI_DEFAULT_MONTHLY_TOKEN_BUDGET/);
    expect(() => loadConfig({ ...base, AI_DEFAULT_MONTHLY_TOKEN_BUDGET: 'lots' })).toThrow(/AI_DEFAULT_MONTHLY_TOKEN_BUDGET/);
  });
});
