/**
 * Reads the code currently in a page's code editor, using the public APIs
 * of common editor libraries. Runs in the page's MAIN world (the only place
 * those editor objects are visible) and only when the user clicks Save.
 *
 * Read-only by design: it never types, focuses, edits or submits anything.
 * No platform-specific selectors are used; whether a given platform exposes
 * one of these editors has not been verified for every platform.
 */
export interface EditorRead {
  code: string | null;
  language: string | null;
  editor: 'monaco' | 'codemirror5' | 'ace' | null;
}

interface MonacoModel {
  getValue(): string;
  getLanguageId?(): string;
  getModeId?(): string;
  isDisposed?(): boolean;
}
interface MonacoEditor {
  getModel(): MonacoModel | null;
  hasTextFocus?(): boolean;
}
interface MonacoGlobal {
  editor?: { getEditors?(): MonacoEditor[]; getModels?(): MonacoModel[] };
}
interface CodeMirror5Instance {
  getValue(): string;
  getOption(name: string): unknown;
}
interface AceEditor {
  getValue(): string;
  session?: { getMode?(): { $id?: string } };
}
interface AceGlobal {
  edit(el: Element): AceEditor;
}

function monacoLanguage(m: MonacoModel): string | null {
  try {
    return m.getLanguageId?.() ?? m.getModeId?.() ?? null;
  } catch {
    return null;
  }
}

function readMonaco(w: Record<string, unknown>): EditorRead | null {
  const monaco = w.monaco as MonacoGlobal | undefined;
  if (!monaco?.editor) return null;
  const editors = monaco.editor.getEditors?.() ?? [];
  const live = (m: MonacoModel | null | undefined): m is MonacoModel => !!m && !m.isDisposed?.();
  // Prefer the focused editor, then the model with the most code.
  const focused = editors.find((e) => e.hasTextFocus?.())?.getModel();
  const models = (editors.length ? editors.map((e) => e.getModel()) : (monaco.editor.getModels?.() ?? [])).filter(live);
  const best = live(focused) ? focused : [...models].sort((a, b) => b.getValue().length - a.getValue().length)[0];
  if (!best) return null;
  return { code: best.getValue(), language: monacoLanguage(best), editor: 'monaco' };
}

function readCodeMirror5(doc: Document): EditorRead | null {
  const el = doc.querySelector('.CodeMirror') as (Element & { CodeMirror?: CodeMirror5Instance }) | null;
  const cm = el?.CodeMirror;
  if (!cm) return null;
  const mode = cm.getOption('mode');
  const language = typeof mode === 'string' ? mode : mode && typeof mode === 'object' && 'name' in mode ? String((mode as { name: unknown }).name) : null;
  return { code: cm.getValue(), language, editor: 'codemirror5' };
}

function readAce(w: Record<string, unknown>, doc: Document): EditorRead | null {
  const ace = w.ace as AceGlobal | undefined;
  const el = doc.querySelector('.ace_editor');
  if (!ace?.edit || !el) return null;
  const editor = ace.edit(el);
  const id = editor.session?.getMode?.().$id ?? null; // e.g. "ace/mode/python"
  return { code: editor.getValue(), language: id ? id.split('/').pop() ?? null : null, editor: 'ace' };
}

export function readEditor(w: Record<string, unknown>, doc: Document): EditorRead {
  for (const read of [() => readMonaco(w), () => readCodeMirror5(doc), () => readAce(w, doc)]) {
    try {
      const r = read();
      if (r && r.code !== null && r.code.trim() !== '') return r;
    } catch {
      // An editor that throws is treated as absent.
    }
  }
  return { code: null, language: null, editor: null };
}

export const BRIDGE_REQUEST = 'konteycodey:read-editor';
export const BRIDGE_RESPONSE = 'konteycodey:editor-result';
