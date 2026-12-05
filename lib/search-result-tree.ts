/**
 * Nest Search text result groups under the folders their relative paths name.
 * A folder appears even when no match lives directly in it, so the hierarchy
 * reads like the file tree. Folders come before files, each sorted by name.
 */
export interface SearchFolderNode<T> {
  kind: "folder";
  name: string;
  /** Folder path relative to the pinned root. */
  path: string;
  /** Matching lines in this folder and everything below it. */
  lineCount: number;
  children: SearchTreeNode<T>[];
}

export interface SearchFileNode<T> {
  kind: "file";
  name: string;
  /** File path relative to the pinned root. */
  path: string;
  group: T;
}

export type SearchTreeNode<T> = SearchFolderNode<T> | SearchFileNode<T>;

interface GroupLike {
  relativePath: string;
  matches: readonly unknown[];
}

interface MutableFolder<T> {
  name: string;
  path: string;
  lineCount: number;
  folders: Map<string, MutableFolder<T>>;
  files: T[];
}

function fileNameOf(relativePath: string): string {
  const cut = relativePath.lastIndexOf("/");
  return cut === -1 ? relativePath : relativePath.slice(cut + 1);
}

/** Case-insensitive, numeric-aware ordering so `file2` lands before `file10`. */
const byName = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });

export function buildSearchTree<T extends GroupLike>(
  groups: readonly T[],
): SearchTreeNode<T>[] {
  const makeFolder = (name: string, path: string): MutableFolder<T> => ({
    name,
    path,
    lineCount: 0,
    folders: new Map(),
    files: [],
  });
  const root = makeFolder("", "");

  for (const group of groups) {
    const segments = group.relativePath.split("/").filter((segment) => segment !== "");
    segments.pop(); // the file name is the leaf, not a folder
    let folder = root;
    for (const segment of segments) {
      const path = folder.path === "" ? segment : `${folder.path}/${segment}`;
      let child = folder.folders.get(segment);
      if (child === undefined) {
        child = makeFolder(segment, path);
        folder.folders.set(segment, child);
      }
      child.lineCount += group.matches.length;
      folder = child;
    }
    folder.files.push(group);
  }

  const convert = (folder: MutableFolder<T>): SearchTreeNode<T>[] => {
    const folders: SearchFolderNode<T>[] = [...folder.folders.values()]
      .sort((a, b) => byName(a.name, b.name))
      .map((child) => ({
        kind: "folder",
        name: child.name,
        path: child.path,
        lineCount: child.lineCount,
        children: convert(child),
      }));
    const files: SearchFileNode<T>[] = [...folder.files]
      .sort((a, b) => byName(fileNameOf(a.relativePath), fileNameOf(b.relativePath)))
      .map((group) => ({
        kind: "file",
        name: fileNameOf(group.relativePath),
        path: group.relativePath,
        group,
      }));
    return [...folders, ...files];
  };

  return convert(root);
}
