import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { Config } from '../config';
import { ClientGuard } from './client.guard';
import { CLIENT_HEADER, CLIENT_VALUE } from './csrf';

const ORIGIN = 'https://app.example';
const guard = new ClientGuard({ allowedOrigins: [ORIGIN] } as unknown as Config);
const ctx = (method: string, headers: Record<string, string>) => ({ switchToHttp: () => ({ getRequest: () => ({ method, headers }) }) }) as unknown as ExecutionContext;

describe('client guard (CSRF defence)', () => {
  it('lets our own page change something and any page read', () => {
    expect(guard.canActivate(ctx('POST', { origin: ORIGIN, [CLIENT_HEADER]: CLIENT_VALUE }))).toBe(true);
    expect(guard.canActivate(ctx('GET', {}))).toBe(true);
  });
  it('error: refuses a state-changing call with a forged Origin', () => {
    expect(() => guard.canActivate(ctx('POST', { origin: 'https://evil.example', [CLIENT_HEADER]: CLIENT_VALUE }))).toThrow(ForbiddenException);
  });
  it('error: refuses a state-changing call with no Origin', () => {
    expect(() => guard.canActivate(ctx('DELETE', { [CLIENT_HEADER]: CLIENT_VALUE }))).toThrow(ForbiddenException);
  });
  it('error: refuses a call from our page without the client header', () => {
    expect(() => guard.canActivate(ctx('PATCH', { origin: ORIGIN }))).toThrow(ForbiddenException);
  });
});
