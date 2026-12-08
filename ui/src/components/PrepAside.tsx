import type { ClientMessage, CurrentSession } from "@kobayashi/protocol";
import { strings } from "../strings.ts";

const s = strings.prep;

interface PrepAsideProps {
  current: CurrentSession;
  /** Index of the next round to run, or -1. */
  nextIndex: number;
  busy: boolean;
  startWith: (round: number, message: ClientMessage) => void;
}

/** The plan's aside once it is accepted: tips and resources before the next round, and a retry. */
export function PrepAside({ current, nextIndex, busy, startWith }: PrepAsideProps) {
  const next = nextIndex >= 0 ? current.rounds[nextIndex] : undefined;
  const prep = next?.prep ?? null;
  // The latest rejected round can be retried with a new problem.
  const rejected = current.rounds.findLast((r) => r.verdict?.verdict === "REJECTED");
  const resources = [
    ...(prep?.resources ?? []),
    ...current.resources.map((name) => ({ title: name, detail: s.upload, url: undefined })),
  ];
  return (
    <aside>
      {next && (
        <div className="card">
          <span className="label primary">{s.before(next.round)}</span>
          {prep ? (
            <>
              {prep.note && <p style={{ margin: 0 }}>{prep.note}</p>}
              <ul className="advice">
                {prep.tips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              {s.waiting}
            </p>
          )}
        </div>
      )}
      {resources.length > 0 && (
        <div className="card plain">
          <span className="label">{s.resources}</span>
          <ul className="resource-list">
            {resources.map((r) => (
              <li key={`${r.title}-${r.url ?? ""}`}>
                {r.url ? (
                  <a href={r.url} target="_blank" rel="noreferrer noopener">
                    {r.title}
                  </a>
                ) : (
                  <span>{r.title}</span>
                )}
                {r.detail && <span className="detail"> · {r.detail}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {rejected && !busy && (
        <button
          type="button"
          className="link-button"
          onClick={() =>
            startWith(rejected.round, {
              type: "practise_again",
              sessionId: current.session.id,
              questions: "new",
              round: rejected.round,
            })
          }
        >
          {s.retry(rejected.round)}
        </button>
      )}
    </aside>
  );
}
