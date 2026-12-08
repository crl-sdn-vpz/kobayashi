import type { ActiveRoundState, BoardState, ClientMessage } from "@kobayashi/protocol";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { BoardSnapshot, ExportImage } from "../board/Whiteboard.tsx";
import type { AssembledAnswer } from "../speech/answer.ts";
import type { Voice } from "../speech/useVoice.ts";
import { strings } from "../strings.ts";
import { EndingCard, type PresenceState } from "./Round.tsx";
import { WorkPanel } from "./WorkPanel.tsx";

const Whiteboard = lazy(() => import("../board/Whiteboard.tsx"));
const s = strings.board;
/** The scene goes to the server this long after the drawing stops changing. */
const BOARD_SYNC_MS = 1000;
/** An image of the whole board goes with a sync at most this often (for the final review). */
const IMAGE_EVERY_MS = 15_000;

type Compose = (answer: AssembledAnswer) => ClientMessage;

interface BoardProps {
  active: ActiveRoundState;
  board: BoardState;
  receivedAt: number;
  voice: Voice;
  presence: PresenceState;
  ending: boolean;
  send: (message: ClientMessage) => void;
  setCompose: (compose: Compose | undefined) => void;
}

/** Names of the selected shapes, from their bound labels. */
function regionNames(scene: BoardSnapshot["scene"], selected: string[]): string[] {
  const ids = new Set(selected);
  const labels = new Map<string, string>();
  for (const e of scene)
    if (e.type === "text" && e.containerId && !e.isDeleted) labels.set(e.containerId, e.text);
  return scene
    .filter(
      (e) =>
        ids.has(e.id) &&
        !e.isDeleted &&
        ["rectangle", "ellipse", "diamond", "frame"].includes(e.type),
    )
    .map((e) => labels.get(e.id)?.trim() || `unlabelled ${e.type}`);
}

export function BoardMain({
  active,
  board,
  receivedAt,
  voice,
  presence,
  ending,
  send,
  setCompose,
}: BoardProps) {
  const snapshot = useRef<BoardSnapshot | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState<{ selected: string[] } | null>(null);
  const exportImage = useRef<ExportImage | null>(null);
  const regionImage = useRef<string | null>(null);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastVersion = useRef<number | null>(null);
  const lastImageAt = useRef(0);

  const sync = async () => {
    syncTimer.current = null;
    const scene = snapshot.current?.scene ?? [];
    let image: string | null = null;
    if (performance.now() - lastImageAt.current >= IMAGE_EVERY_MS) {
      lastImageAt.current = performance.now();
      image = (await exportImage.current?.(null)) ?? null;
    }
    send({ type: "board_update", scene: scene as never, image });
  };
  useEffect(() => () => clearTimeout(syncTimer.current ?? undefined), []);

  const checkpoint = (text: string, answer?: AssembledAnswer): ClientMessage => {
    const message: ClientMessage = {
      type: "board_checkpoint",
      text,
      alternatives: answer?.alternatives ?? [],
      speakingMs: answer?.speakingMs ?? 0,
      scene: (snapshot.current?.scene ?? []) as never,
      selection: pending?.selected ?? [],
      image: regionImage.current,
    };
    setPending(null);
    return message;
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: `checkpoint` reads the latest state each render
  useEffect(() => {
    setCompose(pending ? (answer) => checkpoint(answer.text, answer) : undefined);
    return () => setCompose(undefined);
  }, [pending]);

  const startCheckpoint = () => {
    const chosen = selected;
    setPending({ selected: chosen });
    regionImage.current = null;
    // Rendered now, while the candidate starts explaining, so it is ready when the answer is sent.
    exportImage.current?.(chosen.length ? chosen : null).then((png) => {
      regionImage.current = png;
    });
  };

  const since = ending
    ? board.sinceCheckpointMs
    : board.sinceCheckpointMs + (voice.now - receivedAt);
  const minutes = Math.floor(since / 60_000);
  const scene = snapshot.current?.scene ?? [];
  const names = regionNames(scene, selected);
  const problem = board.problem;

  return (
    <main className="board-round">
      <section className="board-pane">
        <div className="board-head">
          <div className="stack" style={{ gap: 4 }}>
            <h1>{problem?.title ?? s.noProblem}</h1>
            {problem && <span className="muted">{problem.statement}</span>}
            {problem && problem.requirements.length > 0 && (
              <span className="muted requirements">
                {s.agreed} {problem.requirements.join(" · ")}
              </span>
            )}
          </div>
          <span className="muted since">
            {board.checkpoints === 0
              ? strings.coding.noCheckpointYet(minutes)
              : strings.coding.sinceCheckpoint(minutes)}
          </span>
        </div>
        <div
          className="board-canvas"
          onPasteCapture={(e) => {
            const text = e.clipboardData.getData("text/plain");
            if (!ending && text)
              send({
                type: "paste",
                where: "board",
                chars: text.length,
                lines: text.split("\n").length,
              });
          }}
        >
          <Suspense fallback={<p className="muted editor-loading">{s.loading}</p>}>
            <Whiteboard
              initialScene={board.scene}
              readOnly={ending}
              onReady={(fn) => {
                exportImage.current = fn;
              }}
              onChange={(next) => {
                snapshot.current = next;
                setSelected((prev) =>
                  prev.length === next.selected.length &&
                  prev.every((id, i) => id === next.selected[i])
                    ? prev
                    : next.selected,
                );
                if (lastVersion.current === null) lastVersion.current = next.version;
                if (next.version === lastVersion.current || ending) return;
                lastVersion.current = next.version;
                if (syncTimer.current) clearTimeout(syncTimer.current);
                syncTimer.current = setTimeout(sync, BOARD_SYNC_MS);
              }}
            />
          </Suspense>
        </div>
        <div className="code-footer">
          {ending ? (
            <EndingCard active={active} send={send} />
          ) : pending ? (
            <>
              <span className="checkpoint-note" role="status">
                {s.explainNow(regionNames(scene, pending.selected))}
              </span>
              <div className="row" style={{ gap: 12 }}>
                <button type="button" className="btn" onClick={() => setPending(null)}>
                  {strings.coding.cancel}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    regionImage.current =
                      (await exportImage.current?.(
                        pending.selected.length ? pending.selected : null,
                      )) ?? null;
                    send(checkpoint(""));
                  }}
                >
                  {strings.coding.sendSilently}
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="muted">{names.length ? s.selected(names) : s.selectHint}</span>
              <button type="button" className="btn primary" onClick={startCheckpoint}>
                {selected.length ? s.checkpointRegion : s.checkpointAll}
              </button>
            </>
          )}
        </div>
      </section>

      <WorkPanel
        active={active}
        voice={voice}
        presence={presence}
        ending={ending}
        receivedAt={receivedAt}
        quietMs={board.quietMs}
        quietAfterMs={board.quietAfterMs}
        holdHint={s.hold}
      >
        <div className="stack" style={{ gap: 6 }}>
          <span className="label">{s.seesTitle}</span>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            {s.sees}
          </p>
        </div>
      </WorkPanel>
    </main>
  );
}
