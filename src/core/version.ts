import { createRequire } from "node:module";

// Replaced with a string literal by `bun build --define` when compiling the
// standalone binaries, where package.json is not available on disk.
declare const __ATLASSIAN_TOOLS_VERSION__: string | undefined;

function readPackageVersion(): string {
  const require = createRequire(import.meta.url);
  // Resolves to the package root from both src/core (tsx) and dist/core (tsc).
  return (require("../../package.json") as { version: string }).version;
}

export const VERSION: string =
  typeof __ATLASSIAN_TOOLS_VERSION__ === "string" ? __ATLASSIAN_TOOLS_VERSION__ : readPackageVersion();
