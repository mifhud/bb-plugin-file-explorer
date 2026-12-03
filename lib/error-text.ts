/**
 * Turn a caught failure into a sentence a user can act on.
 *
 * Transport failures (a gateway 502 while BB restarts, a dropped socket) read
 * like stack traces, so the caller's fallback wins for those. Messages the
 * server wrote for the user are kept as-is.
 */
const TECHNICAL_PATTERN =
  /(failed to fetch|networkerror|load failed|fetch failed|http\s*\d{3}|econn|etimedout|gateway|socket|typeerror)/iu;

export function readableError(cause: unknown, fallback: string): string {
  const message =
    cause instanceof Error
      ? cause.message.trim()
      : typeof cause === "string"
        ? cause.trim()
        : "";
  if (message === "" || message.length > 240 || TECHNICAL_PATTERN.test(message)) {
    return fallback;
  }
  return message;
}

/** The raw text for a tooltip or a log line, never the primary label. */
export function errorDetail(cause: unknown): string | undefined {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === "string" && cause.trim() !== "") return cause;
  return undefined;
}
