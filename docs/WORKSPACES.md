# Workspaces, projects and project `.env` files

DevPad++ organises work as a small tree:

```
Workspace
└── Project
    ├── note tabs (smart notes, documents, snippet libraries)
    ├── Settings tab (created on demand)
    └── .env tab (optional, one per project)
```

The sidebar order is **Workspace → Projects → Notes → Outline**.

## Workspaces and projects

- **Create a workspace** with the `+` beside the workspace selector. DevPad creates a starter
  project and note so the workspace is immediately usable.
- **Rename a workspace** with the pencil. **Delete** removes the workspace and every project and
  note inside it from DevPad; files on disk are not touched. The last workspace cannot be deleted.
- **Switch workspaces** with the selector. Each workspace remembers its active project.
- **Create a project** with the `+` beside Projects. Give it a name and, optionally, an absolute
  path to a `.env` file. A starter note is created.
- **Project settings** (the tune icon on a project row) renames the project or changes/clears its
  env path.
- **Switch projects** by clicking the row. Each project keeps its own tab list, tab order and
  active tab.
- **Delete a project** with the trash icon. The last project in a workspace cannot be deleted.
  Its notes are removed from DevPad; the `.env` file on disk is untouched.
- The key icon on a project row opens its `.env` tab. Closing that tab is safe; clicking the key
  again reopens it.

The workspace JSON stores the tree, note content and each project's `envPath`. It does **not**
store project env values. See [../src/renderer/model.js](../src/renderer/model.js) for
`normalizeWorkspace()`.

## The env tab

### Reading a file

- **Choose .env** opens a native file picker (desktop) and stores the absolute path on the project.
  The file is read automatically the next time the env tab opens.
- **Reload** reads the file again. If the editor has unsaved changes, DevPad asks before
  discarding them.
- **Open file** opens the configured path in the operating system's default editor.
- In the **browser preview** the renderer cannot read an absolute path directly. Use
  **Choose .env** to load a local file; **Save .env** downloads the edited copy.

### Editing

- Edit a key or value inline. The row becomes **Unsaved changes** until you click **Save .env**.
- **Add variable** appends `KEY=value` (keys must start with a letter or underscore; dots and
  hyphens are allowed afterwards).
- The quote action **comments out** a variable (`# KEY=value`); it can be restored with
  **uncomment**. Commented variables are muted/italic, show a `#` marker and a `Commented` badge.
- Generic comments (`# note`) and blank lines are displayed in a muted style and can be removed.
  Inline comments such as `KEY=value # note` remain attached to their line.
- Use the filter box to search keys, values and comments.
- Checkboxes select variables; **Copy selected** copies a `.env` snippet containing those
  variables (commented ones stay commented). **Copy all** copies the whole file text.
- Delete removes the line. Deleting is immediate in the editor; **Save .env** is required to
  change the file on disk.

### Format preservation

The parser supports:

- `KEY=value`, `export KEY=value`, `KEY="quoted value"`, `KEY='quoted value'`
- commented variables `# KEY=value`, `# export KEY=value`
- full-line comments, blank lines and unrecognised raw lines
- inline comments after unquoted or quoted values
- CRLF and LF line endings, with or without a trailing newline

Only lines you actually edit are re-encoded. Unchanged values keep their original quoting and
spacing, and comments/blank lines/order are preserved. The file writes back in the original line
ending style.

## Desktop integration and safety

Desktop channel details:

| Channel | Purpose |
| --- | --- |
| `dialog:pick-file` | Native file picker for `.env` files |
| `file:read-text` | Read an absolute path as UTF-8 (2 MB limit) |
| `file:write-text` | Write an absolute path as UTF-8 (2 MB limit) |

- Every handler validates the sender with `trusted(event)`.
- Paths must be absolute and cannot be relative to the app's working directory.
- Reads reject non-files and files larger than 2 MB; writes reject missing parent folders and
  content larger than 2 MB.
- Env values remain in the real file; DevPad never copies them into `workspace.json`.
- The browser preview uses a hidden file input and a Blob download instead of the IPC channels.
