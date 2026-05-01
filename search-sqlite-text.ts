#!/usr/bin/env bun

const dbPath = process.argv[2];
const needle = process.argv[3] ?? "Reimagine index.html";

if (!dbPath) {
  console.error("usage: bun search-sqlite-text.ts /path/to/db.sqlite 'needle'");
  process.exit(1);
}

function sqlite(args: string[]) {
  const p = Bun.spawnSync(["sqlite3", dbPath, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });

  if (p.exitCode !== 0) {
    return "";
  }

  return new TextDecoder().decode(p.stdout).trim();
}

const tables = sqlite([
  "-noheader",
  "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;",
])
  .split("\n")
  .filter(Boolean);

for (const table of tables) {
  const pragma = sqlite([
    "-json",
    `PRAGMA table_info(${JSON.stringify(table)});`,
  ]);
  if (!pragma) continue;

  const cols = JSON.parse(pragma) as Array<{ name: string; type: string }>;

  for (const col of cols) {
    const type = (col.type ?? "").toLowerCase();
    const maybeText =
      type.includes("text") ||
      type.includes("char") ||
      type.includes("clob") ||
      type === "" ||
      type.includes("json");

    if (!maybeText) continue;

    const sql = `
      SELECT ${JSON.stringify(col.name)}
      FROM ${JSON.stringify(table)}
      WHERE ${JSON.stringify(col.name)} LIKE '%' || ${JSON.stringify(
      needle
    )} || '%'
      LIMIT 5;
    `;

    const out = sqlite(["-json", sql]);
    if (out && out !== "[]") {
      console.log(`\n== ${table}.${col.name} ==`);
      console.log(out);
    }
  }
}
