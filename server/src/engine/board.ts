import type { BoardElement } from "@kobayashi/protocol";

const SHAPES = new Set(["rectangle", "ellipse", "diamond", "frame"]);
/** Free text this close to a shape (in canvas units) is described as a note near it. */
const NEAR = 200;

const quote = (text: string) => `"${text.replace(/\s+/g, " ").trim()}"`;

/**
 * The board as text the interviewer can read: boxes by label, connections between them, notes and
 * sketches. Positions are left out on purpose, so moving a box is not a change. Lines are sorted,
 * so the text of two versions diffs cleanly.
 */
export function describeBoard(scene: BoardElement[], only?: ReadonlySet<string>): string {
  const live = scene.filter((e) => !e.isDeleted);
  const byId = new Map(live.map((e) => [e.id, e]));
  const labelOf = new Map<string, string>();
  for (const e of live) {
    if (e.type === "text" && e.containerId && typeof e.text === "string" && e.text.trim()) {
      labelOf.set(e.containerId, e.text);
    }
  }
  const shapeName = (id: string | null | undefined): string => {
    const shape = id ? byId.get(id) : undefined;
    if (!shape) return "(nothing)";
    const label = labelOf.get(shape.id);
    return label ? quote(label) : `(unlabelled ${shape.type})`;
  };
  // With a selection, describe the selected elements and the connections that touch them.
  const included = (e: BoardElement): boolean => {
    if (!only) return true;
    if (only.has(e.id)) return true;
    if (e.type === "arrow" || e.type === "line") {
      return only.has(e.startBinding?.elementId ?? "") || only.has(e.endBinding?.elementId ?? "");
    }
    return false;
  };

  const shapes = live.filter((e) => SHAPES.has(e.type) && included(e));
  const boxes = shapes.map((s) => `- ${shapeName(s.id)} (${s.type})`).sort();

  const connections = live
    .filter((e) => (e.type === "arrow" || e.type === "line") && included(e))
    .map((e) => {
      const from = e.startBinding?.elementId;
      const to = e.endBinding?.elementId;
      const label = labelOf.get(e.id);
      const link = e.type === "arrow" ? "→" : "—";
      const ends =
        from || to ? `${shapeName(from)} ${link} ${shapeName(to)}` : `unattached ${e.type}`;
      return `- ${ends}${label ? ` ${quote(label)}` : ""}`;
    })
    .sort();

  const center = (e: BoardElement) => ({ x: e.x + e.width / 2, y: e.y + e.height / 2 });
  const notes = live
    .filter((e) => e.type === "text" && !e.containerId && typeof e.text === "string" && included(e))
    .map((e) => {
      const c = center(e);
      let nearest: { name: string; d: number } | null = null;
      for (const s of live.filter((x) => SHAPES.has(x.type))) {
        const sc = center(s);
        const d = Math.hypot(sc.x - c.x, sc.y - c.y) - Math.max(s.width, s.height) / 2;
        if (d <= NEAR && (!nearest || d < nearest.d)) nearest = { name: shapeName(s.id), d };
      }
      return `- ${quote(e.text ?? "")}${nearest ? ` near ${nearest.name}` : ""}`;
    })
    .sort();

  const sketches = live.filter((e) => e.type === "freedraw" && included(e)).length;

  const parts: string[] = [];
  if (boxes.length) parts.push(`Boxes (${boxes.length}):`, ...boxes);
  if (connections.length) parts.push(`Connections (${connections.length}):`, ...connections);
  if (notes.length) parts.push(`Notes (${notes.length}):`, ...notes);
  if (sketches) parts.push(`Freehand sketches: ${sketches}`);
  return parts.length ? parts.join("\n") : "(empty board)";
}

/** Short names of the selected shapes, for the page and the transcript. */
export function regionLabels(scene: BoardElement[], selected: ReadonlySet<string>): string[] {
  const live = scene.filter((e) => !e.isDeleted);
  const labels = new Map<string, string>();
  for (const e of live)
    if (e.type === "text" && e.containerId && e.text) labels.set(e.containerId, e.text.trim());
  return live
    .filter((e) => selected.has(e.id) && SHAPES.has(e.type))
    .map((e) => labels.get(e.id) ?? `unlabelled ${e.type}`);
}
