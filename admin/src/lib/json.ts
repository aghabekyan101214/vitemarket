/** Parse a JSON object typed into a textarea; returns an error message instead of throwing. */
export function parseJsonObject(text: string): { value: Record<string, unknown> } | { error: string } {
  if (!text.trim()) return { value: {} };
  try {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "Must be a JSON object: { … }" };
    return { value: value as Record<string, unknown> };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Invalid JSON" };
  }
}

export function prettyJson(value: unknown): string {
  return value && typeof value === "object" && Object.keys(value).length ? JSON.stringify(value, null, 2) : "";
}
