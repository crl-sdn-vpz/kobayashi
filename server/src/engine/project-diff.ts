import { lineDiff } from "./line-diff.ts";

/**
 * A diff of a whole project, file by file (sorted by path): a `--- path` header before each
 * changed, new or deleted file. Empty when nothing changed.
 */
export function projectDiff(before: Map<string, string>, after: Map<string, string>): string {
  const paths = [...new Set([...before.keys(), ...after.keys()])].sort();
  const parts: string[] = [];
  for (const path of paths) {
    const old = before.get(path);
    const now = after.get(path);
    if (old === now) continue;
    const label = old === undefined ? " (new file)" : now === undefined ? " (deleted)" : "";
    const diff = lineDiff(old ?? "", now ?? "");
    if (diff) parts.push(`--- ${path}${label}\n${diff}`);
    else if (label) parts.push(`--- ${path}${label}`);
  }
  return parts.join("\n");
}
