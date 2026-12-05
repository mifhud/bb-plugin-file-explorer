import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useBbContext, useRpc, useSettings } from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { FileExplorerPanel } from "@/components/FileExplorerPanel";
import { FileContentSearchPanel } from "@/components/FileContentSearchPanel";
import { RailResizeHandle } from "@/components/RailResizeHandle";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn } from "@/lib/utils";
import { acquireRailInset, syncRailInset } from "@/lib/rail-inset";
import { usePortalScopeProps } from "@/lib/portal-scope";
import { installNativeContextMenuGuard } from "@/lib/native-context-menu";
import { RAIL_EVENT, initializeRailOpen, writeStoredOpen } from "@/lib/rail-state";
import { getFindInFolder, subscribeFindInFolder } from "@/lib/find-in-folder";
import { useRailWidthPx } from "@/lib/rail-width";
import { subscribeFilesTab } from "@/lib/search-focus-bus";
import { errorDetail, readableError } from "@/lib/error-text";
import type { RootChoice } from "../shared";
import type { rpcContract } from "../contract";

const ROOT_STORAGE_KEY = "bb-plugin-file-explorer:pinned-root";

/** The two views the rail carries: names, or the text inside them. */
type ExplorerTab = "files" | "search";
const TAB_STORAGE_KEY = "bb-plugin-file-explorer:tab";

function readStoredTab(): ExplorerTab {
  try {
    return localStorage.getItem(TAB_STORAGE_KEY) === "search" ? "search" : "files";
  } catch {
    return "files";
  }
}

function writeStoredTab(tab: ExplorerTab): void {
  try {
    localStorage.setItem(TAB_STORAGE_KEY, tab);
  } catch {
    // The choice still lasts for this window when storage is unavailable.
  }
}

function readPinnedRoot(): string | null {
  try {
    const value = localStorage.getItem(ROOT_STORAGE_KEY);
    return value !== null && /^(?:thread|source|personal):[\w-]{1,128}$/u.test(value)
      ? value
      : null;
  } catch {
    return null;
  }
}

function writePinnedRoot(id: string): void {
  try {
    localStorage.setItem(ROOT_STORAGE_KEY, id);
  } catch {
    // The choice still lasts for this window when storage is unavailable.
  }
}

