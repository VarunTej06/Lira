import { z } from 'zod';

const settings = z.object({
  ATTACHMENTS_ACCOUNT_URL: z.url({ protocol: /^https$/ }),
  API_BASE_URL: z.url({ protocol: /^https$/ }),
  SCAN_API_AUDIENCE: z.string().min(1),
});

export interface ScanConfig { accountHost: string; accountUrl: string; apiBaseUrl: string; audience: string }

/** Reads the settings once; a missing or malformed one is an error, so events dead-letter instead of vanishing. */
export function loadConfig(env: Record<string, string | undefined>): ScanConfig {
  const parsed = settings.safeParse(env);
  if (!parsed.success) throw new Error(`Invalid function settings: ${parsed.error.issues.map(i => i.path.join('.')).join(', ')}`);
  const account = new URL(parsed.data.ATTACHMENTS_ACCOUNT_URL);
  return {
    accountHost: account.host.toLowerCase(),
    accountUrl: account.origin,
    apiBaseUrl: new URL(parsed.data.API_BASE_URL).origin,
    audience: parsed.data.SCAN_API_AUDIENCE,
  };
}
