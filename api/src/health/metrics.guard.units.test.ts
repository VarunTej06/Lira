import type { ExecutionContext } from '@nestjs/common';
import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { Config } from '../config';
import { MetricsGuard } from './metrics.guard';

const TOKEN = 'fake-metrics-token-for-tests-0000';
const guard = (metricsToken: string | undefined) => new MetricsGuard({ metricsToken } as Config);
const context = (authorization?: string) => ({ switchToHttp: () => ({ getRequest: () => ({ headers: { authorization } }) }) }) as unknown as ExecutionContext;

describe('MetricsGuard', () => {
  it('lets the right bearer token through', () => {
    expect(guard(TOKEN).canActivate(context(`Bearer ${TOKEN}`))).toBe(true);
  });

  it('answers 404 when no token is configured, whatever is sent', () => {
    expect(() => guard(undefined).canActivate(context(`Bearer ${TOKEN}`))).toThrow(NotFoundException);
  });

  it('answers 401 for a missing or wrong token', () => {
    for (const header of [undefined, '', 'Bearer wrong', TOKEN, `Basic ${TOKEN}`]) {
      expect(() => guard(TOKEN).canActivate(context(header))).toThrow(UnauthorizedException);
    }
  });
});
