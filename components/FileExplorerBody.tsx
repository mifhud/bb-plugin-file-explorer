import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useBbContext, useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import { toast } from "sonner";
import { ConfirmDialog, NameDialog } from "@/components/EntryDialog";
import { FileTypeIcon } from "@/components/FileTypeIcon";
import { Icon, type IconName } from "@/components/ui/icon";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { cn } from "@/lib/utils";
import { OWN_CONTEXT_MENU_ATTR } from "@/lib/native-context-menu";
import { openWorkspaceFile } from "@/lib/open-preview";
import { copyPlainText } from "@/lib/clipboard";
import { surfaceNavigation } from "@/lib/surface-navigation";
import {
  getChatTargets,
  requestAddToChat,
  subscribeChatTargets,
  type ChatTarget,
} from "@/lib/chat-draft-bus";
import { requestFindInFolder } from "@/lib/find-in-folder";
import type { rpcContract } from "../contract";
import type { TreeEntry, Workspace } from "../shared";
import type { useWorkspaceTree } from "@/hooks/useWorkspaceTree";

type TreeModel = ReturnType<typeof useWorkspaceTree>;

function absolutePathOf(workspace: Workspace, relativePath: string): string {
  const root = workspace.rootPath.replace(/\/+$/u, "");
  return relativePath === "" ? root : `${root}/${relativePath}`;
}

/** Copy text into the clipboard of the device showing the rail. */
function copyPathToClipboard(text: string, successMessage: string): void {
  void copyPlainText(text).then((copied) => {
    if (copied) toast.success(successMessage);
    else toast.error("Could not copy to the clipboard.");
  });
}

/** Folder a new file should land in: the row itself if it is a folder, else its parent. */
function directoryOf(entry: TreeEntry): string {
  if (entry.kind === "directory") return entry.relativePath;
  const slash = entry.relativePath.lastIndexOf("/");
  return slash === -1 ? "" : entry.relativePath.slice(0, slash);
}

/** One action in a right-click menu. Lower `priority` renders nearer the top. */
interface MenuAction {
  key: string;
  label: string;
  icon: IconName;
  priority: number;
  onSelect?: () => void;
  destructive?: boolean;
  disabled?: boolean;
  title?: string;
}

/** Actions sorted by priority; ties keep the order they were declared in. */
function byPriority(actions: MenuAction[]): MenuAction[] {
  return [...actions].sort((a, b) => a.priority - b.priority);
}

function targetLabel(
  target: ChatTarget,
  activeThreadId: string | null,
): string {
  switch (target.scope.kind) {
    case "thread":
      return target.scope.threadId === activeThreadId ? "this chat" : "chat";
    case "side-chat":
      return "side chat";
    case "queued-message":
      return "queued message";
    case "new-thread":
      return "new thread";
  }
}

async function createAndOpenFile(args: {
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
  navigate: ReturnType<typeof useBbNavigate>;
  workspace: Workspace;
  directoryRelativePath: string;
  name: string;
  showCreated: (relativePath: string) => Promise<void>;
}): Promise<void> {
  try {
    const result = await args.rpc.call("createFile", {
      rootId: args.workspace.rootId,
      directoryRelativePath: args.directoryRelativePath,
      name: args.name,
    });
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    await args.showCreated(result.relativePath);
    const opened = openWorkspaceFile(
      args.navigate,
      args.workspace,
      result.relativePath,
      (message) => {
        void args.rpc.call("clientLog", { message }).catch(() => undefined);
      },
      "external",
    );
    if (!opened) {
      toast.error(
        "Created the file, but could not open it in an external editor.",
      );
    }
  } catch {
    toast.error(`Could not create "${args.name}".`);
  }
}

async function createFolderIn(args: {
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
  workspace: Workspace;
  directoryRelativePath: string;
  name: string;
  showCreated: (relativePath: string) => Promise<void>;
}): Promise<void> {
  try {
    const result = await args.rpc.call("createFolder", {
      rootId: args.workspace.rootId,
      directoryRelativePath: args.directoryRelativePath,
      name: args.name,
    });
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    await args.showCreated(result.relativePath);
  } catch {
    toast.error(`Could not create folder "${args.name}".`);
  }
}

