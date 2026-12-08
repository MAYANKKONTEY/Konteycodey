import { describe, expect, it } from 'vitest';
import { readEditor } from '../../src/content/editor-reader';

/** Minimal document stub: only querySelector is used. */
function doc(elements: Record<string, unknown> = {}): Document {
  return { querySelector: (sel: string) => elements[sel] ?? null } as unknown as Document;
}

const model = (code: string, lang = 'python', disposed = false) => ({
  getValue: () => code,
  getLanguageId: () => lang,
  isDisposed: () => disposed,
});

describe('readEditor', () => {
  it('prefers the focused Monaco editor', () => {
    const w = {
      monaco: {
        editor: {
          getEditors: () => [
            { getModel: () => model('long unfocused code here', 'java'), hasTextFocus: () => false },
            { getModel: () => model('x = 1'), hasTextFocus: () => true },
          ],
        },
      },
    };
    expect(readEditor(w, doc())).toEqual({ code: 'x = 1', language: 'python', editor: 'monaco' });
  });

  it('falls back to the longest live Monaco model', () => {
    const w = { monaco: { editor: { getModels: () => [model('a'), model('the longest', 'cpp'), model('disposed and longer still', 'go', true)] } } };
    expect(readEditor(w, doc())).toEqual({ code: 'the longest', language: 'cpp', editor: 'monaco' });
  });

  it('reads CodeMirror 5 with an object mode', () => {
    const el = { CodeMirror: { getValue: () => 'SELECT 1;', getOption: () => ({ name: 'sql' }) } };
    expect(readEditor({}, doc({ '.CodeMirror': el }))).toEqual({ code: 'SELECT 1;', language: 'sql', editor: 'codemirror5' });
  });

  it('reads Ace and its mode id', () => {
    const el = {};
    const w = { ace: { edit: () => ({ getValue: () => 'print(1)', session: { getMode: () => ({ $id: 'ace/mode/python' }) } }) } };
    expect(readEditor(w, doc({ '.ace_editor': el }))).toEqual({ code: 'print(1)', language: 'python', editor: 'ace' });
  });

  it('skips empty or throwing editors and reports nothing when none has code', () => {
    const w = {
      monaco: { editor: { getEditors: () => { throw new Error('boom'); } } },
      ace: { edit: () => ({ getValue: () => '   ' }) },
    };
    expect(readEditor(w, doc({ '.ace_editor': {} }))).toEqual({ code: null, language: null, editor: null });
  });
});
