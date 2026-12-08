type Op = { kind: " " | "-" | "+"; line: string };

/** Above this many cells the middle of the diff is shown as replaced, not aligned line by line. */
const MAX_CELLS = 4_000_000;

const splitLines = (text: string): string[] => (text === "" ? [] : text.split("\n"));

/**
 * A unified diff (`@@ -a,b +c,d @@` hunks) of two texts by line, with `context` unchanged lines
 * around each change. Returns an empty string when the texts have the same lines.
 */
export function lineDiff(before: string, after: string, context = 2): string {
  const ops = diffOps(splitLines(before), splitLines(after));
  const changed = ops.flatMap((op, i) => (op.kind === " " ? [] : [i]));
  if (changed.length === 0) return "";

  const hunks: [number, number][] = [];
  for (const i of changed) {
    const start = Math.max(0, i - context);
    const end = Math.min(ops.length, i + context + 1);
    const last = hunks.at(-1);
    if (last && start <= last[1]) last[1] = end;
    else hunks.push([start, end]);
  }

  const out: string[] = [];
  for (const [start, end] of hunks) {
    let oldLine = 1;
    let newLine = 1;
    for (const op of ops.slice(0, start)) {
      if (op.kind !== "+") oldLine += 1;
      if (op.kind !== "-") newLine += 1;
    }
    const body = ops.slice(start, end);
    const oldLen = body.filter((op) => op.kind !== "+").length;
    const newLen = body.filter((op) => op.kind !== "-").length;
    out.push(
      `@@ -${oldLen ? oldLine : oldLine - 1},${oldLen} +${newLen ? newLine : newLine - 1},${newLen} @@`,
    );
    for (const op of body) out.push(`${op.kind}${op.line}`);
  }
  return out.join("\n");
}

function diffOps(a: string[], b: string[]): Op[] {
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  )
    suffix += 1;
  const same = (lines: string[]): Op[] => lines.map((line) => ({ kind: " ", line }));
  const midA = a.slice(prefix, a.length - suffix);
  const midB = b.slice(prefix, b.length - suffix);
  return [
    ...same(a.slice(0, prefix)),
    ...alignMiddle(midA, midB),
    ...same(a.slice(a.length - suffix)),
  ];
}

/** Longest-common-subsequence alignment of the lines that differ. */
function alignMiddle(a: string[], b: string[]): Op[] {
  const n = a.length;
  const m = b.length;
  if ((n + 1) * (m + 1) > MAX_CELLS) {
    return [
      ...a.map((line): Op => ({ kind: "-", line })),
      ...b.map((line): Op => ({ kind: "+", line })),
    ];
  }
  // lcs[i * (m + 1) + j]: length of the LCS of a[i..] and b[j..].
  const lcs = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lcs[i * (m + 1) + j] =
        a[i] === b[j]
          ? (lcs[(i + 1) * (m + 1) + j + 1] ?? 0) + 1
          : Math.max(lcs[(i + 1) * (m + 1) + j] ?? 0, lcs[i * (m + 1) + j + 1] ?? 0);
    }
  }
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ kind: " ", line: a[i] as string });
      i += 1;
      j += 1;
    } else if ((lcs[(i + 1) * (m + 1) + j] ?? 0) >= (lcs[i * (m + 1) + j + 1] ?? 0)) {
      ops.push({ kind: "-", line: a[i] as string });
      i += 1;
    } else {
      ops.push({ kind: "+", line: b[j] as string });
      j += 1;
    }
  }
  for (; i < n; i += 1) ops.push({ kind: "-", line: a[i] as string });
  for (; j < m; j += 1) ops.push({ kind: "+", line: b[j] as string });
  return ops;
}
