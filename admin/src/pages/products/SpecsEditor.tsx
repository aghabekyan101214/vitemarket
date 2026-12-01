import { useState } from "react";
import type { SpecItem } from "@/api/types";
import { Button, cx, Input, Select, Textarea } from "@/components/ui";
import { languageName } from "@/lib/locale";
import { newRow, parseSpecs, specErrors, type SpecRow } from "@/lib/specs";

/** Ordered key:value rows (e.g. Material: Oak) shown as the product's specification table. */
export function SpecsEditor({
  rows,
  onChange,
  others,
  disabled,
}: {
  rows: SpecRow[];
  onChange: (rows: SpecRow[]) => void;
  /** Specs of the product's other translations, to copy from. */
  others: { locale: string; specs: SpecItem[] }[];
  disabled?: boolean;
}) {
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const errors = specErrors(rows);
  const set = (id: string, patch: Partial<SpecRow>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const move = (index: number, delta: number) => {
    const next = [...rows];
    const [row] = next.splice(index, 1);
    next.splice(index + delta, 0, row!);
    onChange(next);
  };
  const copyFrom = (locale: string, withValues: boolean) => {
    const source = others.find((o) => o.locale === locale);
    if (!source) return;
    const existing = new Set(rows.map((r) => r.name.trim().toLocaleLowerCase()).filter(Boolean));
    const added = source.specs.filter((s) => !existing.has(s.name.toLocaleLowerCase())).map((s) => newRow(s.name, withValues ? s.value : ""));
    onChange([...rows.filter((r) => r.name || r.value), ...added]);
  };
  const sources = others.filter((o) => o.specs.length);

  return (
    <div className="space-y-2">
      {rows.length ? (
        <div className="hidden grid-cols-[1fr_2fr_auto] gap-2 px-1 text-xs font-medium text-slate-500 sm:grid">
          <span>Name</span>
          <span>Value</span>
          <span className="w-28" />
        </div>
      ) : null}
      {rows.map((row, i) => {
        const error = errors.get(row.id);
        return (
          <div key={row.id}>
            <div className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
              <Input value={row.name} placeholder="e.g. Material" maxLength={100} disabled={disabled} onChange={(e) => set(row.id, { name: e.target.value })} aria-label={`Spec ${i + 1} name`} className={cx(error && "ring-red-300")} />
              <Input value={row.value} placeholder="e.g. Solid oak" maxLength={500} disabled={disabled} onChange={(e) => set(row.id, { value: e.target.value })} aria-label={`Spec ${i + 1} value`} className={cx(error && "ring-red-300")} />
              {!disabled ? (
                <div className="flex w-28 gap-1">
                  <Button size="sm" variant="ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move spec ${i + 1} up`}>▲</Button>
                  <Button size="sm" variant="ghost" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`Move spec ${i + 1} down`}>▼</Button>
                  <Button size="sm" variant="ghost" onClick={() => onChange(rows.filter((r) => r.id !== row.id))} aria-label={`Remove spec ${i + 1}`}>✕</Button>
                </div>
              ) : null}
            </div>
            {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : null}
          </div>
        );
      })}
      {!rows.length ? <p className="text-sm text-slate-500">No specifications yet.</p> : null}
      {!disabled ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button size="sm" onClick={() => onChange([...rows, newRow()])} disabled={rows.length >= 100}>Add row</Button>
          <Button size="sm" variant="ghost" onClick={() => setPasting((v) => !v)}>Paste a list</Button>
          {sources.length ? (
            <Select
              className="h-8 w-auto text-xs"
              value=""
              aria-label="Copy specs from another language"
              onChange={(e) => {
                const [locale, mode] = e.target.value.split("|");
                if (locale) copyFrom(locale, mode === "values");
              }}
            >
              <option value="">Copy from another language…</option>
              {sources.map((s) => (
                <optgroup key={s.locale} label={languageName(s.locale)}>
                  <option value={`${s.locale}|names`}>Names only ({s.specs.length}), to translate</option>
                  <option value={`${s.locale}|values`}>Names and values</option>
                </optgroup>
              ))}
            </Select>
          ) : null}
        </div>
      ) : null}
      {pasting ? (
        <div className="space-y-2 rounded-md bg-slate-50 p-3 ring-1 ring-slate-200">
          <Textarea rows={4} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={"Material: Solid oak\nWidth: 78 cm\n(or two columns copied from a spreadsheet)"} className="font-mono text-xs" />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setPasting(false)}>Cancel</Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!parseSpecs(pasted).length}
              onClick={() => {
                onChange([...rows.filter((r) => r.name || r.value), ...parseSpecs(pasted).map((s) => newRow(s.name, s.value))]);
                setPasted("");
                setPasting(false);
              }}
            >
              Add {parseSpecs(pasted).length || ""} rows
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
