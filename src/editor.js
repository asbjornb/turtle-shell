// Lua editor: CodeMirror with turtle completions, a live "running" line and error markers.
import { EditorState, StateField, StateEffect, Compartment } from '@codemirror/state';
import { ViewPlugin, EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, Decoration } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo } from '@codemirror/commands';
import { StreamLanguage, syntaxHighlighting, HighlightStyle, indentUnit, bracketMatching } from '@codemirror/language';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, snippetCompletion } from '@codemirror/autocomplete';
import { lua } from '@codemirror/legacy-modes/mode/lua';
import { tags as T } from '@lezer/highlight';
import { DOCS } from './docs.js';

const style = HighlightStyle.define([
  { tag: T.keyword, color: '#ff9f6b', fontWeight: '600' }, { tag: [T.string, T.special(T.string)], color: '#a8dd84' }, { tag: T.number, color: '#ffd36b' }, { tag: T.atom, color: '#ffd36b' },
  { tag: T.comment, color: '#8f86a0', fontStyle: 'italic' }, { tag: [T.standard(T.variableName), T.standard(T.name)], color: '#7fd8e8' }, { tag: T.variableName, color: '#f1ecf7' }, { tag: T.operator, color: '#d9b8ff' },
]);
const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '15px', backgroundColor: '#15111b', color: '#f1ecf7' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.5', overscrollBehavior: 'contain' },
  '.cm-content': { caretColor: '#ff8a3d', padding: '8px 0 40vh' },
  '.cm-gutters': { backgroundColor: '#15111b', color: '#6f667e', border: '0' }, '.cm-lineNumbers .cm-gutterElement': { padding: '0 8px 0 10px', minWidth: '30px' },
  '.cm-activeLine': { backgroundColor: '#ffffff0b' }, '.cm-activeLineGutter': { backgroundColor: '#ffffff0b', color: '#d8cfe6' },
  '.cm-cursor': { borderLeftColor: '#ff8a3d', borderLeftWidth: '2px' }, '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: '#5b4a80 !important' },
  '.cm-live': { backgroundColor: '#2fc4b238', boxShadow: 'inset 3px 0 #2fc4b2' }, '.cm-bad': { backgroundColor: '#ff5d5230', boxShadow: 'inset 3px 0 #ff5d52' },
  '.cm-tooltip': { backgroundColor: '#2b2435', border: '1px solid #4d4260', borderRadius: '6px', color: '#f1ecf7' }, '.cm-tooltip-autocomplete > ul > li': { padding: '7px 10px !important', fontFamily: 'var(--mono)', fontSize: '14px' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: '#ff8a3d', color: '#23180f' }, '.cm-completionInfo': { padding: '8px 10px', maxWidth: '240px', fontFamily: 'var(--ui)' },
}, { dark: true });

