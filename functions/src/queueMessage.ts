const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function parseJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return undefined; }
}

/** Text that is JSON, or base64 of JSON (the runtime's default encoding); undefined when it is neither. */
function decodeText(text: string): unknown {
  const direct = parseJson(text);
  if (direct !== undefined) return direct;
  const trimmed = text.trim();
  return trimmed.length % 4 === 0 && BASE64.test(trimmed) ? parseJson(Buffer.from(trimmed, 'base64').toString('utf8')) : undefined;
}

/**
 * The one Event Grid event inside a queue message, or undefined when the message is not one.
 * Event Grid's queue destination writes a single event object as JSON text; the trigger hands over an object when the
 * text is JSON. A string (JSON, or base64 of JSON) and an array of exactly one event are accepted too.
 */
export function eventFromQueueMessage(message: unknown): unknown {
  const value = typeof message === 'string' ? decodeText(message) : message;
  if (Array.isArray(value)) return value.length === 1 && isObject(value[0]) ? value[0] : undefined;
  return isObject(value) ? value : undefined;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
