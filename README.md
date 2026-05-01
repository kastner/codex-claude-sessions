# Codex Claude Sessions

Small Bun scripts for importing Claude session history into the local Codex app
through Codex's app-server migration API.

The main command is `import-one-claude-session.ts`. It detects importable Claude
sessions, shows an interactive terminal picker, and imports exactly one selected
session into Codex.

## Requirements

- macOS or another environment where `codex app-server` works
- [Bun](https://bun.sh/)
- A Codex CLI on `PATH`
- Claude session data discoverable by Codex's migration detector

By default the scripts run `codex app-server`. To use a specific Codex binary,
set `CODEX_BIN`:

```sh
CODEX_BIN=/path/to/codex ./import-one-claude-session.ts
```

## Import One Session

Run from this directory:

```sh
./import-one-claude-session.ts
```

The script opens a picker that lists detected session titles.

- `Up` / `Down`: move selection
- `PageUp` / `PageDown`: move by a page
- `Home` / `End`: jump to top or bottom
- `Enter`: import the selected session
- `Esc` or `Ctrl-C`: abort without importing anything

You can pass a cwd to influence Codex's external-agent detection:

```sh
./import-one-claude-session.ts /path/to/project
```

For non-interactive use, pass an index:

```sh
./import-one-claude-session.ts --index=3
./import-one-claude-session.ts /path/to/project --index=3
```

The old positional index form still works:

```sh
./import-one-claude-session.ts /path/to/project 3
```

If the command is run without a TTY, it prints the detected session list and
exits without importing.

## Import All Sessions

`import-codex-claude-sessions.ts` imports every detected Claude session item:

```sh
./import-codex-claude-sessions.ts
./import-codex-claude-sessions.ts /path/to/project
```

Use this only when you are comfortable importing the whole detected batch.

## Diagnostic Helpers

`detect-codex-imports.ts` prints the migration items detected by Codex:

```sh
./detect-codex-imports.ts
./detect-codex-imports.ts /path/to/project
```

`detect-no-cwds.ts` calls detection with only `includeHome: true`:

```sh
./detect-no-cwds.ts
```

`search-sqlite-text.ts` searches text-like columns in a sqlite database:

```sh
./search-sqlite-text.ts /path/to/db.sqlite "search text"
```

## Notes

These scripts use Codex's local JSON-RPC app-server interface and the
experimental `externalAgentConfig/*` migration methods. Treat them as local
automation helpers rather than a stable public SDK.

The scripts write human-facing status to stderr. Structured responses from
Codex are written to stdout where applicable.
