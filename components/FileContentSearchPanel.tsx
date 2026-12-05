import { useEffect, useRef, useState } from "react";
import { useBbContext } from "@get-bb/plugin-sdk/app";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/EntryDialog";
import { FileTypeIcon } from "@/components/FileTypeIcon";
import { Icon, type IconName } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { openWorkspaceFile } from "@/lib/open-preview";
import { surfaceNavigation } from "@/lib/surface-navigation";
import { consumeFindInFolder } from "@/lib/find-in-folder";
import {
  useSearchInFiles,
  type FileGroup,
} from "@/hooks/useSearchInFiles";
import type { FileSearchMatch, Workspace } from "../shared";

function OptionToggle({
  name,
  label,
  hint,
  active,
  badge = false,
  disabled,
  onClick,
}: {
  name: IconName;
  label: string;
  hint?: string;
  active: boolean;
  badge?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      title={hint ?? label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "relative flex size-5 shrink-0 items-center justify-center rounded-[3px] text-muted-foreground",
        "hover:bg-state-hover disabled:opacity-40 disabled:hover:bg-transparent",
        active && "bg-state-active text-foreground",
      )}
    >
      <Icon name={name} className="size-3" />
      {badge ? (
        <span
          aria-hidden="true"
          className="absolute right-0.5 top-0.5 size-1 rounded-full bg-foreground"
        />
      ) : null}
    </button>
  );
}

/** Draw the line with its first match picked out, without `dangerouslySetInnerHTML`. */
function Highlighted({ match }: { match: FileSearchMatch }) {
  const before = match.text.slice(0, match.column);
  const hit = match.text.slice(match.column, match.column + match.length);
  const after = match.text.slice(match.column + match.length);
  return (
    <span className="whitespace-pre">
      {before}
      <span className="rounded-[2px] bg-state-active text-foreground">{hit}</span>
      {after}
    </span>
  );
}

function ResultGroup({
  group,
  disabled,
  onOpen,
  onReplaceFile,
}: {
  group: FileGroup;
  disabled: boolean;
  onOpen: (match: FileSearchMatch) => void;
  onReplaceFile: (relativePath: string) => void;
}) {
  return (
    <div className="mb-2">
      <div className="group/header flex items-center gap-1 rounded-[3px] px-1.5 py-0.5">
        <FileTypeIcon name={group.name} className="size-3 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-[11px] font-medium" title={group.relativePath}>
          {group.name}
        </span>
        <span
          title={`${group.matches.length} matching ${group.matches.length === 1 ? "line" : "lines"}`}
          className="shrink-0 rounded-full bg-state-hover px-1.5 text-[9px] leading-4 text-muted-foreground"
        >
          {group.matches.length}
        </span>
        <button
          type="button"
          title={`Replace in ${group.name} (${group.matches.length} ${group.matches.length === 1 ? "line" : "lines"})`}
          aria-label={`Replace in ${group.name}`}
          disabled={disabled}
          onClick={() => onReplaceFile(group.relativePath)}
          className="flex size-4 shrink-0 items-center justify-center rounded-[3px] text-muted-foreground opacity-60 hover:bg-state-hover hover:opacity-100 focus-visible:opacity-100 group-hover/header:opacity-100 disabled:opacity-30"
        >
          <Icon name="Replace" className="size-3" />
        </button>
      </div>
      {group.matches.map((match) => (
        <button
          key={`${match.relativePath}:${match.line}`}
          type="button"
          title={`${match.relativePath}:${match.line}`}
          onClick={() => onOpen(match)}
          className="flex w-full min-w-0 items-start gap-1 rounded-[3px] px-1.5 py-0.5 text-left hover:bg-state-hover"
        >
          <span className="w-7 shrink-0 pt-px text-right text-[10px] leading-4 text-muted-foreground">
            {match.line}
          </span>
          <span className="min-w-0 flex-1 truncate text-[11px] leading-4">
            <Highlighted match={match} />
          </span>
        </button>
      ))}
    </div>
  );
}

