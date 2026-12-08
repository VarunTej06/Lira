import { describe, expect, it } from 'vitest';
import { eventFromQueueMessage } from './queueMessage';

const evt = { id: 'e1', eventType: 'Microsoft.Security.MalwareScanningResult', data: { scanResultType: 'Malicious' } };
const json = JSON.stringify(evt);

describe('eventFromQueueMessage', () => {
  it('accepts an event object', () => {
    expect(eventFromQueueMessage(evt)).toEqual(evt);
  });
  it('accepts JSON text', () => {
    expect(eventFromQueueMessage(json)).toEqual(evt);
  });
  it('accepts base64 of JSON', () => {
    expect(eventFromQueueMessage(Buffer.from(json).toString('base64'))).toEqual(evt);
  });
  it('accepts an array holding exactly one event, as object or text', () => {
    expect(eventFromQueueMessage([evt])).toEqual(evt);
    expect(eventFromQueueMessage(`[${json}]`)).toEqual(evt);
  });
  it('rejects an empty array, several events and a non-object element', () => {
    expect(eventFromQueueMessage([])).toBeUndefined();
    expect(eventFromQueueMessage([evt, evt])).toBeUndefined();
    expect(eventFromQueueMessage(['x'])).toBeUndefined();
  });
  it('rejects malformed and empty messages', () => {
    for (const bad of [undefined, null, '', '   ', 'not json {', '{"id":', 42, true, 'null', '12', '"text"', 'YWJj']) {
      expect(eventFromQueueMessage(bad)).toBeUndefined();
    }
  });
});
