import { briefingSchema, type ClientMessage } from "@kobayashi/protocol";
import { useState } from "react";
import { Kobi } from "../components/Kobi.tsx";
import { Overprint } from "../components/Overprint.tsx";
import { Segmented } from "../components/Segmented.tsx";
import { strings } from "../strings.ts";

const s = strings.warmup;
const MAX_TOPICS = 3;

/** One round, fifteen minutes: pick a topic and go. Claude plans one short round, with no research. */
export function WarmupView({
  send,
  onBack,
}: {
  send: (message: ClientMessage) => void;
  onBack: () => void;
}) {
  const [topics, setTopics] = useState<string[]>([]);
  const [custom, setCustom] = useState("");
  const [role, setRole] = useState("");
  const [seniority, setSeniority] = useState<string>("Mid");
  const toggle = (topic: string) =>
    setTopics(
      topics.includes(topic)
        ? topics.filter((t) => t !== topic)
        : [...topics, topic].slice(-MAX_TOPICS),
    );
  const all = custom.trim() ? [...topics, custom.trim()].slice(-MAX_TOPICS) : topics;
  const briefing = briefingSchema.safeParse({
    role: role.trim() || s.defaultRole,
    seniority: seniority.toLowerCase(),
    topics: all,
    pace: "relaxed",
    warmup: true,
  });

  return (
    <main className="brief warmup">
      <div className="brief-head">
        <button type="button" className="link-button" onClick={onBack}>
          {strings.briefing.back}
        </button>
        <Overprint>{s.title}</Overprint>
        <p className="lead">{s.lead}</p>
      </div>
      <form
        className="brief-side"
        style={{ maxWidth: 820 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (briefing.success) send({ type: "briefing_submit", briefing: briefing.data });
        }}
      >
        <fieldset className="brief-block">
          <legend className="ink-legend">{s.pick}</legend>
          <div className="chips">
            {s.topics.map((topic) => (
              <button
                key={topic}
                type="button"
                className={topics.includes(topic) ? "chip" : "chip suggested"}
                aria-pressed={topics.includes(topic)}
                onClick={() => toggle(topic)}
              >
                {topic}
              </button>
            ))}
            <input
              className="chip-input"
              aria-label={s.custom}
              placeholder={s.custom}
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
          </div>
          <span className="muted small-print">{s.pickHelp}</span>
        </fieldset>
        <div className="underline-fields">
          <label>
            {s.role}
            <input
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder={s.defaultRole}
            />
          </label>
        </div>
        <Segmented
          name="seniority"
          legend={strings.briefing.seniority.replace(/^③ /, "")}
          options={strings.briefing.seniorities}
          value={seniority}
          onChange={setSeniority}
        />
        <div className="row" style={{ gap: 22 }}>
          <button type="submit" className="btn primary" disabled={!briefing.success}>
            {s.submit}
          </button>
          <span className="muted small-print">{s.note}</span>
        </div>
      </form>
      <div className="brief-kobi" aria-hidden="true">
        <Kobi mood={all.length ? "happy" : "idle"} size={100} />
        <span className="hand">{all.length ? s.kobiReady : s.kobiWaiting}</span>
      </div>
    </main>
  );
}
