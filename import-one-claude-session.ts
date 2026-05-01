#!/usr/bin/env bun

import { emitKeypressEvents } from "node:readline";

type RpcMsg = {
  id?: number;
  method?: string;
  result?: any;
  error?: any;
};

type ClaudeSession = {
  title?: string;
  cwd?: string | null;
  path?: string;
  createdAt?: string;
  updatedAt?: string;
};

const args = process.argv.slice(2);
const positionalArgs = args.filter((arg) => !arg.startsWith("-"));
const cwd = positionalArgs[0] ?? process.cwd();
const indexArg = args.find((arg) => arg.startsWith("--index="));
const legacyIndexArg = positionalArgs[1];
const index = indexArg
  ? Number(indexArg.slice("--index=".length))
  : legacyIndexArg
    ? Number(legacyIndexArg)
    : null;
const codexBin = process.env.CODEX_BIN ?? "codex";

const proc = Bun.spawn([codexBin, "app-server"], {
  stdin: "pipe",
  stdout: "pipe",
  stderr: "inherit",
});

let closed = false;

function closeServer() {
  if (closed) return;
  closed = true;
  proc.kill();
}

function send(msg: unknown) {
  proc.stdin.write(JSON.stringify(msg) + "\n");
}

async function* lines(stream: ReadableStream<Uint8Array>) {
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buf += value;
    let idx: number;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (line) yield line;
    }
  }

  if (buf.trim()) yield buf.trim();
}

function formatTitle(session: ClaudeSession) {
  return session.title?.trim() || session.path?.split("/").at(-1) || "(untitled)";
}

function formatDetail(session: ClaudeSession) {
  const parts = [session.cwd, session.updatedAt ?? session.createdAt].filter(Boolean);
  return parts.join("  ");
}

function truncate(value: string, max: number) {
  if (value.length <= max) return value;
  if (max <= 3) return "...".slice(0, max);
  return `${value.slice(0, max - 3)}...`;
}

function renderSelector(
  sessions: ClaudeSession[],
  selectedIndex: number,
  scrollTop: number
) {
  const rows = Math.max(4, Math.floor(((process.stderr.rows ?? 24) - 6) / 2));
  const columns = Math.max(40, process.stderr.columns ?? 100);
  const end = Math.min(sessions.length, scrollTop + rows);

  process.stderr.write("\x1b[?25l");
  process.stderr.write("\x1b[2J\x1b[H");
  process.stderr.write(`Select one Claude session to import (${sessions.length} found)\n`);
  process.stderr.write("Use Up/Down, Enter to import, Esc or Ctrl-C to abort.\n\n");

  for (let i = scrollTop; i < end; i++) {
    const session = sessions[i];
    const selected = i === selectedIndex;
    const marker = selected ? ">" : " ";
    const title = truncate(formatTitle(session), columns - 4);
    const detail = truncate(formatDetail(session), columns - 6);

    if (selected) process.stderr.write("\x1b[7m");
    process.stderr.write(`${marker} ${title}`);
    if (selected) process.stderr.write("\x1b[0m");
    process.stderr.write("\n");
    if (detail) process.stderr.write(`  ${detail}\n`);
  }

  if (end < sessions.length) {
    process.stderr.write(`\n${sessions.length - end} more below\n`);
  }
}

