import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { rpcContract } from "./contract";
import { hostContract } from "./host-contract";
import {
  ALL_SEARCH_RESULT_LIMIT,
  DEFAULT_SEARCH_RESULT_LIMIT,
  MAX_SEARCH_RESULT_LIMIT,
  MIN_SEARCH_RESULT_LIMIT,
} from "./lib/search-limit";
import type { PathProbe } from "./src/reveal";
import { createFile } from "./src/create-file";
import { createFolder } from "./src/create-folder";
import { deleteEntry } from "./src/delete-entry";
import { renameEntry } from "./src/rename-entry";
import { revealInExplorer } from "./src/os-actions";
import { resolveRoot } from "./src/roots";
import { invalidateListings, listDir } from "./src/listing";
import {
  makeSearchRootsGetter,
  resolveInRoot,
  resolveFileAnchors,
  resolveInWorkspace,
  resolvePaths,
  searchFiles,
  searchFilesInRoot,
} from "./src/reveal";
import { listRootChoices, workspaceForProject, workspaceForThread } from "./src/workspace";
import {
  replaceInFiles,
  type HostFileStore,
} from "./src/search-in-files";

export { rpcContract } from "./contract";

export default async function plugin(bb: BbPluginApi): Promise<void> {
  bb.log.info("loaded");
  const host = bb.hosts.experimental_client({ contract: hostContract });
  const probe: PathProbe = (hostId, rootPath, relativePath) =>
    host.call("statPath", { rootPath, relativePath }, { hostId });
  const onThisComputer = async (rootId: string): Promise<boolean> => {
    const root = resolveRoot(rootId);
    if (root === undefined) throw new Error("The folder list is out of date. Pick the folder again.");
    const config = await bb.sdk.system.config();
    return root.hostId === config.primaryHostId;
  };

  /**
   * The host slice a replace reads and writes through. Built per call so the
   * `hostId` and `rootPath` a root resolved to are what the host confines every
   * read and write to. Search does not come through here: ripgrep runs on the
   * host, inside the root, and only rows travel back.
   */
  const hostFileStore = (hostId: string, rootPath: string): HostFileStore => ({
    read: async (absolutePath) => {
      const result = await bb.sdk.files.read({ hostId, path: absolutePath, rootPath });
      return {
        content: result.content,
        contentEncoding: result.contentEncoding,
        sha256: result.sha256,
        sizeBytes: result.sizeBytes,
      };
    },
    write: async ({ absolutePath, content, expectedSha256 }) => {
      const result = await bb.sdk.files.write({
        hostId,
        path: absolutePath,
        rootPath,
        content,
        contentEncoding: "utf8",
        expectedSha256,
      });
      return result.outcome === "written";
    },
  });

  const settings = bb.settings.define({
    openByDefault: {
      type: "boolean",
      label: "Show the pinned File Explorer when BB opens",
      description:
        "On small screens the rail stays closed until you open it.",
      default: true,
    },
    confirmDelete: {
      type: "boolean",
      label: "Confirm before deleting files and folders",
      default: true,
    },
    showSkipped: {
      type: "boolean",
      label: "Show skipped files and folders",
      description:
        "Reveals .DS_Store and the folder names you add under " +
        "\"Folders to hide\". Nothing else is hidden.",
    },
    ignoredFolders: {
      type: "string",
      label: "Folders to hide (one name per line)",
      description:
        "Folder names hidden in the tree and content search, at any depth. " +
        "Matches the exact folder name, not a glob.",
      default: "",
      experimental_multiline: true,
    },
    searchResultLimit: {
      type: "number",
      label: "Matching lines to show in text search",
      description:
        "Used when Show all is off. The Search text tab lists this many matching lines; " +
        `Show more loads another batch of the same size, up to ${MAX_SEARCH_RESULT_LIMIT}.`,
      default: DEFAULT_SEARCH_RESULT_LIMIT,
      experimental_schema: z
        .number()
        .int()
        .min(MIN_SEARCH_RESULT_LIMIT)
        .max(MAX_SEARCH_RESULT_LIMIT),
    },
    searchShowAll: {
      type: "boolean",
      label: "Show all matching lines in text search",
      description:
        "Loads every match instead of a first batch, up to " +
        `${ALL_SEARCH_RESULT_LIMIT.toLocaleString("en-US")} lines for safety. ` +
        "Large repositories can be slow; the batch size setting is ignored.",
      default: false,
    },
    treeRoot: {
      type: "string",
      label: "Folder for personal (non-project) threads",
      description:
        "Absolute path or ~/ path, for example ~/Documents. Project threads always show their project workspace.",
      default: "",
    },
    searchRoots: {
      type: "string",
      label: "Folders to search for paths in chat (one per line)",
      description:
        "Each folder and its immediate subfolders are searched, so paths outside your project still resolve. Example: ~/Documents",
      default: "~/Documents",
    },
  });

  const getSearchRoots = makeSearchRootsGetter(async () => {
    const values = await settings.get();
    return typeof values.searchRoots === "string" ? values.searchRoots : undefined;
  });

  const getTreeRoot = async (): Promise<string | undefined> => {
    const values = await settings.get();
    const root = typeof values.treeRoot === "string" ? values.treeRoot.trim() : "";
    return root === "" ? undefined : root;
  };

  const getIgnoredDirs = async (): Promise<Set<string>> => {
    const values = await settings.get();
    const raw = typeof values.ignoredFolders === "string" ? values.ignoredFolders : "";
    return new Set(raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean));
  };
  bb.rpc.register(rpcContract, {
    listRootChoices: async (input) => ({
      choices: await listRootChoices(bb, input, await getTreeRoot()),
    }),
    resolveInRoot: async (input) =>
      resolveInRoot(bb, input, getSearchRoots, probe, await getIgnoredDirs()),
    searchFilesInRoot: async (input) =>
      searchFilesInRoot(bb, input, await getIgnoredDirs()),
    workspaceForThread: async ({ threadId }) =>
      workspaceForThread(bb, threadId, await getTreeRoot()),
    workspaceForProject: async ({ projectId }) =>
      workspaceForProject(bb, projectId, await getTreeRoot()),
    resolveInWorkspace: async (input) => {
      const ignoredDirs = await getIgnoredDirs();
      const result = await resolveInWorkspace(bb, input, getSearchRoots, probe, ignoredDirs);
      bb.log.info(
        `reveal ${JSON.stringify(input.path)} -> ${
          result.ok ? `${result.relativePath} (root ${result.root?.rootName ?? "thread"})` : result.message
        }`,
      );
      return result;
    },
    clientLog: ({ message }) => {
      bb.log.info(`client: ${message}`);
      return { ok: true };
    },
    resolvePaths: async (input) => {
      const ignoredDirs = await getIgnoredDirs();
      const result = await resolvePaths(bb, input, getSearchRoots, probe, ignoredDirs);
      bb.log.info(
        `resolvePaths: ${input.paths.length} candidates -> ${result.known.length} known`,
      );
      return result;
    },
    searchFiles: async (input) => {
      const ignoredDirs = await getIgnoredDirs();
      const result = await searchFiles(bb, input, getSearchRoots, ignoredDirs);
      bb.log.info(
        `searchFiles ${JSON.stringify(input.query)} -> ${result.hits.length} hits`,
      );
      return result;
    },
    resolveFileAnchors: async (input) => {
      const ignoredDirs = await getIgnoredDirs();
      const result = await resolveFileAnchors(bb, input, getSearchRoots, probe, ignoredDirs);
      for (const fix of result.fixes) {
        bb.log.info(`anchor fix ${JSON.stringify(fix.text)}: ${fix.href} -> ${fix.absolutePath}`);
      }
      return result;
    },
    listDir: (input) => listDir(input, ({ hostId, ...request }) =>
      host.call("listDirectory", request, { hostId })),
    revealInExplorer: async (input) => {
      if (!await onThisComputer(input.rootId)) return { ok: false, message: "This item is on another computer. Open it from that computer." };
      return revealInExplorer(input);
    },
    createFile: async (input) => {
      const result = await createFile(bb, host, input);
      if (result.ok) invalidateListings(input.rootId);
      return result;
    },
    createFolder: async (input) => {
      const result = await createFolder(bb, host, input);
      if (result.ok) invalidateListings(input.rootId);
      return result;
    },
    deleteEntry: async (input) => {
      const result = await deleteEntry(bb, host, input);
      if (result.ok) invalidateListings(input.rootId);
      return result;
    },
    renameEntry: async (input) => {
      const result = await renameEntry(bb, host, input);
      if (result.ok) invalidateListings(input.rootId);
      return result;
    },
    searchInFiles: async (input) => {
      const root = resolveRoot(input.rootId);
      if (root === undefined) {
        throw new Error("The folder list is out of date. Reopen File Explorer and try again.");
      }
      const result = await host.call("searchInFiles", {
        rootPath: root.rootPath,
        query: input.query,
        matchCase: input.matchCase,
        wholeWord: input.wholeWord,
        useRegex: input.useRegex,
        limit: input.limit,
        ignoredFolders: [...await getIgnoredDirs()],
        include: input.include,
        exclude: input.exclude,
      }, { hostId: root.hostId });
      bb.log.info(
        `searchInFiles ${JSON.stringify(input.query)} -> ${result.matches.length} matches in ${result.filesWithMatches} files`,
      );
      return result;
    },
    replaceInFiles: async (input) => {
      const root = resolveRoot(input.rootId);
      if (root === undefined) {
        return { ok: false as const, message: "The folder list is out of date. Reopen File Explorer and try again." };
      }
      const result = await replaceInFiles(
        hostFileStore(root.hostId, root.rootPath),
        root.rootPath,
        input,
      );
      if (result.ok) {
        invalidateListings(input.rootId);
        bb.log.info(
          `replaceInFiles ${JSON.stringify(input.query)} -> ${result.totalReplaced} replacements in ${result.files.length} files`,
        );
      }
      return result;
    },
  });

  bb.onDispose(() => {
    bb.log.info("disposed");
  });
}
