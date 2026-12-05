import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildSearchTree,
  type SearchFolderNode,
} from "./search-result-tree";

const group = (relativePath: string, lines = 1) => ({
  relativePath,
  name: relativePath.slice(relativePath.lastIndexOf("/") + 1),
  matches: Array.from({ length: lines }, (_, index) => ({ line: index + 1 })),
});

const folderNames = (nodes: ReturnType<typeof buildSearchTree>) =>
  nodes.map((node) => `${node.kind}:${node.name}`);

test("groups files under the folders their paths name", () => {
  const nodes = buildSearchTree([
    group("src/z.ts"),
    group("src/components/A.tsx", 2),
    group("README.md"),
    group("src/b.ts"),
  ]);

  assert.deepEqual(folderNames(nodes), ["folder:src", "file:README.md"]);
  const src = nodes[0] as SearchFolderNode<ReturnType<typeof group>>;
  assert.equal(src.path, "src");
  assert.equal(src.lineCount, 4);
  assert.deepEqual(folderNames(src.children), [
    "folder:components",
    "file:b.ts",
    "file:z.ts",
  ]);
});

test("a folder that holds no direct match still carries its descendants' count", () => {
  const nodes = buildSearchTree([group("a/b/c.ts", 3)]);

  const a = nodes[0] as SearchFolderNode<ReturnType<typeof group>>;
  assert.equal(a.kind, "folder");
  assert.equal(a.name, "a");
  assert.equal(a.path, "a");
  assert.equal(a.lineCount, 3);

  const b = a.children[0] as SearchFolderNode<ReturnType<typeof group>>;
  assert.equal(b.path, "a/b");
  assert.equal(b.lineCount, 3);
  assert.deepEqual(folderNames(b.children), ["file:c.ts"]);
});

test("orders files case-insensitively with numbers in numeric order", () => {
  const nodes = buildSearchTree([
    group("pkg/file10.ts"),
    group("pkg/File2.ts"),
    group("pkg/apple.ts"),
  ]);

  const pkg = nodes[0] as SearchFolderNode<ReturnType<typeof group>>;
  assert.deepEqual(folderNames(pkg.children), [
    "file:apple.ts",
    "file:File2.ts",
    "file:file10.ts",
  ]);
});

test("empty results produce an empty tree", () => {
  assert.deepEqual(buildSearchTree([]), []);
});
