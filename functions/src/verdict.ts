export type Verdict = 'clean' | 'malicious' | 'failed';

// Defender's scanResultType values; anything else ("Not Scanned", "Error", new values) is a failure, never a pass.
const BY_RESULT: Record<string, Verdict> = {
  'no threats found': 'clean',
  malicious: 'malicious',
};

export function toVerdict(scanResultType: string): Verdict {
  return BY_RESULT[scanResultType.trim().toLowerCase()] ?? 'failed';
}