/**
 * Search the text inside the pinned folder and replace it in place. The name
 * search in the Files tab answers "where is this file"; this answers "where is
 * this word", which is the question a rename or an API change actually asks.
 */
export function FileContentSearchPanel({
  root,
  refreshToken = 0,
}: {
  root: Workspace | null;
  refreshToken?: number;
}) {
  const { threadId } = useBbContext();
  const search = useSearchInFiles(root);
  const [filtersOpen, setFiltersOpen] = useState(false);
  /** The folder a right-clicked "Search in this folder" scoped the query to. */
  const [folderScope, setFolderScope] = useState<string | null>(null);
  const [pendingReplace, setPendingReplace] = useState<readonly string[] | null>(null);

  // Consume the pending Find-in-Folder scope exactly once on mount. The store
  // is cleared so a tab-switch remount will not re-apply the same scope and
  // clobber any edits the user made in the include/exclude fields.
  useEffect(() => {
    const scope = consumeFindInFolder();
    if (scope === null || root === null || scope.rootId !== root.rootId) return;
    setFolderScope(scope.folderPath);
    search.setInclude(scope.folderPath === "" ? "" : `${scope.folderPath}/**`);
    setFiltersOpen(true);
  }, [root, search]);

  // Editing or clearing the include field drops the folder chip with it.
  useEffect(() => {
    if (search.include === "") setFolderScope(null);
  }, [search.include]);

  const lastRefreshToken = useRef(refreshToken);
  useEffect(() => {
    if (lastRefreshToken.current === refreshToken) return;
    lastRefreshToken.current = refreshToken;
    search.refresh();
  }, [refreshToken, search.refresh]);

  const openMatch = (match: FileSearchMatch) => {
    if (root === null) return;
    // The window overlay this panel lives in has no preview panel of its own,
    // so the open has to go through the route surface's navigator — the same
    // one a tree row uses.
    const navigation = surfaceNavigation(threadId);
    const opened = openWorkspaceFile(navigation, root, match.relativePath);
    if (!opened) toast.error(navigation === null
      ? "Open a thread or New Thread page to preview files."
      : "Could not open the file preview.");
  };

  if (root === null) {
    return (
      <p className="px-2 py-3 text-[11px] text-muted-foreground">Choose a folder above.</p>
    );
  }

  const lineCount = search.matches.length;
  const fileCount = search.groups.length;
  const summary = fileCount === 0
    ? null
    : `${lineCount}${search.truncated ? "+" : ""} matching ${
        lineCount === 1 ? "line" : "lines"
      } in ${fileCount} ${fileCount === 1 ? "file" : "files"}`;
  const hasFilters = search.include.trim() !== "" || search.exclude.trim() !== "";
  const pendingLineCount = pendingReplace === null
    ? 0
    : pendingReplace.reduce(
        (total, path) =>
          total + (search.groups.find((group) => group.relativePath === path)?.matches.length ?? 0),
        0,
      );

  const replaceDescription = (): string => {
    if (pendingReplace === null) return "";
    const target = pendingReplace.length === 1
      ? `"${pendingReplace[0]}"`
      : `${pendingReplace.length} files`;
    return `Replace ${pendingLineCount} matching ${
      pendingLineCount === 1 ? "line" : "lines"
    } in ${target}? This cannot be undone.`;
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex shrink-0 flex-col gap-1 border-b border-sidebar-border px-1.5 py-1">
        <div className="flex items-center gap-1">
          <Icon name="Search" className="size-3 shrink-0 text-muted-foreground" />
          <input
            type="text"
            value={search.query}
            onChange={(event) => search.setQuery(event.target.value)}
            placeholder="Search inside files"
            aria-label="Search inside files"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent py-0.5 text-[11px] leading-5 text-sidebar-foreground outline-none placeholder:text-muted-foreground"
          />
          {search.query !== "" ? (
            <button
              type="button"
              onClick={search.clear}
              aria-label="Clear search"
              title="Clear search"
              className="flex size-4 shrink-0 items-center justify-center rounded-[3px] text-muted-foreground hover:bg-state-hover"
            >
              <Icon name="X" className="size-2.5" />
            </button>
          ) : null}
          <OptionToggle
            name="CaseSensitive"
            label="Match case"
            active={search.options.matchCase}
            onClick={() => search.toggleOption("matchCase")}
          />
          <OptionToggle
            name="WholeWord"
            label="Match whole word"
            active={search.options.wholeWord}
            onClick={() => search.toggleOption("wholeWord")}
          />
          <OptionToggle
            name="Regex"
            label="Regex"
            hint="Match using a regular expression"
            active={search.options.useRegex}
            onClick={() => search.toggleOption("useRegex")}
          />
          <OptionToggle
            name="SlidersHorizontal"
            label="Include/exclude filters"
            active={filtersOpen}
            badge={!filtersOpen && hasFilters}
            onClick={() => setFiltersOpen((open) => !open)}
          />
        </div>
        <div className="flex items-center gap-1">
          <Icon name="Replace" className="size-3 shrink-0 text-muted-foreground" />
          <input
            type="text"
            value={search.replacement}
            onChange={(event) => search.setReplacement(event.target.value)}
            placeholder="Replace with"
            aria-label="Replacement text"
            title="Leave empty to delete matches. $1 works with regex."
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent py-0.5 text-[11px] leading-5 text-sidebar-foreground outline-none placeholder:text-muted-foreground"
          />
          <button
            type="button"
            title={`Replace all (${lineCount} ${lineCount === 1 ? "line" : "lines"} in ${fileCount} ${
              fileCount === 1 ? "file" : "files"
            })`}
            aria-label="Replace all"
            disabled={search.isReplacing || fileCount === 0}
            onClick={() => setPendingReplace(search.groups.map((group) => group.relativePath))}
            className="flex size-5 shrink-0 items-center justify-center rounded-[3px] text-muted-foreground hover:bg-state-hover disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <Icon name="ReplaceAll" className="size-3" />
          </button>
        </div>
        {search.replacement === "" && fileCount > 0 ? (
          <p className="pl-4 text-[9px] text-muted-foreground">
            Empty replacement deletes matches. $1 works with regex.
          </p>
        ) : null}
        {folderScope !== null ? (
          <div className="flex items-center gap-1">
            <span className="shrink-0 text-[9px] uppercase tracking-wide text-muted-foreground">
              Folder
            </span>
            <span
              className="min-w-0 flex-1 truncate text-[10px]"
              title={folderScope === "" ? root.rootPath : `${root.rootPath}/${folderScope}`}
            >
              {folderScope === "" ? root.rootName : folderScope}
            </span>
            <button
              type="button"
              aria-label="Clear folder scope"
              title="Clear folder scope"
              onClick={() => {
                setFolderScope(null);
                search.setInclude("");
              }}
              className="flex size-4 shrink-0 items-center justify-center rounded-[3px] text-muted-foreground hover:bg-state-hover"
            >
              <Icon name="X" className="size-2.5" />
            </button>
          </div>
        ) : null}
        {filtersOpen ? (
          <>
            <label className="flex items-center gap-1">
              <span className="w-9 shrink-0 text-[9px] uppercase tracking-wide text-muted-foreground">
                Include
              </span>
              <input
                type="text"
                value={search.include}
                onChange={(event) => {
                  search.setInclude(event.target.value);
                  setFolderScope(null);
                }}
                placeholder="**/*.ts, **/*.tsx"
                aria-label="Include patterns, comma-separated globs"
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent py-0.5 text-[11px] leading-5 text-sidebar-foreground outline-none placeholder:text-muted-foreground"
              />
            </label>
            <label className="flex items-center gap-1">
              <span className="w-9 shrink-0 text-[9px] uppercase tracking-wide text-muted-foreground">
                Exclude
              </span>
              <input
                type="text"
                value={search.exclude}
                onChange={(event) => search.setExclude(event.target.value)}
                placeholder="**/*.test.ts, **/node_modules/**"
                aria-label="Exclude patterns, comma-separated globs"
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent py-0.5 text-[11px] leading-5 text-sidebar-foreground outline-none placeholder:text-muted-foreground"
              />
            </label>
          </>
        ) : hasFilters ? (
          <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
            <span
              className="min-w-0 flex-1 truncate"
              title={[search.include && `include ${search.include}`, search.exclude && `exclude ${search.exclude}`]
                .filter(Boolean)
                .join(" · ")}
            >
              Filtered
              {search.include.trim() !== "" ? ` · include ${search.include}` : ""}
              {search.exclude.trim() !== "" ? ` · exclude ${search.exclude}` : ""}
            </span>
            <button
              type="button"
              aria-label="Clear filters"
              title="Clear include and exclude filters"
              onClick={() => {
                search.setInclude("");
                search.setExclude("");
                setFolderScope(null);
              }}
              className="shrink-0 underline underline-offset-2 hover:text-foreground"
            >
              Clear
            </button>
          </div>
        ) : null}
      </div>

      <p
        className="flex shrink-0 items-center gap-1 border-b border-sidebar-border px-2 py-1 text-[10px] text-muted-foreground"
        title={root.rootPath}
      >
        <Icon name="FolderGit" className="size-3 shrink-0" />
        <span className="min-w-0 truncate">Searching in {root.rootName}</span>
      </p>

      {summary !== null ? (
        <p className="shrink-0 border-b border-sidebar-border px-2 py-1 text-[10px] text-muted-foreground">
          {summary}
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-auto py-1">
        {search.error !== null ? (
          <p role="alert" className="px-2 py-2 text-[11px] text-destructive">{search.error}</p>
        ) : search.tooShort ? (
          <p className="px-2 py-3 text-[11px] text-muted-foreground">
            Type at least 2 characters to search.
          </p>
        ) : search.isSearching && lineCount === 0 ? (
          <p className="px-2 py-3 text-[11px] text-muted-foreground">Searching…</p>
        ) : lineCount === 0 ? (
          <p className="px-2 py-3 text-[11px] text-muted-foreground">
            {search.hasQuery
              ? `No matches in ${root.rootName}.`
              : "Search the text inside files in this folder. Ignored folders and binary files are skipped."}
          </p>
        ) : (
          <>
            {search.isSearching ? (
              <p className="px-2 py-1 text-[10px] text-muted-foreground">Searching…</p>
            ) : null}
            {search.groups.map((group) => (
              <ResultGroup
                key={group.relativePath}
                group={group}
                disabled={search.isReplacing}
                onOpen={openMatch}
                onReplaceFile={(relativePath) => setPendingReplace([relativePath])}
              />
            ))}
          </>
        )}
      </div>

      {lineCount > 0 && (search.truncated || search.showAll) ? (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-sidebar-border px-2 py-1 text-[10px] text-muted-foreground">
          <span className="min-w-0 truncate" title={`The search stopped after ${search.limit} matching lines.`}>
            {search.showAll
              ? search.truncated
                ? `Showing the first ${search.limit} — safety limit reached. Refine the query.`
                : "Showing all matching lines."
              : search.atLimit
                ? `Showing the first ${search.limit} — limit reached. Refine the query.`
                : `Showing the first ${search.limit} matching lines.`}
          </span>
          {search.canShowMore ? (
            <button
              type="button"
              onClick={search.showMore}
              disabled={search.isSearching}
              title="Search again with a larger limit"
              className="shrink-0 rounded-[3px] px-1.5 py-0.5 font-medium text-foreground hover:bg-state-hover disabled:opacity-50"
            >
              {search.isSearching ? "Loading…" : "Show more"}
            </button>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={pendingReplace !== null}
        onOpenChange={(open) => {
          if (!open) setPendingReplace(null);
        }}
        title={pendingReplace?.length === 1 ? "Replace in this file?" : "Replace all?"}
        description={replaceDescription()}
        confirmLabel="Replace"
        onConfirm={() => {
          if (pendingReplace !== null) void search.runReplace(pendingReplace);
        }}
      />
    </div>
  );
}
