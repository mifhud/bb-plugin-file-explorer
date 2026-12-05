import { useMemo, useState, type ReactNode } from "react";
import { FileTypeIcon } from "@/components/FileTypeIcon";
import { Icon } from "@/components/ui/icon";
import { buildSearchTree, type SearchTreeNode } from "@/lib/search-result-tree";
import type { FileGroup } from "@/hooks/useSearchInFiles";
import type { FileSearchMatch } from "../shared";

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

/** One file's matching lines, with its per-file replace action. */
export function SearchResultGroup({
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
 * Tree layout for the same results: folders collapse, files keep the count and
 * replace action they carry in the list. Grouping is derived from each file's
 * relative path, so a folder shows up even when its only matches are deeper.
 */
export function SearchResultTree({
  groups,
  disabled,
  onOpen,
  onReplaceFile,
}: {
  groups: readonly FileGroup[];
  disabled: boolean;
  onOpen: (match: FileSearchMatch) => void;
  onReplaceFile: (relativePath: string) => void;
}) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const nodes = useMemo(() => buildSearchTree(groups), [groups]);

  const toggleFolder = (path: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const renderNodes = (
    items: readonly SearchTreeNode<FileGroup>[],
    depth: number,
  ): ReactNode =>
    items.map((node) => {
      if (node.kind === "file") {
        return (
          <div key={`file:${node.path}`} style={{ paddingLeft: depth * 10 }}>
            <SearchResultGroup
              group={node.group}
              disabled={disabled}
              onOpen={onOpen}
              onReplaceFile={onReplaceFile}
            />
          </div>
        );
      }
      const isCollapsed = collapsed.has(node.path);
      return (
        <div key={`folder:${node.path}`}>
          <button
            type="button"
            aria-expanded={!isCollapsed}
            title={node.path}
            onClick={() => toggleFolder(node.path)}
            className="flex w-full min-w-0 items-center gap-1 rounded-[3px] py-0.5 pr-1.5 text-left text-[11px] hover:bg-state-hover"
            style={{ paddingLeft: 6 + depth * 10 }}
          >
            <Icon
              name={isCollapsed ? "ChevronRight" : "ChevronDown"}
              className="size-2.5 shrink-0 text-muted-foreground"
            />
            <Icon name="Folder" className="size-3 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate font-medium">{node.name}</span>
            <span
              title={`${node.lineCount} matching ${node.lineCount === 1 ? "line" : "lines"} in this folder`}
              className="shrink-0 rounded-full bg-state-hover px-1.5 text-[9px] leading-4 text-muted-foreground"
            >
              {node.lineCount}
            </span>
          </button>
          {isCollapsed ? null : renderNodes(node.children, depth + 1)}
        </div>
      );
    });

  return <>{renderNodes(nodes, 0)}</>;
}
