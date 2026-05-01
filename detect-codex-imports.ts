#!/usr/bin/env bun

type JsonRpc = {
  id?: number;
  method?: string;
  result?: any;
  error?: any;
  params?: any;
};

const codexBin = process.env.CODEX_BIN ?? "codex";
const cwd = process.argv[2] ?? process.cwd();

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

send({
  method: "initialize",
  id: 1,
  params: {
    clientInfo: {
      name: "local_codex_rpc_probe",
      title: "Local Codex RPC Probe",
      version: "0.1.0",
    },
    capabilities: {
      experimentalApi: true,
    },
  },
});

send({ method: "initialized", params: {} });

for await (const line of lines(proc.stdout)) {
  const msg = JSON.parse(line) as JsonRpc;
  console.log(JSON.stringify(msg, null, 2));

  if (msg.id === 1) {
    console.error("\nServer initialized. Detecting imports for cwd:", cwd);

    send({
      method: "externalAgentConfig/detect",
      id: 2,
      params: {
        includeHome: true,
        cwds: [cwd],
      },
    });
  }

  if (msg.id === 2) {
    const items = msg.result?.items ?? [];

    console.error("\nDetected items:");
    console.error(JSON.stringify(items, null, 2));

    const sessionItems = items.filter((item: any) =>
      `${item.itemType ?? ""} ${item.description ?? ""} ${JSON.stringify(
        item.details ?? {}
      )}`
        .toLowerCase()
        .includes("session")
    );

    console.error("\nDetected session-ish items:");
    console.error(JSON.stringify(sessionItems, null, 2));

    proc.kill();
    break;
  }
}
