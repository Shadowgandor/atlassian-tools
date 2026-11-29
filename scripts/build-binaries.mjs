#!/usr/bin/env node
// Compiles the CLI and MCP server into self-contained executables (runtime
// included) so they run on machines without Node.js or npm installed.
//
// Requires `bun` on PATH (https://bun.sh). Only the build machine needs it.
//
// Usage:
//   node scripts/build-binaries.mjs              # all targets
//   node scripts/build-binaries.mjs darwin-arm64 # selected targets

import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "release");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

const ALL_TARGETS = ["darwin-arm64", "darwin-x64", "linux-x64", "linux-arm64", "windows-x64"];

const ENTRIES = [
  { name: "atlassian", src: "src/cli/index.ts" },
  { name: "atlassian-mcp", src: "src/mcp/index.ts" },
];

const requested = process.argv.slice(2);
const unknown = requested.filter((t) => !ALL_TARGETS.includes(t));
if (unknown.length > 0) {
  console.error(`Unknown target(s): ${unknown.join(", ")}. Valid: ${ALL_TARGETS.join(", ")}`);
  process.exit(1);
}
const targets = requested.length > 0 ? requested : ALL_TARGETS;

if (spawnSync("bun", ["--version"], { stdio: "ignore" }).status !== 0) {
  console.error("bun not found on PATH. Install it from https://bun.sh (only needed on the build machine).");
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

for (const target of targets) {
  for (const entry of ENTRIES) {
    const ext = target.startsWith("windows") ? ".exe" : "";
    const outfile = join(outDir, `${entry.name}-${target}${ext}`);
    console.log(`→ ${entry.name} ${version} (${target})`);
    const result = spawnSync(
      "bun",
      [
        "build",
        entry.src,
        "--compile",
        "--minify",
        `--target=bun-${target}`,
        `--define=__ATLASSIAN_TOOLS_VERSION__=${JSON.stringify(version)}`,
        `--outfile=${outfile}`,
      ],
      { cwd: root, stdio: "inherit" },
    );
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}

console.log(`\nBinaries written to ${outDir}`);
