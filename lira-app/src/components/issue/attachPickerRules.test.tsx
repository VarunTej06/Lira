import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, mount } from '../../test/render';
import { cleanUrl, linkAttachment, useEscapeToClose } from './attachPickerRules';

afterEach(cleanup);

describe('cleanUrl', () => {
  it('adds https to a bare address and keeps http and https links', () => {
    expect(cleanUrl('example.com/file')).toBe('https://example.com/file');
    expect(cleanUrl('  http://example.com ')).toBe('http://example.com/');
  });

  it('refuses an empty text and any scheme that is not a web address', () => {
    expect(cleanUrl('   ')).toBeNull();
    expect(cleanUrl('javascript:alert(1)')).toBeNull();
    expect(cleanUrl('file:///etc/passwd')).toBeNull();
  });
});

describe('linkAttachment', () => {
  it('is named after the host without www when no name is typed', () => {
    const a = linkAttachment('https://www.example.com/doc', '  ', 'drive');
    expect(a).toMatchObject({ name: 'example.com', type: 'link', size: 0, source: 'drive', url: 'https://www.example.com/doc' });
  });

  it('uses the typed name, trimmed', () => {
    expect(linkAttachment('https://example.com', '  Spec ', 'link').name).toBe('Spec');
  });
});

function Probe({ open, onClose }: { open: boolean; onClose: () => void }) { useEscapeToClose(open, onClose); return null; }

describe('useEscapeToClose', () => {
  const pressEscape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

  it('closes on Escape while open, and not otherwise', () => {
    const onClose = vi.fn();
    mount(<Probe open onClose={onClose} />);
    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
    cleanup();
    mount(<Probe open={false} onClose={onClose} />);
    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
