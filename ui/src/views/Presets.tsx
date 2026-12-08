import { type ClientMessage, PACES, type Pace, type PresetSummary } from "@kobayashi/protocol";
import { useState } from "react";
import { Kobi } from "../components/Kobi.tsx";
import { Overprint } from "../components/Overprint.tsx";
import { minutesTotal } from "../format.ts";
import { strings } from "../strings.ts";

const s = strings.presets;

/** Loops someone designed ahead: pick one, and Kobi follows its script (docs/adr/0005). */
export function PresetsView({
  presets,
  send,
  onBack,
}: {
  presets: PresetSummary[];
  send: (message: ClientMessage) => void;
  onBack: () => void;
}) {
  const tags = [...new Set(presets.flatMap((p) => p.tags))];
  const [tag, setTag] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(presets[0]?.id ?? null);
  const [company, setCompany] = useState("");
  const [pace, setPace] = useState<Pace>("relaxed");
  const shown = presets.filter(
    (p) =>
      (tag === null || p.tags.includes(tag)) &&
      `${p.title} ${p.summary} ${p.role} ${p.tags.join(" ")}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const preset = presets.find((p) => p.id === picked) ?? null;

  return (
    <main className="brief presets">
      <div className="brief-head">
        <button type="button" className="link-button" onClick={onBack}>
          {strings.briefing.back}
        </button>
        <Overprint>{s.title}</Overprint>
        <p className="lead">{s.lead}</p>
      </div>
      <div className="presets-tools">
        <fieldset className="chips presets-filter">
          <legend className="visually-hidden">{s.filter}</legend>
          {[null, ...tags].map((t) => (
            <button
              key={t ?? "all"}
              type="button"
              className={tag === t ? "chip" : "chip suggested"}
              aria-pressed={tag === t}
              onClick={() => setTag(t)}
            >
              {t ?? s.all}
            </button>
          ))}
        </fieldset>
        <input
          className="search"
          type="search"
          aria-label={s.search}
          placeholder={s.search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="presets-grid">
        <ol className="contents">
          {shown.length === 0 && <li className="muted">{s.none}</li>}
          {shown.map((p, i) => (
            <li key={p.id} className="deal" style={{ animationDelay: `${0.05 + i * 0.07}s` }}>
              <button type="button" aria-pressed={p.id === picked} onClick={() => setPicked(p.id)}>
                <span className="contents-n">{String(i + 1).padStart(2, "0")}</span>
                <span className="contents-what">
                  <b>{p.title}</b>
                  <span>
                    {p.role} · {p.seniority} · {s.rounds(p.rounds.length)} ·{" "}
                    {minutesTotal(p.rounds.reduce((sum, r) => sum + r.minutes, 0))}
                  </span>
                </span>
                <span className="contents-by">{s.by(p.author)}</span>
              </button>
            </li>
          ))}
        </ol>
        {preset && (
          <form
            key={preset.id}
            className="preview paper deal"
            onSubmit={(e) => {
              e.preventDefault();
              send({
                type: "preset_use",
                presetId: preset.id,
                pace,
                ...(company.trim() ? { company: company.trim() } : {}),
              });
            }}
          >
            <span className="ways-title">{s.preview}</span>
            <b className="ink-title">{preset.title}</b>
            <span className="small-print">{s.byLine(preset.author)}</span>
            <p>{preset.summary}</p>
            <ol className="preview-rounds">
              {preset.rounds.map((r) => (
                <li key={r.title}>
                  {r.title} · {r.minutes} min
                  {r.scripted > 0 && <span className="muted"> · {s.scripted(r.scripted)}</span>}
                </li>
              ))}
            </ol>
            <span className="small-print">{s.scriptNote}</span>
            <div className="underline-fields">
              <label>
                {s.company}
                <input value={company} onChange={(e) => setCompany(e.target.value)} />
              </label>
            </div>
            <div className="ticks" role="radiogroup" aria-label={strings.briefing.pace}>
              {PACES.map((option) => (
                <label key={option}>
                  <input
                    type="radio"
                    name="preset-pace"
                    checked={pace === option}
                    onChange={() => setPace(option)}
                  />
                  <span className="tick" aria-hidden="true">
                    {pace === option ? "☒" : "☐"}
                  </span>
                  <span>{strings.briefing.paces[option][0]}</span>
                </label>
              ))}
            </div>
            <button type="submit" className="btn primary">
              {s.use}
            </button>
          </form>
        )}
      </div>
      <div className="brief-kobi" aria-hidden="true">
        <Kobi mood="idle" size={100} />
        <span className="hand">{s.kobi}</span>
      </div>
    </main>
  );
}
