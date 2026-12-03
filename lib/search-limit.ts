/**
 * How many matching lines the Search text tab collects in one run.
 *
 * The default is a first page, not a ceiling: the panel offers Show more,
 * which searches again with a larger budget. The hard maximum keeps one
 * response from carrying an unbounded number of rows over the host bridge.
 */
export const DEFAULT_SEARCH_RESULT_LIMIT = 500;
export const MIN_SEARCH_RESULT_LIMIT = 50;
export const MAX_SEARCH_RESULT_LIMIT = 5000;
/**
 * The "Show all" budget. It is deliberately a safety ceiling, not a promise:
 * one response and one render still have to stay finite on a huge repository.
 */
export const ALL_SEARCH_RESULT_LIMIT = 20_000;

/** Clamp a stored setting to a usable budget, falling back to the default. */
export function normalizeSearchResultLimit(value: unknown): number {
  const raw = typeof value === "number"
    ? value
    : typeof value === "string"
      ? Number(value)
      : Number.NaN;
  if (!Number.isFinite(raw)) return DEFAULT_SEARCH_RESULT_LIMIT;
  return Math.min(
    MAX_SEARCH_RESULT_LIMIT,
    Math.max(MIN_SEARCH_RESULT_LIMIT, Math.round(raw)),
  );
}
