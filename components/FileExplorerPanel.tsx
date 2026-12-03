import { FileExplorerBody } from "@/components/FileExplorerBody";
import {
  FileExplorerSearchBox,
  FileExplorerSearchResults,
} from "@/components/FileExplorerSearch";
import { useFileSearch } from "@/hooks/useFileSearch";
import { useWorkspaceTree } from "@/hooks/useWorkspaceTree";
import type { Workspace } from "../shared";

export function FileExplorerPanel({
  root,
  refreshToken = 0,
}: {
  root: Workspace | null;
  refreshToken?: number;
}) {
  const tree = useWorkspaceTree(root, refreshToken);
  const search = useFileSearch(tree);
  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <FileExplorerSearchBox search={search} disabled={root === null} />
      {/* The results take the tree's place rather than covering it: the rail
          is narrow, and a dropdown there hides the thing being searched. */}
      {search.isActive ? (
        <FileExplorerSearchResults search={search} />
      ) : (
        <FileExplorerBody tree={tree} />
      )}
    </div>
  );
}
