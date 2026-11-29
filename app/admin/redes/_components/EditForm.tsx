"use client";

import { useState, useTransition } from "react";
import { updatePost, type ActionResult } from "@/lib/social/actions";
import { MAX_CAPTION, MAX_HASHTAGS, countHashtags } from "@/lib/social/validate";
import { btnGhost, fieldCls } from "./ui";

export function EditForm({ id, caption, scheduledLocal }: { id: string; caption: string; scheduledLocal: string }) {
  const [text, setText] = useState(caption);
  const [when, setWhen] = useState(scheduledLocal);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const tags = countHashtags(text);
  const overText = text.length > MAX_CAPTION;
  const overTags = tags > MAX_HASHTAGS;
  const dirty = text !== caption || when !== scheduledLocal;

  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium">
        Texto de la publicación
        <textarea className={fieldCls} rows={9} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <p className="flex justify-between text-sm" aria-live="polite">
        <span className={overText ? "font-bold text-red-600 dark:text-red-400" : "text-zinc-600 dark:text-zinc-400"}>{text.length} / {MAX_CAPTION} caracteres</span>
        <span className={overTags ? "font-bold text-red-600 dark:text-red-400" : "text-zinc-600 dark:text-zinc-400"}>{tags} / {MAX_HASHTAGS} hashtags</span>
      </p>
      <label className="block text-sm font-medium">
        Fecha y hora (Caracas)
        <input type="datetime-local" className={fieldCls} value={when} onChange={(e) => setWhen(e.target.value)} />
      </label>
      {result && (
        <p role="status" className={`rounded-2xl p-3 font-medium ${result.ok ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300" : "bg-red-500/15 text-red-800 dark:text-red-300"}`}>{result.msg}</p>
      )}
      <button
        className={btnGhost}
        disabled={pending || !dirty || overText || overTags || !when}
        onClick={() => start(async () => setResult(await updatePost(id, { caption: text, scheduledLocal: when }).catch(() => ({ ok: false, msg: "No se pudo guardar." }))))}
      >
        {pending ? "Guardando…" : "Guardar cambios"}
      </button>
    </div>
  );
}
