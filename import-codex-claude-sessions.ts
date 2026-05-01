#!/usr/bin/env bun

type RpcMsg = {
  id?: number;
  method?: string;
  result?: any;
  error?: any;
};

const cwd = process.argv[2] ?? process.cwd();
const codexBin = process.env.CODEX_BIN ?? "codex";

const proc = Bun.spawn([codexBin, "app-server"], {
  stdin: "pipe",
  stdout: "pipe",
  stderr: "inherit",
});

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

let sessionsItem: any | null = null;

send({
  id: 1,
  method: "initialize",
  params: {
    clientInfo: {
      name: "local_codex_session_import",
      title: "Local Codex Session Import",
      version: "0.1.0",
    },
    capabilities: {
      experimentalApi: true,
    },
  },
});

send({ method: "initialized", params: {} });

for await (const line of lines(proc.stdout)) {
  const msg = JSON.parse(line) as RpcMsg;

  // Uncomment if you want full server traffic:
  // console.log(JSON.stringify(msg, null, 2));

  if (msg.id === 1) {
    console.error("Detecting external agent config/session imports...");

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
      console.error("Detect failed:");
      console.error(JSON.stringify(msg.error, null, 2));
      proc.kill();
      break;
    }

    const items = msg.result?.items ?? [];
    sessionsItem = items.find((item: any) => item.itemType === "SESSIONS");

    if (!sessionsItem) {
      console.error("No SESSIONS item detected.");
      console.error(JSON.stringify(items, null, 2));
      proc.kill();
      break;
    }

    const sessions = sessionsItem.details?.sessions ?? [];
    console.error(`Detected ${sessions.length} session(s):`);
    for (const s of sessions) {
      console.error(`- ${s.title ?? "(untitled)"} — ${s.cwd}`);
    }

    console.error("\nImporting sessions...");

    send({
      id: 3,
      method: "externalAgentConfig/import",
      params: {
        migrationItems: [sessionsItem],
      },
    });

    continue;
  }

  if (msg.id === 3) {
    if (msg.error) {
      console.error("Import failed:");
      console.error(JSON.stringify(msg.error, null, 2));
      proc.kill();
      break;
    }

    console.error("Import completed.");
    console.error("Listing recent threads for this cwd...");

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
      proc.kill();
      break;
    }

    console.log(JSON.stringify(msg.result, null, 2));
    proc.kill();
    break;
  }
}
