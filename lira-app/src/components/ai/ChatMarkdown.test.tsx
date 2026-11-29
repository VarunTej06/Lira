import { afterEach, describe, expect, it } from 'vitest';
import { ChatMarkdown } from './ChatMarkdown';
import { cleanup, mount, qa } from '../../test/render';

afterEach(cleanup);

describe('ChatMarkdown', () => {
  it('shows bold and code inside a line and keeps each line apart', () => {
    mount(<ChatMarkdown text={'First **strong** line\nSecond `code` line'} />);
    expect(qa('strong').map(e => e.textContent)).toEqual(['strong']);
    expect(qa('code').map(e => e.textContent)).toEqual(['code']);
    expect(document.body.textContent).toContain('First strong lineSecond code line');
  });

  it('turns lines between bars into a table, dropping the dashed divider line', () => {
    mount(<ChatMarkdown text={'Here you go\n| Space | Tickets |\n|---|:---:|\n| CERT | **4** |\n| LIRA | 9 |\nDone'} />);
    expect(qa('th').map(e => e.textContent)).toEqual(['Space', 'Tickets']);
    expect(qa('tbody tr').map(r => qa('td', r).map(c => c.textContent))).toEqual([['CERT', '4'], ['LIRA', '9']]);
    expect(qa('tbody strong').map(e => e.textContent)).toEqual(['4']);
    expect(document.body.textContent).toContain('Here you go');
    expect(document.body.textContent).toContain('Done');
  });

  it('makes one table for each run of table lines', () => {
    mount(<ChatMarkdown text={'| A |\n| 1 |\ntext between\n| B |\n| 2 |'} />);
    expect(qa('table')).toHaveLength(2);
    expect(document.body.textContent).toContain('text between');
  });

  it('does not treat a lone bar in prose as a table, and shows empty text as nothing', () => {
    mount(<ChatMarkdown text="a | b" />);
    expect(qa('table')).toHaveLength(0);
    expect(document.body.textContent).toBe('a | b');
    cleanup();
    mount(<ChatMarkdown text="" />);
    expect(document.body.textContent).toBe('');
  });

  it('shows markup in a message as plain text', () => {
    mount(<ChatMarkdown text={'<img src=x onerror=alert(1)> **ok**'} />);
    expect(qa('img')).toHaveLength(0);
    expect(document.body.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});
