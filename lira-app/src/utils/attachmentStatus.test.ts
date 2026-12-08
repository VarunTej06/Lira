import { describe, expect, it } from 'vitest';
import { isSettled, phaseOfStatus, phaseText } from './attachmentStatus';

describe('the state of a file', () => {
  it('maps what the server says to what the person sees', () => {
    expect(phaseOfStatus('scanning')).toBe('checking');
    expect(phaseOfStatus('clean')).toBe('clean');
    expect(phaseOfStatus('blocked')).toBe('blocked');
    expect(phaseOfStatus('scan_failed')).toBe('scan_failed');
  });

  it('treats a row without a status (stored before scanning) as usable, not as an error', () => {
    expect(phaseOfStatus(undefined)).toBe('clean');
  });

  it('labels each state, with the percentage only while uploading', () => {
    expect(phaseText('uploading', 63.6)).toBe('Uploading 64%');
    expect(phaseText('checking')).toBe('Checking for malware');
    expect(phaseText('blocked')).toBe('Blocked: malware found');
    expect(phaseText('scan_failed')).toBe('Could not be checked');
    expect(phaseText('upload_failed')).toBe('Upload failed');
  });

  it('says only clean, blocked and could-not-check end the wait', () => {
    expect(['uploading', 'checking', 'upload_failed'].map(p => isSettled(p as never))).toEqual([false, false, false]);
    expect(['clean', 'blocked', 'scan_failed'].map(p => isSettled(p as never))).toEqual([true, true, true]);
  });
});