async function chooseSession(sessions: ClaudeSession[]) {
  if (sessions.length === 0) {
    process.stderr.write("No Claude sessions detected. Nothing imported.\n");
    return null;
  }

  if (index !== null) {
    if (!Number.isInteger(index) || index < 0 || index >= sessions.length) {
      throw new Error(`No session at --index=${index}. Detected ${sessions.length}.`);
    }
    return sessions[index];
  }

  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    process.stderr.write("Interactive selection requires a TTY.\n");
    process.stderr.write("Run again in a terminal, or pass --index=N from this list:\n");
    sessions.forEach((session, i) => {
      process.stderr.write(`${i}: ${formatTitle(session)} - ${formatDetail(session)}\n`);
    });
    return null;
  }

  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stderr.write("\x1b[?1049h");

  let selectedIndex = 0;
  let scrollTop = 0;

  const visibleRows = () =>
    Math.max(4, Math.floor(((process.stderr.rows ?? 24) - 6) / 2));
  const clampScroll = () => {
    const rows = visibleRows();
    if (selectedIndex < scrollTop) scrollTop = selectedIndex;
    if (selectedIndex >= scrollTop + rows) scrollTop = selectedIndex - rows + 1;
  };

  return await new Promise<ClaudeSession | null>((resolve) => {
    const cleanup = () => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stderr.write("\x1b[?25h\x1b[?1049l");
      process.stdin.off("keypress", onKeypress);
    };

    const abort = () => {
      cleanup();
      process.stderr.write("Aborted. Nothing imported.\n");
      resolve(null);
    };

    const onKeypress = (_str: string, key: any) => {
      if (key?.name === "c" && key?.ctrl) return abort();
      if (key?.name === "escape") return abort();
      if (key?.name === "return" || key?.name === "enter") {
        const session = sessions[selectedIndex];
        cleanup();
        resolve(session);
        return;
      }

      if (key?.name === "up") {
        selectedIndex = Math.max(0, selectedIndex - 1);
      } else if (key?.name === "down") {
        selectedIndex = Math.min(sessions.length - 1, selectedIndex + 1);
      } else if (key?.name === "pageup") {
        selectedIndex = Math.max(0, selectedIndex - visibleRows());
      } else if (key?.name === "pagedown") {
        selectedIndex = Math.min(sessions.length - 1, selectedIndex + visibleRows());
      } else if (key?.name === "home") {
        selectedIndex = 0;
      } else if (key?.name === "end") {
        selectedIndex = sessions.length - 1;
      }

      clampScroll();
      renderSelector(sessions, selectedIndex, scrollTop);
    };

    process.stdin.on("keypress", onKeypress);
    renderSelector(sessions, selectedIndex, scrollTop);
  });
}

function buildOneSessionItem(session: ClaudeSession) {
  return {
    itemType: "SESSIONS",
    description: `Migrate Claude session: ${session.title ?? session.path}`,
    cwd: session.cwd ?? null,
    details: {
      plugins: [],
      sessions: [session],
    },
  };
}

send({
  id: 1,
  method: "initialize",
  params: {
    clientInfo: {
      name: "local_codex_single_session_import",
      title: "Local Codex Single Session Import",
      version: "0.2.0",
    },
    capabilities: {
      experimentalApi: true,
    },
  },
});
send({ method: "initialized", params: {} });

for await (const line of lines(proc.stdout)) {
  const msg = JSON.parse(line) as RpcMsg;

  if (msg.id === 1) {
    send({
      id: 2,
      method: "externalAgentConfig/detect",
      params: {
        includeHome: true,
        cwds: [cwd],
      },
    });
    continue;
  }

  if (msg.id === 2) {
    if (msg.error) {
      console.error("Detect failed:", JSON.stringify(msg.error, null, 2));
      closeServer();
      break;
    }

    const sessionsItem = (msg.result?.items ?? []).find(
      (item: any) => item.itemType === "SESSIONS"
    );

    const sessions = sessionsItem?.details?.sessions ?? [];
    let session: ClaudeSession | null;
    try {
      session = await chooseSession(sessions);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      closeServer();
      break;
    }

    if (!session) {
      closeServer();
      break;
    }

    console.error("Importing:");
    console.error(`  ${formatTitle(session)}`);
    const detail = formatDetail(session);
    if (detail) console.error(`  ${detail}`);

    send({
      id: 3,
      method: "externalAgentConfig/import",
      params: {
        migrationItems: [buildOneSessionItem(session)],
      },
    });

    continue;
  }

  if (msg.id === 3) {
    if (msg.error) {
      console.error("Import failed:");
      console.error(JSON.stringify(msg.error, null, 2));
      closeServer();
      break;
    }

    console.error("Import completed.");
    send({
      id: 4,
      method: "thread/list",
      params: {
        cwd,
        limit: 50,
      },
    });

    continue;
  }

  if (msg.id === 4) {
    if (msg.error) {
      console.error("thread/list failed:");
      console.error(JSON.stringify(msg.error, null, 2));
      closeServer();
      break;
    }

    console.log(JSON.stringify(msg.result, null, 2));
    closeServer();
    break;
  }
}
