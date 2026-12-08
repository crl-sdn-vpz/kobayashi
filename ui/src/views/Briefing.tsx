import {
  type Briefing,
  briefingSchema,
  type ClientMessage,
  PACES,
  type Pace,
  RESOURCE_EXTENSIONS,
  RESOURCE_MAX_BYTES,
  RESOURCE_MAX_FILES,
  type SessionSummary,
} from "@kobayashi/protocol";
import { type FormEvent, useState } from "react";
import { Kobi } from "../components/Kobi.tsx";
import { Overprint } from "../components/Overprint.tsx";
import { Segmented } from "../components/Segmented.tsx";
import { strings } from "../strings.ts";
import { findTopics } from "../topics.ts";

const sessionName = (session: SessionSummary) =>
  `${session.company ? `${session.company} · ` : ""}${session.role}`;

const s = strings.briefing;

interface BriefingProps {
  /** A saved session to start over from: the form starts with its briefing. */
  from: SessionSummary | null;
  send: (message: ClientMessage) => void;
  onBack: () => void;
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

export function BriefingView({ from, send, onBack }: BriefingProps) {
  const b = from?.briefing ?? null;
  const [role, setRole] = useState(b?.role ?? "");
  const [seniority, setSeniority] = useState<string>(
    s.seniorities.find((l) => l.toLowerCase() === b?.seniority.toLowerCase()) ?? "Senior",
  );
  const [jd, setJd] = useState(b?.jobDescription ?? "");
  const [topics, setTopics] = useState<string[]>(b?.topics ?? []);
  const [newTopic, setNewTopic] = useState("");
  const found = findTopics(jd).filter((t) => !topics.includes(t));
  const addTopic = (topic: string) => {
    const t = topic.trim();
    if (t && !topics.some((x) => x.toLowerCase() === t.toLowerCase())) setTopics([...topics, t]);
  };
  const [company, setCompany] = useState(b?.company ?? "");
  const [known, setKnown] = useState((b?.knownQuestions ?? []).join("\n"));
  const [links, setLinks] = useState<string[]>((b?.links ?? []).map((l) => l.url));
  const [pace, setPace] = useState<Pace>(b?.pace ?? "relaxed");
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
  const [copy, setCopy] = useState<{ from: SessionSummary; extra: Partial<Briefing> } | null>(
    from && b ? { from, extra: b.notes ? { notes: b.notes } : {} } : null,
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const draft: Briefing = {
      role: role.trim(),
      seniority: seniority.toLowerCase(),
      pace,
      ...copy?.extra,
      ...(jd.trim() ? { jobDescription: jd.trim() } : {}),
      ...(topics.length ? { topics } : {}),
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
    <main className="brief">
      <div className="brief-head">
        <button type="button" className="link-button" onClick={onBack}>
          {s.back}
        </button>
        <Overprint>{s.title}</Overprint>
        {copy ? (
          <div className="copy-note" role="status">
            <span>{s.copyNote(sessionName(copy.from))}</span>
            <button type="button" className="btn small" onClick={() => setCopy(null)}>
              {s.copyCancel}
            </button>
          </div>
        ) : (
          <p className="lead">{s.lead}</p>
        )}
      </div>
      <form className="brief-grid" onSubmit={submit} noValidate>
        <div className="brief-post deal">
          <label htmlFor="jd" className="label">
            {s.jd}
          </label>
          <textarea
            id="jd"
            value={jd}
            onChange={(e) => setJd(e.target.value)}
            placeholder={s.jdPlaceholder}
          />
        </div>
        <div className="brief-side">
          <fieldset className="brief-block">
            <legend className="ink-legend">{s.job}</legend>
            <div className="underline-fields">
              <label>
                {s.role}
                <input
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="Backend Engineer"
                  required
                />
              </label>
              <label>
                {s.company}
                <input
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder={s.companyPlaceholder}
                />
              </label>
            </div>
          </fieldset>
          <fieldset className="brief-block">
            <legend className="ink-legend">{s.topics}</legend>
            <div className="chips">
              {topics.map((t, i) => (
                <button
                  key={t}
                  type="button"
                  className="chip pop"
                  style={{ animationDelay: `${i * 0.05}s` }}
                  aria-label={s.removeTopic(t)}
                  onClick={() => setTopics(topics.filter((x) => x !== t))}
                >
                  {t} ✕
                </button>
              ))}
              {found.map((t) => (
                <button
                  key={t}
                  type="button"
                  className="chip suggested"
                  aria-label={s.addTopic(t)}
                  onClick={() => addTopic(t)}
                >
                  + {t}
                </button>
              ))}
              <input
                className="chip-input"
                aria-label={s.newTopic}
                placeholder={s.newTopic}
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  addTopic(newTopic);
                  setNewTopic("");
                }}
              />
            </div>
            <span className="muted small-print">{found.length ? s.foundHelp : s.topicsHelp}</span>
          </fieldset>
          <Segmented
            name="seniority"
            legend={s.seniority}
            options={s.seniorities}
            value={seniority}
            onChange={setSeniority}
          />
          <fieldset className="brief-block">
            <legend className="ink-legend">{s.pace}</legend>
            <div className="ticks">
              {PACES.map((option) => (
                <label key={option} data-selected={pace === option}>
                  <input
                    type="radio"
                    name="pace"
                    value={option}
                    checked={pace === option}
                    onChange={() => setPace(option)}
                  />
                  <span className="tick" aria-hidden="true">
                    {pace === option ? "☒" : "☐"}
                  </span>
                  <span>
                    <b>{s.paces[option][0]}</b> · {s.paces[option][1]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <details className="brief-more">
            <summary>{s.more}</summary>
            <div className="stack" style={{ gap: 18, marginTop: 14 }}>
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
                      onChange={(e) =>
                        setLinks(links.map((l, j) => (j === i ? e.target.value : l)))
                      }
                      placeholder="https://"
                      style={{ flex: 1 }}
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
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => setLinks([...links, ""])}
                  >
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
                    <label className="btn small">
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
                <span className="muted small-print">{s.resourcesNote}</span>
              </div>
            </div>
          </details>
          {errors.length > 0 && (
            <ul className="errors" role="alert">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          <div className="row" style={{ gap: 22 }}>
            <button type="submit" className="btn primary">
              {s.submit}
            </button>
            <span className="muted small-print">{s.saved}</span>
          </div>
        </div>
        <div className="brief-kobi" aria-hidden="true">
          <Kobi mood={jd.trim() ? "think" : "idle"} size={100} />
          <span className="hand">
            {jd.trim() ? s.kobiFound(found.length + topics.length) : s.kobiWaiting}
          </span>
        </div>
      </form>
    </main>
  );
}
