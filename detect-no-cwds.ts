#!/usr/bin/env bun

type Msg = {
  id?: number;
  method?: string;
  result?: any;
  error?: any;
};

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
}

send({
  id: 1,
  method: "initialize",
  params: {
    clientInfo: {
      name: "probe",
      title: "probe",
      version: "0.1.0",
    },
    capabilities: {
      experimentalApi: true,
    },
  },
});

send({ method: "initialized", params: {} });

for await (const line of lines(proc.stdout)) {
  const msg = JSON.parse(line) as Msg;
  console.log(JSON.stringify(msg, null, 2));

  if (msg.id === 1) {
    send({
      id: 2,
      method: "externalAgentConfig/detect",
      params: {
        includeHome: true,
      },
    });
  }

  if (msg.id === 2) {
    proc.kill();
    break;
  }
}
