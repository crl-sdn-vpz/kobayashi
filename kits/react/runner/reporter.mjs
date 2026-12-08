// node:test reporter: one JSON line per finished test (suites skipped), for the runner to read.
// Lines start with MARKER so the runner can tell them from the candidate's own console output.
export const MARKER = "\u0000kobayashi-test\u0000";
const MAX_ERROR = 1500;

function describeError(error) {
  const cause = error?.cause ?? error;
  const message = cause?.message ?? String(cause);
  return message.length > MAX_ERROR ? `${message.slice(0, MAX_ERROR)}…` : message;
}

export default async function* reporter(source) {
  for await (const event of source) {
    if (event.type !== "test:pass" && event.type !== "test:fail") continue;
    const data = event.data;
    if (data.details?.type === "suite") continue;
    yield `${MARKER}${JSON.stringify({
      name: data.name,
      file: data.file,
      passed: event.type === "test:pass",
      ms: Math.round(data.details?.duration_ms ?? 0),
      error: event.type === "test:fail" ? describeError(data.details?.error) : undefined,
    })}\n`;
  }
}
