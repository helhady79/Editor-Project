# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Flowlane is a Kanban web app: vanilla JS modules built with Vite, no UI framework. It works fully without an account (data in the browser) and optionally syncs to Supabase after an email-link sign-in.

`kanban.html` is the original single-file version, kept for reference. It isn't part of the build; don't edit it.

## Commands

```bash
npm install
npm run dev       # http://localhost:3000
npm test          # sync engine tests (node --test)
node --test --test-name-pattern="conflicting" tests/sync.test.js   # a single test
npm run build     # production build into dist/
npm run preview   # serve dist/ on port 3000
```

There is no configured linter, and the build does not catch a missing import of a function used at runtime. Check imports when moving code between modules.

Port 3000 is fixed on purpose: sign-in emails redirect to it, and browser data is stored per origin. Vite refuses to run a second dev server for the same project.

Cloud settings live in `.env.local` (gitignored; template in `.env.example`). Without them the account button is hidden and the app stays local-only.

## Architecture

`index.html` holds all static markup, dialogs and the SVG icon sprite (`<use href="#i-name"/>`). `src/main.js` wires events, then runs `init()` followed by `startCloud()`. Modules import each other circularly (e.g. `state.js` ↔ `render.js`), which is fine as long as imports are used inside functions and not at module top level.

**State (`src/state.js`).** Two globals with different lifetimes:
- `state` is persisted: `{ activeBoardId, theme, me, boards: [{ id, name, columns, tasks, activity }] }`. Only `state.js` may reassign it.
- `ui` is not persisted: current page, search, filters, sort.

`board()`, `task(id)` and `column(id)` only look in the active board. Tasks are one flat array per board, linked to columns by `colId`; a card's manual position is its order in that array, which is why `moveTask` splices.

**Mutation pattern.** Every undoable change follows `pushUndo()` → mutate `state` → `commit('activity text')`. `commit` logs, saves (debounced 250 ms) and calls `renderAll()`; it does not take the undo snapshot. Snapshots are the whole `state` as JSON (max 30), so an undo or a cloud pull replaces every object: don't hold references to boards or tasks across one. View-only changes (theme, current user, board switching, filters) skip undo and call `save()` and/or specific render functions.

**Rendering (`src/render.js`)** rebuilds `innerHTML` from state. Board elements are destroyed on each render, so board events are delegated from `#board` using `data-*` attributes; never attach listeners to individual cards or columns.

**Task dialog (`src/modal.js`).** Edits go to `draft`, a deep copy, and reach `state` only in `saveTaskModal()`.

**Cloud sync.** `src/sync.js` is the engine, with no DOM or Supabase code so it can be tested with a fake backend; `src/cloud.js` connects it to Supabase and the UI.
- The cloud copy is stored in separate tables: `workspaces` (settings and `revision`, one row per user), `boards`, `board_columns`, `tasks`, `checklist_items`, `comments`, `attachments`, `activity`. Row-level security limits each user to their own rows.
- The app never touches the tables directly. It calls two SQL functions, `load_workspace()` and `save_workspace(data, revision)`, which convert between the tables and the `state` shape. Each save replaces all of the user's boards in one transaction, so rows edited by hand in Supabase don't bump `revision` and are overwritten by the app's next save.
- A field the SQL functions don't know about is silently dropped on sync.
- `supabase/migrations/` mirrors what was applied to the project; add a new file for each change. `workspaces.old_data` is the pre-split backup and is unused.
- `revision` gives optimistic locking: an update only succeeds against the revision last seen. If both sides changed, sync stops until the user chooses a version, and the losing copy goes to localStorage `flowlane:v1:backup`.
- `supabase/setup.sql` creates the full schema in an empty project; keep it in step with the migrations.
- `flowlane:sync:<project URL>` in localStorage records whose data is on this device and whether it has unsynced edits. One user's boards must never be merged into another's account.
- `state.demo` marks untouched sample data, which is not merged into an account. `pushUndo()` clears it.
- Cloud data is never swapped in while a dialog is open or text is being edited (`canReplace`).

**Adding a task field:** update `mk` in `seed()`, `blankTask()` and `normaliseBoard()`, plus a migration that adds the column and updates both SQL functions.

## Gotchas

- **Escaping:** `activity[].text` and the message passed to `toast()` are inserted as raw HTML (so they can contain `<b>`). Wrap user text in `esc()` there and in every template. Anything loaded from storage, a file or the cloud must go through `normalise()` / `normaliseBoard()`, which sanitise it.
- **Column meaning comes from its title:** `kindOf()` classifies columns as todo/progress/done by regex on the title, falling back to position. Renaming a column can change dashboard counts and overdue status.
- **"Completed this week"** counts done tasks by `updatedAt`; there is no completion timestamp.
- **Dates:** `due` is a `YYYY-MM-DD` string, but `todayStr()` is the UTC date, so "today" can be off by one near local midnight.
- **Attachments** store only file name and size, never contents.
- **Team members and labels** are hardcoded in `src/constants.js`. "Working as" only sets the name on activity and comments; it is unrelated to the signed-in account.
- **Theming:** use the CSS variables in `:root`, with dark overrides in `html[data-theme="dark"]`. Label colours are fixed hex values in JS.
- **Breakpoint:** 860px is set in both the CSS and the `NARROW` query in `render.js`; change them together.
- **Browser automation:** rename fields save on `blur`, which doesn't fire if the page lacks focus, so use real clicks and keys rather than scripted events.
