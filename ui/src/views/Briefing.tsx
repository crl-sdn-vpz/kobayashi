import {
  RESOURCE_EXTENSIONS,
  RESOURCE_MAX_BYTES,
  RESOURCE_MAX_FILES,
  type AppState,
  type Briefing,
  briefingSchema,
  type ClientMessage,
  PACES,
  type Pace,
  type SessionSummary,
} from "@kobayashi/protocol";
import { type FormEvent, useState } from "react";
import { PractiseAgain } from "../components/PractiseAgain.tsx";
import { strings } from "../strings.ts";

const sessionName = (session: SessionSummary) =>
  `${session.company ? `${session.company} · ` : ""}${session.role}`;

const s = strings.briefing;

interface BriefingProps {
  state: AppState | null;
  send: (message: ClientMessage) => void;
}

interface Upload {
  name: string;
  data: string;
}

/** A file name the server accepts: letters, digits and a few separators, starting with a letter. */
const safeName = (name: string) =>
  name
    .replace(/[^A-Za-z0-9 ._()-]+/g, "-")
    .replace(/^[^A-Za-z0-9]+/, "")
    .slice(-100);

async function toUpload(file: File): Promise<Upload> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { name: safeName(file.name), data: btoa(binary) };
}

const lines = (text: string) =>
  text
    .split("\n")
    .map((l) => l.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean);

