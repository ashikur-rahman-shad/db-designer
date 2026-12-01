"use client";
import { forwardRef, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { allColumns } from "@/domain/model";
import { completeSql, ghostText, type Completion, type SchemaInfo } from "@/lib/sql/complete";
import { highlightSql, type TokenKind } from "@/lib/sql/highlight";
import { useEditor } from "@/store/editorStore";

/** Same box metrics for the textarea and its mirror (the mirror draws the shadow text and finds the caret). */
const BOX = "mono px-2 py-1.5 text-xs leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] [scrollbar-gutter:stable]";

/** Colours of the query's parts (colour only: a bold or italic glyph could change the width and misalign the caret). */
const TOKEN_COLOR: Record<TokenKind, string> = {
  keyword: "text-violet-700",
  function: "text-amber-700",
  table: "text-emerald-700",
  column: "text-blue-700",
  string: "text-rose-700",
  number: "text-orange-600",
  comment: "text-slate-400",
  punct: "text-slate-500",
  ident: "text-slate-800",
  space: "",
};

const KIND_STYLE: Record<string, { tag: string; cls: string }> = {
  column: { tag: "col", cls: "bg-blue-100 text-blue-700" },
  table: { tag: "tbl", cls: "bg-emerald-100 text-emerald-700" },
  keyword: { tag: "kw", cls: "bg-violet-100 text-violet-700" },
  function: { tag: "fn", cls: "bg-amber-100 text-amber-700" },
};

/**
 * The SQL text box with live suggestions (when `suggest` is on): while a word is typed, a list of matching columns,
 * tables, keywords and functions opens at the caret and the best match shows as grey shadow text after it.
 * ↑ / ↓ pick, Tab or Enter accept, Esc closes, Ctrl+Space opens it with nothing typed. Ctrl/⌘+Enter runs (`onRun`).
 */
export const SqlEditor = forwardRef<HTMLTextAreaElement, {
  value: string;
  onChange: (v: string) => void;
  onRun: () => void;
  suggest: boolean;
}>(function SqlEditor({ value, onChange, onRun, suggest }, ref) {
  const area = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => area.current!, []);
  const mirror = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const tables = useEditor((s) => s.data.tables);
  const schema: SchemaInfo = useMemo(
    () => ({ tables: tables.filter((t) => t.name.trim()).map((t) => ({ name: t.name, columns: allColumns(t).map((c) => ({ name: c.name, type: c.dataType })) })) }),
    [tables],
  );
  const [comp, setComp] = useState<Completion | null>(null);
  const [active, setActive] = useState(0);
  const [caret, setCaret] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const list = useRef<HTMLUListElement>(null);

  const open = suggest && !!comp;
  const item = open ? comp.items[Math.min(active, comp.items.length - 1)] : undefined;
  // The shadow only at the end of a line: in the middle it would cover the text after the caret.
  const atLineEnd = value[caret] === undefined || value[caret] === "\n";
  const ghost = open && atLineEnd ? ghostText(comp, item) : "";
  const tokens = useMemo(() => highlightSql(value, schema), [value, schema]);
  const colors = useRef<HTMLDivElement>(null);

  const refresh = (text: string, at: number, manual = false) => {
    setCaret(at);
    if (!suggest) { setComp(null); return; }
    const c = completeSql(text, at, schema, manual);
    // Nothing worth showing: the only match is exactly what is typed.
    setComp(c && !(c.items.length === 1 && c.items[0].insert.toLowerCase() === c.prefix.toLowerCase()) ? c : null);
    setActive(0);
  };
  const close = () => setComp(null);

  // Place the list under the caret (found with the marker in the mirror), and keep the mirror scrolled with the text.
  useLayoutEffect(() => {
    const a = area.current, m = mirror.current, k = marker.current;
    if (!a || !m) return;
    m.scrollTop = a.scrollTop;
    if (colors.current) colors.current.scrollTop = a.scrollTop;
    if (!open || !k) { setPos(null); return; }
    const lineH = parseFloat(getComputedStyle(a).lineHeight) || 18;
    const left = Math.max(0, Math.min(k.offsetLeft, a.clientWidth - 320));
    setPos({ left, top: k.offsetTop - a.scrollTop + lineH + 2 });
  }, [open, caret, value, comp]);

  useLayoutEffect(() => {
    list.current?.querySelector<HTMLElement>("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const accept = (i = active) => {
    const a = area.current;
    if (!a || !comp) return;
    const it = comp.items[i];
    if (!it) return;
    a.focus();
    a.setSelectionRange(comp.from, caret);
    // insertText keeps the browser's own undo (Ctrl+Z) working; fall back to setting the value.
    if (!document.execCommand?.("insertText", false, it.insert)) {
      const next = value.slice(0, comp.from) + it.insert + value.slice(caret);
      onChange(next);
      const at = comp.from + it.insert.length;
      requestAnimationFrame(() => a.setSelectionRange(at, at));
    }
    close();
  };

  return (
    <div className="relative rounded-md border border-slate-300 bg-slate-50 focus-within:border-blue-400 focus-within:bg-white">
      {/* The coloured text, under the (transparent) text of the textarea. A final newline needs a character after it to
          take its line, as in the textarea. */}
      <div ref={colors} aria-hidden="true" className={`${BOX} pointer-events-none absolute inset-0 overflow-hidden`}>
        {tokens.map((t, i) => (t.kind === "space" ? t.text : <span key={i} className={TOKEN_COLOR[t.kind]}>{t.text}</span>))}
        {value.endsWith("\n") && "\u200b"}
      </div>
      {/* Mirror: the text up to the caret (invisible), then the shadow and a caret marker. */}
      <div ref={mirror} aria-hidden="true" className={`${BOX} pointer-events-none absolute inset-0 overflow-hidden text-transparent`}>
        {value.slice(0, caret)}
        <span ref={marker} />
        {ghost && <span className="text-slate-400">{ghost}</span>}
      </div>
      <textarea
        ref={area}
        value={value}
        onChange={(e) => { onChange(e.target.value); refresh(e.target.value, e.target.selectionStart); }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); close(); onRun(); return; }
          if (e.ctrlKey && e.key === " ") { e.preventDefault(); if (suggest) refresh(value, e.currentTarget.selectionStart, true); return; }
          if (!open) return;
          const n = comp.items.length;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((x) => (x + 1) % n); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((x) => (x - 1 + n) % n); }
          else if (e.key === "Tab" || e.key === "Enter") { e.preventDefault(); accept(); }
          else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
        }}
        // Moving the caret without typing (click, arrows) closes the list.
        onClick={(e) => { setCaret(e.currentTarget.selectionStart); close(); }}
        onKeyUp={(e) => { if (["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"].includes(e.key)) { setCaret(e.currentTarget.selectionStart); close(); } }}
        onBlur={() => setTimeout(close, 120)}
        onScroll={(e) => {
          if (mirror.current) mirror.current.scrollTop = e.currentTarget.scrollTop;
          if (colors.current) colors.current.scrollTop = e.currentTarget.scrollTop;
        }}
        spellCheck={false}
        rows={8}
        aria-label="SQL"
        aria-autocomplete={suggest ? "list" : "none"}
        aria-expanded={open}
        placeholder={"SELECT * FROM customer;\n\nCtrl/⌘+Enter runs it (or only the selected text)."}
        // The text itself is transparent (the coloured layer shows through); the caret and the selection stay visible.
        className={`${BOX} relative block w-full resize-y overflow-y-auto bg-transparent text-transparent caret-slate-900 selection:bg-blue-200/70 placeholder:text-slate-400 focus:outline-none`}
      />
      {open && pos && (
        <ul
          ref={list}
          role="listbox"
          aria-label="Suggestions"
          style={{ left: pos.left, top: pos.top }}
          className="scroll-thin absolute z-30 max-h-56 w-80 max-w-[calc(100%-0.5rem)] overflow-y-auto rounded-md border border-slate-200 bg-white py-1 text-xs shadow-lg"
          onMouseDown={(e) => e.preventDefault()} // keep the focus in the text
        >
          {comp.items.map((it, i) => {
            const k = KIND_STYLE[it.kind];
            return (
              <li
                key={`${it.kind}:${it.label}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => accept(i)}
                className={`flex cursor-pointer items-center gap-2 px-2 py-1 ${i === active ? "bg-blue-50" : ""}`}
              >
                <span className={`w-7 shrink-0 rounded px-1 text-center text-[9px] font-bold uppercase ${k.cls}`}>{k.tag}</span>
                <span className="mono min-w-0 shrink-0 truncate text-slate-800" style={{ maxWidth: "70%" }}>{it.label}</span>
                {it.detail && <span className="mono ml-auto min-w-0 truncate text-right text-[10px] text-slate-400" title={it.detail}>{it.detail}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
});
