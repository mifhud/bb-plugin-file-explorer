/**
 * How the Search text results are laid out: one file group after another, or
 * the same groups nested under the folders their paths name. The choice is a
 * display preference, so it lives beside the rail's other localStorage state
 * rather than in plugin settings.
 */
export type SearchViewMode = "list" | "tree";

export const SEARCH_VIEW_STORAGE_KEY = "bb-plugin-file-explorer:search-view";

export function readStoredSearchView(
  fallback: SearchViewMode = "list",
): SearchViewMode {
  try {
    const raw = localStorage.getItem(SEARCH_VIEW_STORAGE_KEY);
    if (raw === "tree" || raw === "list") return raw;
  } catch {
    /* private mode */
  }
  return fallback;
}

export function writeStoredSearchView(mode: SearchViewMode): void {
  try {
    localStorage.setItem(SEARCH_VIEW_STORAGE_KEY, mode);
  } catch {
    /* private mode */
  }
}