export function BriefingView({ state, send }: BriefingProps) {
  const [role, setRole] = useState("");
  const [seniority, setSeniority] = useState("Senior");
  const [jd, setJd] = useState("");
  const [company, setCompany] = useState("");
  const [known, setKnown] = useState("");
  const [links, setLinks] = useState<string[]>([]);
  const [pace, setPace] = useState<Pace>("relaxed");
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [fileErrors, setFileErrors] = useState<string[]>([]);

  const attach = async (files: FileList | null) => {
    const problems: string[] = [];
    const added: Upload[] = [];
    for (const file of Array.from(files ?? [])) {
      if (!RESOURCE_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext)))
        problems.push(s.fileType(file.name));
      else if (file.size > RESOURCE_MAX_BYTES) problems.push(s.fileTooBig(file.name));
      else added.push(await toUpload(file));
    }
    const next = [...uploads, ...added.filter((a) => !uploads.some((u) => u.name === a.name))];
    if (next.length > RESOURCE_MAX_FILES) problems.push(s.tooManyFiles);
    setUploads(next.slice(0, RESOURCE_MAX_FILES));
    setFileErrors(problems);
  };
  const [errors, setErrors] = useState<string[]>([]);
  // Starting over from a saved session: its id, plus the briefing fields the form does not show.
  const [copy, setCopy] = useState<{ from: SessionSummary; extra: Partial<Briefing> } | null>(null);

  const startOver = (session: SessionSummary) => {
    const b = session.briefing;
    if (!b) return;
    setRole(b.role);
    const level = s.seniorities.find((l) => l.toLowerCase() === b.seniority.toLowerCase());
    setSeniority(level ?? "Senior");
    setJd(b.jobDescription ?? (b.topics ?? []).join("\n"));
    setCompany(b.company ?? "");
    setKnown((b.knownQuestions ?? []).join("\n"));
    setLinks((b.links ?? []).map((l) => l.url));
    setPace(b.pace ?? "relaxed");
    setErrors([]);
    setCopy({ from: session, extra: b.notes ? { notes: b.notes } : {} });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const draft: Briefing = {
      role: role.trim(),
      seniority: seniority.toLowerCase(),
      pace,
      ...copy?.extra,
      ...(jd.trim() ? { jobDescription: jd.trim() } : {}),
      ...(company.trim() ? { company: company.trim() } : {}),
      ...(lines(known).length ? { knownQuestions: lines(known) } : {}),
      ...(links.some((l) => l.trim())
        ? { links: links.filter((l) => l.trim()).map((url) => ({ url: url.trim() })) }
        : {}),
    };
    const parsed = briefingSchema.safeParse(draft);
    if (!parsed.success) {
      setErrors(
        parsed.error.issues.map((i) =>
          i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message,
        ),
      );
      return;
    }
    setErrors([]);
    send({
      type: "briefing_submit",
      briefing: parsed.data,
      ...(copy ? { copiedFrom: copy.from.id } : {}),
      ...(uploads.length ? { resources: uploads } : {}),
    });
  };

  return (
    <main className="page">
      <section>
        <div className="stack">
          <span className="label primary">{s.eyebrow}</span>
          <h1>{s.title}</h1>
          <p className="lead">{s.lead}</p>
        </div>
        {copy && (
          <div className="copy-note" role="status">
            <span>{s.copyNote(sessionName(copy.from))}</span>
            <button type="button" className="btn small" onClick={() => setCopy(null)}>
              {s.copyCancel}
            </button>
          </div>
        )}
        <form className="stack" style={{ gap: 28 }} onSubmit={submit} noValidate>
          <div className="split">
            <div className="field">
              <label htmlFor="role">{s.role}</label>
              <input
                id="role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Backend Engineer"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="seniority">{s.seniority}</label>
              <select
                id="seniority"
                value={seniority}
                onChange={(e) => setSeniority(e.target.value)}
              >
                {s.seniorities.map((level) => (
                  <option key={level}>{level}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="jd">{s.jd}</label>
            <textarea
              id="jd"
              rows={7}
              value={jd}
              onChange={(e) => setJd(e.target.value)}
              placeholder={s.jdPlaceholder}
            />
          </div>
          <fieldset>
            <legend className="legend">
              {s.context} <span className="muted">{s.optional}</span>
            </legend>
            <div className="field small">
              <label htmlFor="company">{s.company}</label>
              <input id="company" value={company} onChange={(e) => setCompany(e.target.value)} />
            </div>
            <div className="field small">
              <label htmlFor="known">{s.known}</label>
              <textarea
                id="known"
                rows={3}
                value={known}
                onChange={(e) => setKnown(e.target.value)}
              />
            </div>
            <div className="field small">
              <span className="label">{s.links}</span>
              {links.map((link, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity besides their position
                <div className="row" key={i}>
                  <input
                    aria-label={`${s.links} ${i + 1}`}
                    type="url"
                    value={link}
                    onChange={(e) => setLinks(links.map((l, j) => (j === i ? e.target.value : l)))}
                    placeholder="https://"
                    style={{
                      flex: 1,
                      minHeight: 44,
                      padding: "0 12px",
                      borderRadius: 8,
                      border: "1px solid var(--rule)",
                      background: "var(--panel)",
                    }}
                  />
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => setLinks(links.filter((_, j) => j !== i))}
                  >
                    {s.removeLink}
                  </button>
                </div>
              ))}
              <div>
                <button type="button" className="btn" onClick={() => setLinks([...links, ""])}>
                  {s.addLink}
                </button>
              </div>
            </div>
            <div className="field small">
              <span className="label">{s.resources}</span>
              {uploads.map((u) => (
                <div className="row" key={u.name}>
                  <span style={{ flex: 1 }}>{u.name}</span>
                  <button
                    type="button"
                    className="btn small"
                    aria-label={s.removeFile(u.name)}
                    onClick={() => setUploads(uploads.filter((x) => x.name !== u.name))}
                  >
                    ×
                  </button>
                </div>
              ))}
              {uploads.length < RESOURCE_MAX_FILES && (
                <div>
                  <label className="btn">
                    {s.attach}
                    <input
                      type="file"
                      multiple
                      accept={RESOURCE_EXTENSIONS.join(",")}
                      style={{ display: "none" }}
                      onChange={(e) => {
                        attach(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              )}
              {fileErrors.length > 0 && (
                <ul className="errors" role="alert">
                  {fileErrors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              )}
              <span className="muted" style={{ fontSize: 13 }}>
                {s.resourcesNote}
              </span>
            </div>
          </fieldset>
          <fieldset>
            <legend className="legend">{s.pace}</legend>
            <div className="pace-options">
              {PACES.map((option) => (
                <label key={option} className="pace-option" data-selected={pace === option}>
                  <input
                    type="radio"
                    name="pace"
                    value={option}
                    checked={pace === option}
                    onChange={() => setPace(option)}
                  />
                  <span>{s.paces[option][0]}</span>
                  <span className="muted">{s.paces[option][1]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {errors.length > 0 && (
            <ul className="errors" role="alert">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          <div className="row" style={{ gap: 20 }}>
            <button type="submit" className="btn primary">
              {s.submit}
            </button>
            <span className="muted" style={{ fontSize: 13 }}>
              {s.saved}
            </span>
          </div>
        </form>
      </section>
      <aside>
        <div className="card">
          <span className="label">{s.sessions}</span>
          {state?.sessions.length ? (
            state.sessions.map((session) => (
              <div key={session.id} className="session-card">
                <span className="session-name">{sessionName(session)}</span>
                <span className="muted">
                  {session.rounds.planned} rounds · {session.rounds.done} done ·{" "}
                  {session.status.replace("_", " ")}
                </span>
                <div className="row">
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => send({ type: "open_session", sessionId: session.id })}
                  >
                    {s.continueSession}
                  </button>
                  {session.rounds.planned > 0 && (
                    <PractiseAgain
                      label={strings.practise.session}
                      onPick={(questions) =>
                        send({ type: "practise_again", sessionId: session.id, questions })
                      }
                    />
                  )}
                  {session.briefing && (
                    <button type="button" className="btn small" onClick={() => startOver(session)}>
                      {s.startOver}
                    </button>
                  )}
                </div>
              </div>
            ))
          ) : (
            <p>{s.noSessions}</p>
          )}
        </div>
        <div className="card plain">
          <span className="label">{s.rulesTitle}</span>
          <p>{s.rules[0]}</p>
          <p>{s.rules[1]}</p>
          <p>
            {s.rules[2]} <span style={{ color: "var(--primary)" }}>PASS</span> or{" "}
            <span style={{ color: "var(--red)" }}>REJECTED</span>.
          </p>
          <p>{s.rules[3]}</p>
        </div>
      </aside>
    </main>
  );
}