const setLive = StateEffect.define(), setBad = StateEffect.define();
const marks = (eff, cls) => StateField.define({
  create: () => Decoration.none,
  update(v, tr) { v = v.map(tr.changes); for (const e of tr.effects) if (e.is(eff)) v = e.value && e.value <= tr.state.doc.lines ? Decoration.set([Decoration.line({ class: cls }).range(tr.state.doc.line(e.value).from)]) : Decoration.none; return v; },
  provide: (f) => EditorView.decorations.from(f),
});
const hang = ViewPlugin.fromClass(class {
  constructor(v) { this.decorations = this.make(v); }
  update(u) { if (u.docChanged || u.viewportChanged) this.decorations = this.make(u.view); }
  make(v) {
    const out = [];
    for (const { from, to } of v.visibleRanges) for (let p = from; p <= to;) { const l = v.state.doc.lineAt(p), n = l.text.match(/^ */)[0].length + 2; out.push(Decoration.line({ attributes: { style: `padding-left:calc(6px + ${n}ch);text-indent:-${n}ch` } }).range(l.from)); p = l.to + 1; }
    return Decoration.set(out);
  }
}, { decorations: (x) => x.decorations });
const words = DOCS.flatMap(([, l]) => l).filter(([s]) => /^[\w.]+\(/.test(s)).map(([s, d]) => ({ label: s.split('(')[0], type: 'function', info: d, apply: /\(\)$/.test(s) && !/refuel|drop|suck|getItem/.test(s) ? s : undefined }));
const extra = ['dropUp', 'dropDown', 'suckUp', 'suckDown', 'compareUp', 'compareDown', 'compareTo', 'getFuelLimit'].map((n) => ({ label: 'turtle.' + n, type: 'function' })).concat(['string.format', 'string.sub', 'string.rep', 'string.find', 'table.insert', 'table.remove', 'table.concat', 'table.sort', 'math.floor', 'math.random', 'math.max', 'math.min', 'tostring', 'tonumber', 'ipairs', 'pairs', 'os.pullEvent', 'os.time', 'os.clock', 'os.startTimer', 'term.clear', 'term.setCursorPos', 'term.setTextColor', 'colors.red', 'colors.lime', 'fs.exists', 'fs.list', 'fs.delete', 'peripheral.wrap', 'error', 'pcall'].map((l) => ({ label: l, type: 'function' })));
const snips = [snippetCompletion('for ${i} = 1, ${10} do\n  ${}\nend', { label: 'for', type: 'keyword', detail: 'loop' }), snippetCompletion('while ${true} do\n  ${}\nend', { label: 'while', type: 'keyword', detail: 'loop' }), snippetCompletion('if ${condition} then\n  ${}\nend', { label: 'if', type: 'keyword' }), snippetCompletion('local function ${name}(${})\n  ${}\nend', { label: 'function', type: 'keyword' }), snippetCompletion('repeat\n  ${}\nuntil ${condition}', { label: 'repeat', type: 'keyword' })].concat(['local', 'return', 'end', 'then', 'else', 'elseif', 'break', 'true', 'false', 'nil', 'not', 'and', 'or'].map((l) => ({ label: l, type: 'keyword' })));
const complete = (ctx) => { const w = ctx.matchBefore(/[\w.]+/); if (!w || (w.to - w.from < 2 && !ctx.explicit)) return null; return { from: w.from, options: [...words, ...extra, ...snips], validFor: /^[\w.]*$/ }; };

export class Editor {
  constructor(el, onChange) {
    this.ro = new Compartment(); this.onChange = onChange; this.loading = false;
    this.exts = [
      lineNumbers(), highlightActiveLine(), highlightActiveLineGutter(), drawSelection(), history(), bracketMatching(), closeBrackets(), indentUnit.of('  '), EditorView.lineWrapping, hang,
      StreamLanguage.define(lua), syntaxHighlighting(style), theme, autocompletion({ override: [complete], icons: false, maxRenderedOptions: 30 }), marks(setLive, 'cm-live'), marks(setBad, 'cm-bad'),
      keymap.of([...closeBracketsKeymap, ...completionKeymap, indentWithTab, ...defaultKeymap, ...historyKeymap]),
      EditorView.contentAttributes.of({ autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Program text' }), this.ro.of([]),
      EditorView.updateListener.of((u) => { if (u.docChanged && !this.loading) this.onChange(u.state.doc.toString()); }),
    ];
    this.view = new EditorView({ parent: el, state: EditorState.create({ doc: '', extensions: this.exts }) });
    this.live = this.bad = 0;
  }
  load(text, readOnly) { this.loading = true; this.live = this.bad = 0; this.view.setState(EditorState.create({ doc: text, extensions: this.exts })); this.view.dispatch({ effects: this.ro.reconfigure(readOnly ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : []) }); this.loading = false; }
  text() { return this.view.state.doc.toString(); }
  setLive(n) { if (n === this.live) return; this.live = n; const e = [setLive.of(n)]; if (n && n <= this.view.state.doc.lines) e.push(EditorView.scrollIntoView(this.view.state.doc.line(n).from, { y: 'center' })); this.view.dispatch({ effects: e }); }
  setBad(n) { if (n === this.bad) return; this.bad = n; const e = [setBad.of(n)]; if (n && n <= this.view.state.doc.lines) e.push(EditorView.scrollIntoView(this.view.state.doc.line(n).from, { y: 'center' })); this.view.dispatch({ effects: e }); }
  insert(s, back = 0) {
    const v = this.view, r = v.state.selection.main, ind = v.state.doc.lineAt(r.from).text.match(/^\s*/)[0]; s = s.replace(/\n/g, '\n' + ind);
    v.dispatch({ changes: { from: r.from, to: r.to, insert: s }, selection: { anchor: r.from + s.length - back }, scrollIntoView: true, userEvent: 'input' }); v.focus();
  }
  // a whole statement: gets its own line
  statement(s) { const v = this.view, l = v.state.doc.lineAt(v.state.selection.main.head), hole = s.indexOf('\n  \n'); this.toEnd(l); this.insert((l.text.trim() ? '\n' : '') + s, hole >= 0 ? s.length - hole - 3 : 0); if (hole >= 0) return; }
  toEnd(l) { this.view.dispatch({ selection: { anchor: l.to } }); }
  undo() { undo(this.view); } redo() { redo(this.view); }
}
