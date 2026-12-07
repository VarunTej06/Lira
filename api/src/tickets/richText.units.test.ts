import { describe, expect, it } from 'vitest';
import { cleanRichText } from './richText';

describe('cleanRichText', () => {
  it('keeps what the editor writes: text marks, lists, a task list, a mention, colour and highlight', () => {
    const html = '<h2>Plan</h2><p><strong>bold</strong> <em>it</em> <u>u</u> <s>s</s> <code>c</code><br></p><ul><li><p>a</p></li></ul><ol><li><p>b</p></li></ol><blockquote><p>q</p></blockquote><pre><code>x</code></pre>'
      + '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>done</p></div></li></ul>'
      + '<p><span data-type="mention" data-id="u1" data-label="Asha" class="lira-mention">@Asha</span> <span style="color: #aa3300">red</span> <mark data-color="#ffee00" style="background-color: #ffee00; color: inherit">hi</mark></p>';
    // The cleaner writes self-closing tags and styles without spaces; the meaning is the same.
    const same = html.replace('<input type="checkbox" checked>', '<input type="checkbox" checked />').replace('<br>', '<br />').replace('color: #aa3300', 'color:#aa3300').replace('background-color: #ffee00; color: inherit', 'background-color:#ffee00;color:inherit');
    expect(cleanRichText(html)).toBe(same);
  });

  it('keeps links to http, https and mailto, and makes them safe to open', () => {
    const out = cleanRichText('<p><a href="https://example.com/a?b=1&amp;c=2" target="_blank">x</a> <a href="mailto:a@example.com">m</a> <a href="http://example.com" target="_self">h</a></p>');
    expect(out).toContain('href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer nofollow"');
    expect(out).toContain('<a href="mailto:a@example.com" rel="noopener noreferrer nofollow">');
    expect(out).toContain('<a href="http://example.com" rel="noopener noreferrer nofollow">');
    expect(out).not.toContain('_self');
  });

  it('keeps a picture from an attachment or from the web, and a pasted raster picture', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const out = cleanRichText(`<p><img data-attachment-id="a1" alt="plan"><img src="https://example.com/p.png" alt="p"><img src="${png}"></p>`);
    expect(out).toContain('data-attachment-id="a1"');
    expect(out).toContain('src="https://example.com/p.png"');
    expect(out).toContain(`src="${png}"`);
  });

  it('removes script, with its text, and an event handler on a picture', () => {
    expect(cleanRichText('<p>a</p><script>alert(1)</script>')).toBe('<p>a</p>');
    expect(cleanRichText('<p><img src="https://example.com/x.png" onerror="alert(1)" onload="x()"></p>')).toBe('<p><img src="https://example.com/x.png" /></p>');
    expect(cleanRichText('<p onclick="x()">t</p>')).toBe('<p>t</p>');
  });

  it('removes javascript, vbscript and data links, also when the scheme is disguised', () => {
    for (const href of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', '&#106;avascript:alert(1)', ' javascript:alert(1)', 'vbscript:x', 'data:text/html,<script>alert(1)</script>', '//evil.example/x']) {
      expect(cleanRichText(`<p><a href="${href}">x</a></p>`), href).not.toMatch(/href=/);
    }
  });

  it('removes an iframe, object, embed, form, style tag, base and meta', () => {
    const out = cleanRichText('<p>t</p><iframe src="https://evil.example"></iframe><object data="x"></object><embed src="x"><form action="x"><button>go</button></form><style>p{display:none}</style><base href="https://evil.example"><meta http-equiv="refresh" content="0">');
    expect(out).toBe('<p>t</p>go');
  });

  it('removes the style attribute unless it is a plain colour on a span or mark', () => {
    expect(cleanRichText('<p style="position:fixed;top:0">t</p>')).toBe('<p>t</p>');
    expect(cleanRichText('<p><span style="color: red; position: fixed; background: url(https://evil.example/x)">t</span></p>')).toBe('<p><span style="color:red">t</span></p>');
    expect(cleanRichText('<p><span style="color: expression(alert(1))">t</span></p>')).toBe('<p><span>t</span></p>');
  });

  it('removes an svg payload, a math tag and a data picture that is not a raster kind', () => {
    expect(cleanRichText('<p>t</p><svg onload="alert(1)"><script>alert(1)</script><circle r="1"/></svg>')).toBe('<p>t</p>');
    expect(cleanRichText('<p><img src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="></p>')).toBe('<p></p>');
    expect(cleanRichText('<p><img src="data:text/html;base64,PHNjcmlwdD4="></p>')).toBe('<p></p>');
    expect(cleanRichText('<math><mi xlink:href="javascript:alert(1)">x</mi></math>')).not.toContain('javascript');
  });

  it('removes an input that is not a checkbox, and a class that is not the mention one', () => {
    expect(cleanRichText('<label><input type="text" value="x"></label>')).toBe('<label></label>');
    expect(cleanRichText('<p><span class="lira-mention fixed-overlay">m</span></p>')).toBe('<p><span class="lira-mention">m</span></p>');
  });

  it('handles nested and malformed tags without leaving a live tag behind', () => {
    for (const bad of ['<<script>script>alert(1)<</script>/script>', '<p><b><i>x</p></b></i><script', '<scr<script>ipt>alert(1)</scr</script>ipt>', '<img src=x onerror=alert(1)//', '<a href="java\nscript:alert(1)">x</a>']) {
      const out = cleanRichText(bad);
      expect(out, bad).not.toMatch(/<script|onerror|javascript:/i);
    }
  });

  it('leaves plain text and Markdown as typed, including a less-than sign and an ampersand', () => {
    for (const text of ['', 'just words', 'a < b && c > d', '1<2 & 3', '# Title\n- [ ] todo\n`x < y`', 'tom & jerry']) expect(cleanRichText(text), text).toBe(text);
  });

  it('returns an empty string for markup that holds nothing allowed, and stays bounded for a large valid input', () => {
    expect(cleanRichText('<script>alert(1)</script>')).toBe('');
    const big = `<p>${'word '.repeat(40000)}</p>`;
    const out = cleanRichText(big);
    expect(out.length).toBeLessThanOrEqual(big.length);
    expect(out.startsWith('<p>word')).toBe(true);
  });
});
