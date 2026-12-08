import type { SessionSummary } from "@kobayashi/protocol";
import { LOCALE } from "./strings.ts";

/** One stub on the home page: every session for one job, newest first. */
export interface Stub {
  latest: SessionSummary;
  /** Every session folded into this stub, newest first; more than one means retries. */
  members: SessionSummary[];
  open: boolean;
  archived: boolean;
}

/** Sessions for the same company, role and level are tries at the same job. */
const jobKey = (s: SessionSummary) =>
  [s.company ?? "", s.role, s.seniority].map((part) => part.trim().toLowerCase()).join("|");

/**
 * Folds every try at one job (practice copies and fresh starts alike) into one stub, so eight
 * tries show as one stub (×8). `sessions` is newest first, as the server sends it; stubs keep
 * that order.
 */
export function toStubs(sessions: SessionSummary[]): Stub[] {
  const groups = new Map<string, SessionSummary[]>();
  for (const s of sessions) groups.set(jobKey(s), [...(groups.get(jobKey(s)) ?? []), s]);
  return [...groups.values()].map((members) => {
    const latest = members[0] as SessionSummary;
    return { latest, members, open: latest.status !== "complete", archived: latest.archived };
  });
}

export const stubTitle = (s: SessionSummary) => s.company ?? s.role;

/** Whether a stub matches the search box: company, role or seniority, any case. */
export const matches = (stub: Stub, query: string) =>
  `${stub.latest.company ?? ""} ${stub.latest.role} ${stub.latest.seniority}`
    .toLowerCase()
    .includes(query.trim().toLowerCase());

const DAY_MS = 86_400_000;

/** "TODAY", "YESTERDAY", a weekday within the week, else "NOV 28". */
export function dayLabel(iso: string, now: Date): string {
  const day = new Date(iso);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(day)) / DAY_MS);
  if (days <= 0) return "TODAY";
  if (days === 1) return "YESTERDAY";
  if (days < 7) return day.toLocaleDateString(LOCALE, { weekday: "short" }).toUpperCase();
  return day.toLocaleDateString(LOCALE, { month: "short", day: "numeric" }).toUpperCase();
}