function TreeRow({
  entry,
  depth,
  workspace,
  tree,
  chatTargets,
  activeThreadId,
}: {
  entry: TreeEntry;
  depth: number;
  workspace: Workspace;
  tree: TreeModel;
  chatTargets: readonly ChatTarget[];
  activeThreadId: string | null;
}) {
  const overlayNavigate = useBbNavigate();
  const { threadId } = useBbContext();
  const rpc = useRpc<typeof rpcContract>();
  const isDir = entry.kind === "directory";
  const isOpen = isDir && tree.expanded.has(entry.relativePath);
  const isSelected = tree.selected === entry.relativePath;
  const childState = isOpen ? tree.dirs[entry.relativePath] : undefined;
  // A row git would not track is dimmed the way an editor draws an ignored
  // path, and says so in the tooltip. A label on every ignored row would cost
  // the name the narrow rail needs.
  const isIgnored = entry.gitIgnored === true;
  const rowRef = useRef<HTMLButtonElement>(null);
  const [nameDialog, setNameDialog] = useState<null | "file" | "folder" | "rename">(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  // A reveal can land far below the fold, so bring the row into view once it
  // becomes the selected one.
  useEffect(() => {
    if (!isSelected) return;
    rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [isSelected]);

  const onActivate = () => {
    tree.setSelected(entry.relativePath);
    if (isDir) {
      tree.toggleDir(entry.relativePath);
      return;
    }
    const navigation = surfaceNavigation(threadId);
    const opened = openWorkspaceFile(
      navigation,
      workspace,
      entry.relativePath,
      (message) => {
        void rpc.call("clientLog", { message }).catch(() => undefined);
      },
    );
    if (!opened)
      toast.error(
        navigation === null
          ? "Open a thread or New Thread page to preview files."
          : "Could not open the file preview.",
      );
  };

  const addToChat = (targetKey: string) => {
    if (
      !requestAddToChat(
        targetKey,
        absolutePathOf(workspace, entry.relativePath),
      )
    ) {
      toast.error("That chat draft is no longer open.");
    }
  };

  const osPath = {
    rootId: workspace.rootId,
    relativePath: entry.relativePath,
  };

  const openInFinder = () => {
    void rpc
      .call("revealInExplorer", osPath)
      .then((result) => {
        if (!result.ok) toast.error(result.message);
      })
      .catch(() => {
        toast.error("Could not open the file manager.");
      });
  };

  const createFile = () => setNameDialog("file");
  const createFolder = () => setNameDialog("folder");

  const deleteEntry = () => {
    void rpc
      .call("deleteEntry", {
        rootId: workspace.rootId,
        relativePath: entry.relativePath,
      })
      .then(async (result) => {
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        await tree.forgetPath(result.relativePath);
      })
      .catch(() => {
        toast.error(`Could not delete "${entry.name}".`);
      });
  };

  const deleteThisEntry = () => {
    if (tree.confirmDelete) {
      setDeleteOpen(true);
      return;
    }
    deleteEntry();
  };

  const renameThisEntry = (newName: string) => {
    void rpc
      .call("renameEntry", {
        rootId: workspace.rootId,
        relativePath: entry.relativePath,
        newName,
      })
      .then(async (result) => {
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        await tree.forgetPath(result.relativePath);
      })
      .catch(() => {
        toast.error(`Could not rename "${entry.name}".`);
      });
  };

  const submitName = (name: string) => {
    if (nameDialog === "rename") {
      renameThisEntry(name);
      return;
    }
    if (nameDialog === "file") {
      void createAndOpenFile({
        rpc,
        navigate: overlayNavigate,
        workspace,
        directoryRelativePath: directoryOf(entry),
        name,
        showCreated: tree.showCreated,
      });
      return;
    }
    if (nameDialog === "folder") {
      void createFolderIn({
        rpc,
        workspace,
        directoryRelativePath: directoryOf(entry),
        name,
        showCreated: tree.showCreated,
      });
    }
  };

  const findInFolder = () => {
    if (!isDir) return;
    requestFindInFolder(workspace.rootId, entry.relativePath);
  };

  const menuActions: MenuAction[] = [
    ...chatTargets.map(
      (target): MenuAction => ({
        key: `chat:${target.key}`,
        label:
          chatTargets.length === 1
            ? "Add to chat"
            : `Add to ${targetLabel(target, activeThreadId)}`,
        icon: "MessageSquarePlus",
        priority: 10,
        onSelect: () => addToChat(target.key),
      }),
    ),
    {
      key: "open-in-file-manager",
      label: "Open in file manager",
      icon: "FolderOpen",
      priority: 20,
      onSelect: openInFinder,
    },
    ...(isDir
      ? [
          {
            key: "search-in-folder",
            label: "Search in this folder",
            icon: "Search",
            priority: 30,
            onSelect: findInFolder,
          } satisfies MenuAction,
        ]
      : []),
    {
      key: "create-file",
      label: "Create file",
      icon: "FileText",
      priority: 40,
      onSelect: createFile,
    },
    {
      key: "create-folder",
      label: "Create folder",
      icon: "FolderPlus",
      priority: 50,
      onSelect: createFolder,
    },
    {
      key: "rename",
      label: isDir ? "Rename folder" : "Rename file",
      icon: "EditFile",
      priority: 60,
      onSelect: () => setNameDialog("rename"),
    },
    {
      key: "copy-relative-path",
      label: "Copy relative path",
      icon: "Copy",
      priority: 70,
      onSelect: () => {
        copyPathToClipboard(entry.relativePath, "Relative path copied");
      },
    },
    {
      key: "copy-path",
      label: "Copy path",
      icon: "Copy",
      priority: 80,
      onSelect: () => {
        copyPathToClipboard(
          absolutePathOf(workspace, entry.relativePath),
          "Path copied",
        );
      },
    },
    {
      key: "delete",
      label: isDir ? "Delete folder" : "Delete file",
      icon: "Trash2",
      priority: 90,
      destructive: true,
      onSelect: deleteThisEntry,
    },
  ];

  return (
    <div>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <button
            {...{ [OWN_CONTEXT_MENU_ATTR]: "" }}
            ref={rowRef}
            type="button"
            onClick={onActivate}
            title={
              isIgnored
                ? `${entry.relativePath} — ignored by git`
                : entry.relativePath
            }
            className={cn(
              "flex w-full min-w-0 items-center gap-0.5 rounded-[3px] py-px pr-1 text-left text-[11px] leading-5",
              "hover:bg-state-hover",
              isSelected && "bg-state-active font-medium",
            )}
            style={{ paddingLeft: 4 + depth * 10 }}
          >
            <span
              className={cn(
                "flex size-3 shrink-0 items-center justify-center text-muted-foreground",
                isIgnored && "opacity-50",
              )}
            >
              {isDir ? (
                <Icon
                  name={isOpen ? "ChevronDown" : "ChevronRight"}
                  className="size-2.5"
                />
              ) : null}
            </span>
            {isDir ? null : (
              <FileTypeIcon
                name={entry.name}
                className={cn("size-3", isIgnored && "opacity-45")}
              />
            )}
            <span
              className={cn(
                "min-w-0 flex-1 truncate",
                isIgnored && "text-muted-foreground/50",
              )}
            >
              {entry.name}
            </span>
          </button>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-56">
          {byPriority(menuActions).map((action) => (
            <ContextMenuItem
              key={action.key}
              disabled={action.disabled}
              title={action.title}
              onSelect={action.onSelect}
              className={
                action.destructive
                  ? "text-destructive focus:text-destructive"
                  : undefined
              }
            >
              <Icon name={action.icon} className="size-4" />
              {action.label}
            </ContextMenuItem>
          ))}
        </ContextMenuContent>
      </ContextMenu>
      <NameDialog
        open={nameDialog !== null}
        onOpenChange={(open) => {
          if (!open) setNameDialog(null);
        }}
        title={
          nameDialog === "rename"
            ? `Rename ${isDir ? "folder" : "file"}`
            : nameDialog === "folder"
              ? "New folder"
              : "New file"
        }
        description={
          nameDialog === "rename"
            ? `Current name: ${entry.name}`
            : `In ${directoryOf(entry) === "" ? workspace.rootName : directoryOf(entry)}`
        }
        label={
          nameDialog === "rename"
            ? "New name"
            : nameDialog === "folder"
              ? "Folder name"
              : "File name"
        }
        initialValue={nameDialog === "rename" ? entry.name : ""}
        confirmLabel={nameDialog === "rename" ? "Rename" : "Create"}
        onSubmit={submitName}
      />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${isDir ? "folder" : "file"}?`}
        description={`Delete "${entry.name}"${isDir ? " and everything inside" : ""}? This cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={deleteEntry}
      />
      {isOpen && childState?.status === "loading" ? (
        <p
          className="py-0.5 pr-1 text-[11px] text-muted-foreground"
          style={{ paddingLeft: 20 + (depth + 1) * 10 }}
        >
          …
        </p>
      ) : null}
      {isOpen && childState?.status === "error" ? (
        <p
          className="py-0.5 pr-1 text-[11px] text-destructive"
          style={{ paddingLeft: 20 + (depth + 1) * 10 }}
        >
          {childState.message}
        </p>
      ) : null}
      {isOpen && childState?.status === "ready"
        ? childState.entries.map((child) => (
            <TreeRow
              key={child.relativePath}
              entry={child}
              depth={depth + 1}
              workspace={workspace}
              tree={tree}
              chatTargets={chatTargets}
              activeThreadId={activeThreadId}
            />
          ))
        : null}
    </div>
  );
}

export function FileExplorerBody({ tree }: { tree: TreeModel }) {
  const overlayNavigate = useBbNavigate();
  const rpc = useRpc<typeof rpcContract>();
  const { threadId } = useBbContext();
  const chatTargets = useSyncExternalStore(
    subscribeChatTargets,
    getChatTargets,
    getChatTargets,
  );
  const [nameDialog, setNameDialog] = useState<null | "file" | "folder">(null);

  if (tree.settingsLoading) {
    return (
      <p className="px-2 py-3 text-[11px] text-muted-foreground">Loading folder…</p>
    );
  }
  const workspace = tree.active;
  if (workspace === null) {
    return (
      <p className="px-2 py-3 text-[11px] text-muted-foreground">
        Choose a folder above.
      </p>
    );
  }

  const createFileInRoot = () => setNameDialog("file");
  const createFolderInRoot = () => setNameDialog("folder");

  const submitRootName = (name: string) => {
    if (nameDialog === "file") {
      void createAndOpenFile({
        rpc,
        navigate: overlayNavigate,
        workspace,
        directoryRelativePath: "",
        name,
        showCreated: tree.showCreated,
      });
      return;
    }
    if (nameDialog === "folder") {
      void createFolderIn({
        rpc,
        workspace,
        directoryRelativePath: "",
        name,
        showCreated: tree.showCreated,
      });
    }
  };

  const openInFinder = () => {
    void rpc
      .call("revealInExplorer", {
        rootId: workspace.rootId,
        relativePath: "",
      })
      .then((result) => {
        if (!result.ok) toast.error(result.message);
      })
      .catch(() => {
        toast.error("Could not open the file manager.");
      });
  };

  const rootMenuActions: MenuAction[] = [
    {
      key: "create-file",
      label: "Create file",
      icon: "FileText",
      priority: 10,
      onSelect: createFileInRoot,
    },
    {
      key: "create-folder",
      label: "Create folder",
      icon: "FolderPlus",
      priority: 20,
      onSelect: createFolderInRoot,
    },
    {
      key: "open-in-file-manager",
      label: "Open in file manager",
      icon: "FolderOpen",
      priority: 30,
      onSelect: openInFinder,
    },
    {
      key: "copy-relative-path",
      label: "Copy relative path",
      icon: "Copy",
      priority: 40,
      disabled: true,
      title: "The folder itself has no relative path.",
    },
    {
      key: "copy-path",
      label: "Copy path",
      icon: "Copy",
      priority: 50,
      onSelect: () => {
        copyPathToClipboard(absolutePathOf(workspace, ""), "Path copied");
      },
    },
  ];

  const root = tree.dirs[""];
  return (
    <div className="min-h-0 flex-1 overflow-auto py-1">
      {tree.isRerooted ? (
        <div
          role="status"
          className="mx-1.5 mb-1 flex items-start gap-1 rounded-[3px] bg-state-hover px-1.5 py-1 text-[10px]"
        >
          <Icon name="ArrowTurnBackward" className="mt-px size-3 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="truncate" title={workspace.rootPath}>
              Showing {workspace.rootName} outside the pinned folder
            </p>
            {tree.pinned !== null ? (
              <p className="truncate text-muted-foreground" title={tree.pinned.rootPath}>
                Pinned: {tree.pinned.rootName}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="Back to pinned folder"
            onClick={() => void tree.reload()}
            className="shrink-0 underline underline-offset-2 hover:text-foreground"
          >
            Back
          </button>
        </div>
      ) : null}
      <div className="flex w-full items-center justify-between px-1.5 py-0.5">
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <button
              {...{ [OWN_CONTEXT_MENU_ATTR]: "" }}
              type="button"
              aria-label={
                tree.isRerooted
                  ? `Back to pinned folder ${tree.pinned?.rootName ?? ""}`.trim()
                  : `Reload folder ${workspace.rootName}`
              }
              className="flex items-center gap-1 text-left text-[11px] font-medium text-muted-foreground"
              onClick={() => void tree.reload()}
              title={
                tree.isRerooted
                  ? `${workspace.rootPath} — click to return to the pinned folder`
                  : workspace.rootPath
              }
            >
              <Icon
                name={tree.isRerooted ? "ArrowTurnBackward" : "FolderGit"}
                className="size-3 shrink-0"
              />
              <span className="min-w-0 truncate">{workspace.rootName}</span>
            </button>
          </ContextMenuTrigger>
          <ContextMenuContent className="w-56">
            {byPriority(rootMenuActions).map((action) => (
              <ContextMenuItem
                key={action.key}
                disabled={action.disabled}
                title={action.title}
                onSelect={action.onSelect}
                className={
                  action.destructive
                    ? "text-destructive focus:text-destructive"
                    : undefined
                }
              >
                <Icon name={action.icon} className="size-4" />
                {action.label}
              </ContextMenuItem>
            ))}
          </ContextMenuContent>
        </ContextMenu>
        <button
          type="button"
          aria-label="Reload folder"
          title="Reload folder"
          className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-state-hover"
          onClick={() => void tree.reload()}
        >
          <Icon name="RotateCcw" className="size-3" />
        </button>
      </div>
      {root?.status === "error" ? (
        <p role="alert" className="px-2 text-[11px] text-destructive">{root.message}</p>
      ) : null}
      {root?.status === "ready"
        ? root.entries.map((entry) => (
            <TreeRow
              key={entry.relativePath}
              entry={entry}
              depth={0}
              workspace={workspace}
              tree={tree}
              chatTargets={chatTargets}
              activeThreadId={threadId}
            />
          ))
        : null}
      <NameDialog
        open={nameDialog !== null}
        onOpenChange={(open) => {
          if (!open) setNameDialog(null);
        }}
        title={nameDialog === "folder" ? "New folder" : "New file"}
        description={`In ${workspace.rootName}`}
        label={nameDialog === "folder" ? "Folder name" : "File name"}
        confirmLabel="Create"
        onSubmit={submitRootName}
      />
    </div>
  );
}
