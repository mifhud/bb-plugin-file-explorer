import { execFile, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { resolveRoot } from "./roots";
import { resolveUnderRoot } from "./paths";

const execFileAsync = promisify(execFile);

export type OsActionResult = { ok: true } | { ok: false; message: string };

export interface WorkspacePathInput {
  rootId: string;
  relativePath: string;
}

/**
 * This action always runs on this process's own machine (there is no
 * `hostId` to route by), so a root registered against a real workspace can be
 * resolved there. The relative path is lexically confined (no `..`/absolute
 * escapes); symlinks are followed, so "Open in Explorer" on an in-tree link
 * opens the link's target — the link entry itself stays inside the workspace.
 */
function resolveExisting(input: WorkspacePathInput): string {
  const root = resolveRoot(input.rootId);
  if (root === undefined) {
    throw new Error("The folder list is out of date. Reopen File Explorer and try again.");
  }
  return resolveUnderRoot(root.rootPath, input.relativePath);
}

function fail(cause: unknown, fallback: string): OsActionResult {
  const message = cause instanceof Error ? cause.message : fallback;
  return { ok: false, message };
}

let cachedWsl: boolean | undefined;
function isWsl(): boolean {
  if (cachedWsl !== undefined) return cachedWsl;
  if (process.platform !== "linux") {
    cachedWsl = false;
    return false;
  }
  try {
    cachedWsl = readFileSync("/proc/sys/kernel/osrelease", "utf8").includes("microsoft");
  } catch {
    cachedWsl = false;
  }
  return cachedWsl;
}

/** Launch a GUI app without waiting on its (unreliable) exit code. */
function spawnDetached(command: string, args: string[]): void {
  const proc = spawn(command, args, { detached: true, stdio: "ignore" });
  proc.unref();
}

/**
 * Reveal the item in the desktop file manager (Finder / Explorer / Files).
 * `open -R` and `explorer /select` select the file in its parent folder;
 * Linux has no portable "select" call, so `xdg-open` opens the parent folder.
 */
export async function revealInExplorer(
  input: WorkspacePathInput,
): Promise<OsActionResult> {
  let absolute: string;
  try {
    absolute = await resolveExisting(input);
  } catch (cause) {
    return fail(cause, "That path is not on disk.");
  }

  try {
    if (process.platform === "darwin") {
      await execFileAsync("open", ["-R", absolute]);
      return { ok: true };
    }
    if (process.platform === "win32") {
      spawnDetached("explorer", [`/select,${absolute}`]);
      return { ok: true };
    }
    if (await isWsl()) {
      const { stdout } = await execFileAsync("wslpath", ["-w", absolute]);
      const winPath = stdout.trim();
      spawnDetached("/mnt/c/Windows/explorer.exe", [`/select,${winPath}`]);
      return { ok: true };
    }
    // xdg-open on a file launches the file's default app, not its folder.
    // Open the containing folder so the action reveals rather than edits.
    const target = await stat(absolute);
    await execFileAsync("xdg-open", [
      target.isDirectory() ? absolute : path.dirname(absolute),
    ]);
    return { ok: true };
  } catch (cause) {
    return fail(cause, "Could not open the file manager.");
  }
}

