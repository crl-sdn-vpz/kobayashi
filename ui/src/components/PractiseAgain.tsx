import { useState } from "react";
import { strings } from "../strings.ts";

const s = strings.practise;

export type QuestionChoice = "same" | "new";

/** A "Practise again" button that, once clicked, asks whether to repeat the same questions. */
export function PractiseAgain({
  label,
  onPick,
}: {
  label: string;
  onPick: (questions: QuestionChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className="btn small" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <fieldset className="practise-choice" aria-label={label}>
      <span className="muted">{s.which}</span>
      <button type="button" className="btn small" title={s.sameHelp} onClick={() => onPick("same")}>
        {s.same}
      </button>
      <button type="button" className="btn small" title={s.newHelp} onClick={() => onPick("new")}>
        {s.new}
      </button>
      <button
        type="button"
        className="btn small"
        aria-label={s.cancel}
        onClick={() => setOpen(false)}
      >
        ×
      </button>
    </fieldset>
  );
}
