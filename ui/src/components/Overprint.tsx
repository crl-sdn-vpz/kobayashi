import type { ReactNode } from "react";

/** A headline printed in two inks: a pink pass slightly off register under the blue one. */
export function Overprint({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h1 className={`overprint ${className ?? ""}`}>
      <span className="overprint-pink" aria-hidden="true">
        {children}
      </span>
      <span className="overprint-blue">{children}</span>
    </h1>
  );
}
