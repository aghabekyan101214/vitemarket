/** Helpers for a product's key:value specification rows. */
import type { SpecItem } from "@/api/types";

/** Editor row: a stable id for React keys plus the two fields. */
export interface SpecRow extends SpecItem {
  id: string;
}

let counter = 0;
export function newRow(name = "", value = ""): SpecRow {
  counter += 1;
  return { id: `spec-${counter}`, name, value };
}

export function toRows(specs: readonly SpecItem[]): SpecRow[] {
  return specs.map((s) => newRow(s.name, s.value));
}

/** Rows to send: trimmed, empty rows dropped. */
export function toSpecs(rows: readonly SpecRow[]): SpecItem[] {
  return rows
    .map((r) => ({ name: r.name.trim(), value: r.value.trim() }))
    .filter((r) => r.name || r.value);
}

/**
 * Pasted text → specs. One pair per line, separated by a tab (spreadsheet columns),
 * a colon, or " = ". Lines without a separator are skipped.
 */
export function parseSpecs(text: string): SpecItem[] {
  const out: SpecItem[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([^\t:=]+?)\s*(?:\t|:|\s=\s|=)\s*(.+?)\s*$/);
    if (match?.[1] && match[2]) out.push({ name: match[1], value: match[2] });
  }
  return out;
}

/** Problems the API would reject, per row id (empty name/value, duplicate names). */
export function specErrors(rows: readonly SpecRow[]): Map<string, string> {
  const errors = new Map<string, string>();
  const seen = new Map<string, string>();
  for (const row of rows) {
    const name = row.name.trim();
    const value = row.value.trim();
    if (!name && !value) continue;
    if (!name) errors.set(row.id, "Name is required");
    else if (!value) errors.set(row.id, "Value is required");
    else if (name.length > 100) errors.set(row.id, "Name is too long (100 max)");
    else if (value.length > 500) errors.set(row.id, "Value is too long (500 max)");
    const key = name.toLocaleLowerCase();
    if (name && seen.has(key)) errors.set(row.id, `"${name}" is listed twice`);
    if (name) seen.set(key, row.id);
  }
  return errors;
}
