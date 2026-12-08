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
import { strings } from "../strings.ts";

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
  const [jd, setJd] = useState(b ? (b.jobDescription ?? (b.topics ?? []).join("\n")) : "");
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
          <button type="button" className="link-button" onClick={onBack}>
            {s.back}
          </button>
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
    </main>
  );
}
