# File Explorer

A [BB](https://getbb.app) plugin that keeps a file explorer open across threads. Choose a project source or thread workspace as its pinned folder. The tree stays mounted while you navigate; opening a thread in another project switches the tree to that project's folder, and the New Thread page keeps your pinned choice.

## Install

```
bb plugin install git:https://github.com/mifhud/bb-plugin-file-explorer.git@semver:^0.1.0
```

Or search **File Explorer** in BB Community.

## Use

- The rail carries two tabs — **Files** and **Search text**. Switch between name/path search and content search + replace with the tab buttons above the tree.
- Type in the search box to find a file by name, by part of its path, or by a path you paste. Arrow keys move, Enter selects the file in the tree and opens its preview on a thread or New Thread page; the tree re-roots if the file lives in another project. Enter with nothing in the list falls back to resolving the text as written, which also covers folders.
- Choose the pinned folder from the selector above search. Project sources and the current thread workspace are listed; the choice survives BB restarts. Opening a thread in another project follows that project's folder; the New Thread page keeps your pinned choice. A search hit or chat path can temporarily show another folder — the tree shows a banner with a **Back** action to return to the pinned folder.
- Use the File Explorer button in the sidebar footer to show or hide the tree on any BB page. The thread header and New thread composer also provide a button.
- Drag the tree's left edge to resize it. Double-click the edge to reset the width.
- `File Explorer: find a file` in the command palette opens the panel on the Files tab with the search box focused.
- `File Explorer: open panel` in the command palette opens the panel at the pinned root.
- Files show Seti-style type icons (markdown, JSON, git, `.env`, README, TypeScript, …), as in Cursor. Folders keep only the chevron.
- In a thread or on the New Thread page, click a file to open BB's default preview.
- Right-click to add the absolute path to an open chat draft, create a file or folder, rename or delete a file or folder, copy a relative or absolute path, or reveal it in the system file manager. When several drafts are open, choose the target in the file menu. Right-click the root name at the top of the tree to create the file there. Create and rename use a dialog that validates the name in place; delete asks for confirmation. A newly created file opens in the external editor so you can paste into it. Deleting a folder removes it recursively.
- Click the reload button (↻) next to the folder selector to reload both the folder list and the current tree contents.
- Paths written in chat can jump the tree to that file, and so do bare file names like `AGENTS-base.md`. Search roots (default `~/Documents`) cover folders outside the current checkout.
- Git-ignored files appear dimmed in the tree with a tooltip noting they are ignored.

Open in file manager reveals the item in the system file manager: `open -R` on macOS, `explorer /select` on Windows, and `xdg-open` on the containing folder on Linux. This action is available for items on this computer.

Content search shows matching lines grouped by file. Replace asks for confirmation before writing. The first 500 matching lines are listed by default; **Show more** loads another batch (up to 5,000). Turn on **Show all matching lines in text search** to load every match instead, up to 20,000 for safety.

## Settings

```
bb plugin config file-explorer
```

- **Show the pinned File Explorer when BB opens** — tree is visible on BB startup (default: on). On small screens the rail stays closed until you open it.
- **Confirm before deleting files and folders** — safety dialog before destructive operations (default: on)
- **Show skipped files and folders** — reveal `.DS_Store` and the folder names you add under "Folders to hide"
- **Folder for personal (non-project) threads** — set `~/Documents` to offer it as a pinned folder. Project sources and thread workspaces are also available in the folder selector. Project threads always show their project workspace.
- **Folders to hide (one name per line)** — folder names hidden in the tree and content search at any depth. The exact folder name is matched, not a glob. No folders are hidden until you add names (`.DS_Store` is always hidden).
- **Matching lines to show in text search** — first batch size for the Search text tab (default 500, range 50–5,000). **Show more** in the tab loads another batch of the same size, up to 5,000. Ignored when **Show all** is on.
- **Show all matching lines in text search** — load every match instead of a first batch, up to 20,000 for safety. Large repositories can be slow.
- **Folders to search for paths in chat (one per line)** — search roots for name-based resolution (default `~/Documents`)

## Develop

```bash
npm install
bb plugin build
bb plugin reload file-explorer
```

## Notes

This plugin is based on [bb-plugin-file-tree](https://github.com/fzrx-ego/bb-plugin-file-tree) by [fzrx-ego](https://github.com/fzrx-ego). It has been customized into a standalone **File Explorer** plugin under the `file-explorer` namespace, with added features such as chat path resolution, file content search and replace, git-ignore dimming, and persistent rail state across threads.
