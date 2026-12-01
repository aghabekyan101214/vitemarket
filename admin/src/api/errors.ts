/** Backend errors are RFC 9457 problem details with a stable `code` (see backend core/errors.py). */

export interface FieldError {
  loc: (string | number)[];
  msg: string;
  type?: string;
}

export interface Problem {
  status: number;
  title?: string;
  detail?: string;
  code?: string;
  errors?: FieldError[];
  [extra: string]: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(describeProblem(problem));
    this.name = "ApiError";
    this.status = problem.status;
    this.code = problem.code ?? "error";
    this.problem = problem;
  }
}

function fieldPath(loc: FieldError["loc"]): string {
  // ["body", "translations", "de", "name"] → "translations.de.name"
  const parts = loc[0] === "body" || loc[0] === "query" || loc[0] === "path" ? loc.slice(1) : loc;
  return parts.join(".");
}

/** One human-readable line: the detail plus the first field errors of a 422. */
export function describeProblem(problem: Problem): string {
  const base = problem.detail ?? problem.title ?? `Request failed (${problem.status})`;
  const fields = (problem.errors ?? [])
    .slice(0, 3)
    .map((e) => `${fieldPath(e.loc) || "request"}: ${e.msg}`);
  const related = ["websites", "skus"]
    .map((key) => problem[key])
    .find((value): value is string[] => Array.isArray(value) && value.length > 0);
  const extra = related ? ` (${related.join(", ")})` : "";
  return fields.length ? `${base} ${fields.join("; ")}` : `${base}${extra}`;
}

export function toProblem(status: number, body: unknown): Problem {
  if (body && typeof body === "object" && !Array.isArray(body)) {
    return { status, ...(body as Record<string, unknown>) } as Problem;
  }
  return { status, title: status === 0 ? "Network error" : `Request failed (${status})` };
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return String(err);
}