/** Mounted once per BB window. Navigation never owns or unmounts the tree. */
export function GlobalFileExplorerRail() {
  const rpc = useRpc<typeof rpcContract>();
  const { threadId, projectId } = useBbContext();
  const { values, isLoading: settingsLoading } = useSettings();
  const compact = useIsCompactViewport();
  const railWidthPx = useRailWidthPx();
  const portalScopeProps = usePortalScopeProps();
  const railRef = useRef<HTMLElement | null>(null);
  const insetHolderId = useRef(`file-explorer:window:${Math.random().toString(36).slice(2)}`).current;
  const initialized = useRef(false);
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(readPinnedRoot);
  const [choices, setChoices] = useState<RootChoice[]>([]);
  const [loadingRoots, setLoadingRoots] = useState(true);
  const [rootError, setRootError] = useState<{ message: string; detail?: string } | null>(null);
  /** A message the user is reading must not vanish under the pointer. */
  const [errorPaused, setErrorPaused] = useState(false);
  /** A transient blip (a gateway 502 while bb restarts) must not pin a red line
   *  to the rail for the rest of the session: every load clears it, and a
   *  dismiss leaves the selector working. */
  const dismissRootError = useCallback((): void => {
    setRootError(null);
  }, []);
  const [refreshCount, setRefreshCount] = useState(0);
  const [tab, setTab] = useState<ExplorerTab>(readStoredTab);

  // A right-clicked "Find in Folder" opens the tab that answers it. The panel
  // reads the same request and scopes its query to that folder.
  const findInFolder = useSyncExternalStore(subscribeFindInFolder, getFindInFolder);
  useEffect(() => {
    if (findInFolder === null) return;
    setTab("search");
    writeStoredTab("search");
  }, [findInFolder]);

  // "Find a file" from the command palette needs the Files tab mounted before
  // its focus request can land.
  useEffect(() => subscribeFilesTab(() => {
    setTab("files");
    writeStoredTab("files");
  }), []);

  useEffect(() => {
    if (settingsLoading || initialized.current) return;
    initialized.current = true;
    if (compact) writeStoredOpen(false);
    setOpen(compact ? false : initializeRailOpen(values?.openByDefault !== false));
    setReady(true);
  }, [compact, settingsLoading, values?.openByDefault]);

  useEffect(() => {
    const onRailEvent = (event: Event) => {
      const next = (event as CustomEvent<boolean>).detail;
      if (typeof next === "boolean") setOpen(next);
    };
    window.addEventListener(RAIL_EVENT, onRailEvent);
    return () => window.removeEventListener(RAIL_EVENT, onRailEvent);
  }, []);

  // Right-click belongs to the rail: rows carry the plugin's own menus, and
  // every other pixel of the rail has nothing to offer the browser's Back /
  // Reload / Inspect list. Editable fields and selected text opt out — see the
  // guard for why.
  useEffect(() => {
    if (!ready) return;
    return installNativeContextMenuGuard(railRef.current);
  }, [ready]);

  const pinnedThreadId = selectedId?.startsWith("thread:") ? selectedId.slice(7) : null;
  /** The thread the selector last followed, so a manual choice survives re-renders. */
  const lastFollowedThread = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setLoadingRoots(true);
    setRootError(null);
    void rpc.call("listRootChoices", { currentThreadId: threadId, pinnedThreadId })
      .then(({ choices: next }) => {
        if (cancelled) return;
        setChoices(next);
        setRootError(null);
        // Opening a thread shows that thread's own project: the selector
        // follows the route. The pinned choice is what New Thread keeps —
        // there is no thread there to follow.
        if (threadId !== null && lastFollowedThread.current !== threadId) {
          lastFollowedThread.current = threadId;
          const follow = next.find((choice) =>
              choice.id.startsWith("source:") && choice.projectId === projectId)
            ?? next.find((choice) => choice.id === `personal:${projectId}`)
            ?? next.find((choice) => choice.id === `thread:${threadId}`)
            ?? next.find((choice) => choice.projectId !== null && choice.projectId === projectId);
          if (follow !== undefined) {
            if (follow.id !== selectedId) {
              setSelectedId(follow.id);
              writePinnedRoot(follow.id);
            }
            return;
          }
        }
        if (selectedId === null) {
          const preferred = next.find((choice) => choice.id === `personal:${projectId}`)
            ?? next.find((choice) => choice.id === `thread:${threadId}`)
            ?? next.find((choice) => choice.projectId !== null && choice.projectId === projectId)
            ?? next[0];
          if (preferred !== undefined) {
            setSelectedId(preferred.id);
            writePinnedRoot(preferred.id);
          }
        }
      })
      .catch((cause) => {
        if (cancelled) return;
        console.error("file explorer: listRootChoices failed", errorDetail(cause));
        setRootError({
          message: readableError(cause, "Could not load the folder list. Check the host connection and try again."),
          detail: errorDetail(cause),
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingRoots(false);
      });
    return () => { cancelled = true; };
  }, [rpc, threadId, projectId, pinnedThreadId, selectedId, refreshCount, values?.treeRoot]);

  // A message the user did not dismiss still expires, so a one-off failure never
  // outlives the moment that caused it.
  useEffect(() => {
    if (rootError === null || errorPaused) return;
    const timer = window.setTimeout(dismissRootError, 60_000);
    return () => window.clearTimeout(timer);
  }, [rootError, errorPaused, dismissRootError]);

  const chosen = choices.find((choice) => choice.id === selectedId);
  const railOpen = ready && open;
  useLayoutEffect(() => {
    if (!railOpen || compact) {
      syncRailInset();
      return;
    }
    return acquireRailInset(insetHolderId);
  }, [compact, insetHolderId, railOpen]);

  if (!ready) return null;
  return createPortal(
    <aside
      ref={railRef}
      {...portalScopeProps}
      className="fixed bottom-0 right-0 top-0 z-40 flex flex-col border-l border-sidebar-border bg-sidebar text-sidebar-foreground"
      style={{ display: railOpen ? "flex" : "none", width: compact ? "100vw" : `${railWidthPx}px` }}
      aria-label="File Explorer"
    >
      {compact ? null : <RailResizeHandle />}
      <div className="flex h-[48px] shrink-0 items-center justify-between border-b border-sidebar-border pl-3 pr-1">
        <span className="truncate text-sm font-medium text-muted-foreground">File Explorer</span>
        <span className="inline-flex shrink-0" title="Hide File Explorer">
          <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0 p-0"
            aria-label="Hide File Explorer"
            onClick={() => writeStoredOpen(false)}>
            <Icon name="ChevronRight" className="size-4" />
          </Button>
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1 border-b border-sidebar-border px-1.5 py-1">
        <SearchableSelect
          ariaLabel="File Explorer folder"
          triggerTitle="Folder shown in the tree. Opening a thread in another project switches to that project's folder."
          value={selectedId}
          onValueChange={(id) => {
            setSelectedId(id);
            writePinnedRoot(id);
          }}
          placeholder="Choose a folder"
          searchPlaceholder="Search folders…"
          emptyLabel="No folders match"
          options={choices.map((choice) => ({
            value: choice.id,
            label: choice.label,
          }))}
          triggerClassName="bg-sidebar"
        />
        <button type="button" aria-label="Reload folders and tree" title="Reload folders and tree"
          className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-state-hover"
          onClick={() => setRefreshCount((count) => count + 1)}>
          <Icon name="RotateCcw" className="size-3" />
        </button>
      </div>
      <div
        role="tablist"
        aria-label="File Explorer views"
        className="flex shrink-0 items-center gap-0.5 border-b border-sidebar-border px-1.5 py-1"
      >
        {(
          [
            { id: "files", icon: "FileText", label: "Files", hint: "Browse files by name" },
            { id: "search", icon: "Search", label: "Search text", hint: "Search inside file contents" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            id={`file-explorer-tab-${item.id}`}
            type="button"
            role="tab"
            title={item.hint}
            aria-selected={tab === item.id}
            aria-controls={`file-explorer-panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => {
              setTab(item.id);
              writeStoredTab(item.id);
            }}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              const next: ExplorerTab = item.id === "files" ? "search" : "files";
              setTab(next);
              writeStoredTab(next);
              requestAnimationFrame(() => {
                document.getElementById(`file-explorer-tab-${next}`)?.focus();
              });
            }}
            className={cn(
              "flex h-6 min-w-0 flex-1 items-center justify-center gap-1 rounded-[4px] text-[11px] leading-4",
              "hover:bg-state-hover",
              tab === item.id && "bg-state-active font-medium text-foreground hover:bg-state-active",
            )}
          >
            <Icon name={item.icon} className="size-3.5 shrink-0" />
            <span className="truncate">{item.label}</span>
          </button>
        ))}
      </div>
      {rootError !== null ? (
        <div
          role="alert"
          aria-live="polite"
          className="flex shrink-0 items-start justify-between gap-2 border-b border-sidebar-border bg-destructive/10 px-2 py-1.5"
          onMouseEnter={() => setErrorPaused(true)}
          onMouseLeave={() => setErrorPaused(false)}
          onFocus={() => setErrorPaused(true)}
          onBlur={() => setErrorPaused(false)}
        >
          <p className="min-w-0 text-[11px] text-destructive" title={rootError.detail}>
            {rootError.message}
          </p>
          <button
            type="button"
            aria-label="Dismiss error"
            title="Dismiss error"
            className="shrink-0 text-muted-foreground hover:text-foreground"
            onClick={dismissRootError}
          >
            <Icon name="X" className="size-3" />
          </button>
        </div>
      ) : null}
      {loadingRoots && choices.length === 0 ? <p className="px-2 py-2 text-[11px] text-muted-foreground">Loading folders…</p> : null}
      {tab === "files" ? (
        <div
          role="tabpanel"
          id="file-explorer-panel-files"
          aria-labelledby="file-explorer-tab-files"
          className="flex min-h-0 flex-1 flex-col"
        >
          <FileExplorerPanel root={chosen?.workspace ?? null} refreshToken={refreshCount} />
        </div>
      ) : (
        <div
          role="tabpanel"
          id="file-explorer-panel-search"
          aria-labelledby="file-explorer-tab-search"
          className="flex min-h-0 flex-1 flex-col"
        >
          <FileContentSearchPanel root={chosen?.workspace ?? null} refreshToken={refreshCount} />
        </div>
      )}
    </aside>,
    document.body,
  );
}
