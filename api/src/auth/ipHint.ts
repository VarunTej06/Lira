const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const MAPPED = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;
const HEX_GROUP = /^[0-9a-f]{1,4}$/i;

function v4Octets(text: string): number[] | null {
  const m = IPV4.exec(text);
  if (!m) return null;
  const octets = m.slice(1).map(Number);
  return octets.every(n => n <= 255) ? octets : null;
}

/** The eight groups of an IPv6 address, or null when the text is not one. A trailing dotted IPv4 counts as two groups. */
function v6Groups(text: string): number[] | null {
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const side = (part: string): string[] | null => {
    if (part === '') return [];
    const groups = part.split(':');
    const last = groups[groups.length - 1];
    if (last.includes('.')) {
      const o = v4Octets(last);
      if (!o) return null;
      groups.splice(-1, 1, ((o[0] << 8) | o[1]).toString(16), ((o[2] << 8) | o[3]).toString(16));
    }
    return groups.every(g => HEX_GROUP.test(g)) ? groups : null;
  };
  const head = side(halves[0]);
  const tail = halves.length === 2 ? side(halves[1]) : [];
  if (!head || !tail) return null;
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  return [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...tail].map(g => Number.parseInt(g, 16));
}

/**
 * A coarse place for a device, kept so a person can tell their sessions apart without us keeping their address: an IPv4 address with
 * its last number zeroed (a.b.c.0), an IPv6 address cut to its first three groups (a:b:c::). Anything that is not an address gives null.
 */
export function ipHint(address: string | null | undefined): string | null {
  if (!address) return null;
  const text = address.trim().split('%')[0];
  const plain = MAPPED.exec(text)?.[1] ?? text;
  const v4 = v4Octets(plain);
  if (v4) return `${v4[0]}.${v4[1]}.${v4[2]}.0`;
  const groups = plain.includes(':') ? v6Groups(plain) : null;
  return groups ? `${groups.slice(0, 3).map(g => g.toString(16)).join(':')}::` : null;
}
