import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { Editor } from '@tiptap/core';
import { EditorToolbar } from './EditorToolbar';
import { editorExtensions } from './editorExtensions';
import { currentRequest, finish } from '../dialogStore';
import { cleanup, click, mount, q, wait } from '../../../test/render';
import { must } from '../../../utils/must';

let editor: Editor;
const make = (content: string) => {
  editor = new Editor({ extensions: editorExtensions(''), content });
  editor.commands.setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 });
  return editor;
};
const tool = (label: string) => q<HTMLButtonElement>(`button[aria-label="${label}"]`);
const html = () => editor.getHTML();

beforeEach(() => { vi.restoreAllMocks(); });
afterEach(() => { cleanup(); editor?.destroy(); });

describe('EditorToolbar buttons', () => {
  it.each([
    ['Bold', '<strong>Hello</strong>'],
    ['Italic', '<em>Hello</em>'],
    ['Underline', '<u>Hello</u>'],
    ['Strikethrough', '<s>Hello</s>'],
    ['Code', '<code>Hello</code>'],
  ])('%s wraps the selected text', async (label, expected) => {
    mount(<EditorToolbar editor={make('<p>Hello</p>')} compact={false} onAttach={vi.fn()} />);
    await click(tool(label));
    expect(html()).toContain(expected);
  });

  it.each([
    ['Bullet list', '<ul>'],
    ['Numbered list', '<ol>'],
    ['Checkbox list', 'data-type="taskList"'],
    ['Quote', '<blockquote>'],
  ])('%s turns the paragraph into that block', async (label, expected) => {
    mount(<EditorToolbar editor={make('<p>Hello</p>')} compact={false} onAttach={vi.fn()} />);
    await click(tool(label));
    expect(html()).toContain(expected);
  });

  it('inserts an @ for a mention, and undo and redo move back and forth once the toolbar redraws', async () => {
    const view = mount(<EditorToolbar editor={make('<p>Hi</p>')} compact={false} onAttach={vi.fn()} />);
    editor.commands.setTextSelection(3);
    expect(tool('Undo')?.disabled).toBe(true);
    await click(tool('Mention someone (@)'));
    expect(editor.getText()).toBe('Hi@');
    view.rerender(<EditorToolbar editor={editor} compact={false} onAttach={vi.fn()} />);
    await click(tool('Undo'));
    expect(editor.getText()).toBe('Hi');
    view.rerender(<EditorToolbar editor={editor} compact={false} onAttach={vi.fn()} />);
    await click(tool('Redo'));
    expect(editor.getText()).toBe('Hi@');
  });

  it('clears formatting back to plain text', async () => {
    mount(<EditorToolbar editor={make('<h2><strong>Hello</strong></h2>')} compact={false} onAttach={vi.fn()} />);
    await click(tool('Clear formatting'));
    expect(html()).toContain('<p>Hello</p>');
    expect(html()).not.toMatch(/<h2|<strong/);
  });

  it('asks for the attachment window from the paperclip', async () => {
    const onAttach = vi.fn();
    mount(<EditorToolbar editor={make('<p>x</p>')} compact={false} onAttach={onAttach} />);
    await click(tool('Add attachment'));
    expect(onAttach).toHaveBeenCalledTimes(1);
  });

  it('keeps the mouse press from taking the focus away from the text', () => {
    mount(<EditorToolbar editor={make('<p>x</p>')} compact={false} onAttach={vi.fn()} />);
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    must(tool('Bold')).dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
  });
});

describe('EditorToolbar menus', () => {
  it('sets the heading level from the text style menu', async () => {
    mount(<EditorToolbar editor={make('<p>Hello</p>')} compact={false} onAttach={vi.fn()} />);
    await click(tool('Text style'));
    await click(q('[role="menuitem"]:nth-child(3)'));
    expect(html()).toContain('<h2>Hello</h2>');
    expect(q('[role="menu"]')).toBeNull();
  });

  it('names the style at the cursor', () => {
    mount(<EditorToolbar editor={make('<h3>Hello</h3>')} compact={false} onAttach={vi.fn()} />);
    expect(tool('Text style')?.textContent).toContain('Heading 3');
  });

  it('colours the text from a swatch and takes the colour off again with the default swatch', async () => {
    mount(<EditorToolbar editor={make('<p>Hello</p>')} compact={false} onAttach={vi.fn()} />);
    await click(tool('Text colour'));
    await click(q('[role="menu"] button[aria-label="Red"]'));
    expect(html()).toContain('color:');
    expect(q('[role="menu"]')).toBeNull();
    await click(tool('Text colour'));
    await click(q('[role="menu"] button[aria-label="Default"]'));
    expect(html()).not.toContain('color:');
  });

  it('highlights text from a swatch and removes it with None', async () => {
    mount(<EditorToolbar editor={make('<p>Hello</p>')} compact={false} onAttach={vi.fn()} />);
    await click(tool('Highlight'));
    await click(q('[role="menu"] button[aria-label="Yellow"]'));
    expect(html()).toContain('<mark');
    await click(tool('Highlight'));
    await click(q('[role="menu"] button[aria-label="None"]'));
    expect(html()).not.toContain('<mark');
  });
});

describe('the link button', () => {
  const answer = async (value: string | null) => {
    await act(async () => { await wait(0); });
    const request = must(currentRequest());
    expect(request.kind).toBe('prompt');
    await act(async () => { finish(request, value); await wait(0); });
  };

  it('links the selected text to the address that was typed', async () => {
    mount(<EditorToolbar editor={make('<p>Hello</p>')} compact={false} onAttach={vi.fn()} />);
    await click(tool('Link'));
    await answer('https://example.com');
    expect(html()).toContain('href="https://example.com"');
  });

  it('removes the link when the address is cleared', async () => {
    mount(<EditorToolbar editor={make('<p><a href="https://old.example">Hello</a></p>')} compact={false} onAttach={vi.fn()} />);
    await click(tool('Link'));
    await answer('');
    expect(html()).not.toContain('<a ');
  });

  it('changes nothing when the window is cancelled', async () => {
    mount(<EditorToolbar editor={make('<p>Hello</p>')} compact={false} onAttach={vi.fn()} />);
    await click(tool('Link'));
    await answer(null);
    expect(html()).toBe('<p>Hello</p>');
  });
});

describe('the compact toolbar', () => {
  it('leaves out the heading, colour, quote, code and clear tools', () => {
    mount(<EditorToolbar editor={make('<p>x</p>')} compact onAttach={vi.fn()} />);
    for (const gone of ['Text style', 'Text colour', 'Highlight', 'Quote', 'Code', 'Clear formatting']) expect(tool(gone)).toBeNull();
    expect(tool('Bold')).not.toBeNull();
  });
});
