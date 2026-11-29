import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { loadConfigFromEnv } from "./auth.js";

describe("loadConfigFromEnv", () => {
  const saved: Record<string, string | undefined> = {};
  const envKeys = [
    "ATLASSIAN_URL", "ATLASSIAN_EMAIL", "ATLASSIAN_TOKEN",
    "CONFLUENCE_URL", "CONFLUENCE_EMAIL", "CONFLUENCE_TOKEN",
  ];

  beforeEach(() => {
    for (const key of envKeys) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of envKeys) {
      if (saved[key] !== undefined) {
        process.env[key] = saved[key];
      } else {
        delete process.env[key];
      }
    }
  });

  it("reads ATLASSIAN_* variables", () => {
    process.env.ATLASSIAN_URL = "https://test.atlassian.net";
    process.env.ATLASSIAN_EMAIL = "a@b.com";
    process.env.ATLASSIAN_TOKEN = "tok";

    const config = loadConfigFromEnv();
    expect(config.baseUrl).toBe("https://test.atlassian.net");
    expect(config.email).toBe("a@b.com");
    expect(config.token).toBe("tok");
  });

  it("falls back to CONFLUENCE_* variables", () => {
    process.env.CONFLUENCE_URL = "https://test.atlassian.net/wiki";
    process.env.CONFLUENCE_EMAIL = "c@d.com";
    process.env.CONFLUENCE_TOKEN = "tok2";

    const config = loadConfigFromEnv();
    expect(config.email).toBe("c@d.com");
    expect(config.token).toBe("tok2");
  });

  it("strips /wiki from CONFLUENCE_URL", () => {
    process.env.CONFLUENCE_URL = "https://test.atlassian.net/wiki";
    process.env.CONFLUENCE_EMAIL = "a@b.com";
    process.env.CONFLUENCE_TOKEN = "tok";

    const config = loadConfigFromEnv();
    expect(config.baseUrl).toBe("https://test.atlassian.net");
  });

  it("strips /wiki/ (with trailing slash) from CONFLUENCE_URL", () => {
    process.env.CONFLUENCE_URL = "https://test.atlassian.net/wiki/";
    process.env.CONFLUENCE_EMAIL = "a@b.com";
    process.env.CONFLUENCE_TOKEN = "tok";

    const config = loadConfigFromEnv();
    expect(config.baseUrl).toBe("https://test.atlassian.net");
  });

  it("prefers ATLASSIAN_* over CONFLUENCE_*", () => {
    process.env.ATLASSIAN_URL = "https://primary.atlassian.net";
    process.env.ATLASSIAN_EMAIL = "primary@b.com";
    process.env.ATLASSIAN_TOKEN = "primary-tok";
    process.env.CONFLUENCE_URL = "https://fallback.atlassian.net/wiki";
    process.env.CONFLUENCE_EMAIL = "fallback@b.com";
    process.env.CONFLUENCE_TOKEN = "fallback-tok";

    const config = loadConfigFromEnv();
    expect(config.baseUrl).toBe("https://primary.atlassian.net");
    expect(config.email).toBe("primary@b.com");
    expect(config.token).toBe("primary-tok");
  });

  it("throws when no variables are set", () => {
    expect(() => loadConfigFromEnv()).toThrow("Missing required environment variables:");
  });

  it("lists all missing variables in error message", () => {
    expect(() => loadConfigFromEnv()).toThrow(
      /ATLASSIAN_URL.*ATLASSIAN_EMAIL.*ATLASSIAN_TOKEN/,
    );
  });

  it("throws for partially set variables", () => {
    process.env.ATLASSIAN_URL = "https://test.atlassian.net";
    expect(() => loadConfigFromEnv()).toThrow(/ATLASSIAN_EMAIL.*ATLASSIAN_TOKEN/);
  });

  it("uses singular 'variable' when only one is missing", () => {
    process.env.ATLASSIAN_URL = "https://test.atlassian.net";
    process.env.ATLASSIAN_EMAIL = "a@b.com";
    expect(() => loadConfigFromEnv()).toThrow("Missing required environment variable: ATLASSIAN_TOKEN");
  });

  it("shows set variables in error output", () => {
    process.env.ATLASSIAN_URL = "https://test.atlassian.net";
    expect(() => loadConfigFromEnv()).toThrow("https://test.atlassian.net");
  });

  it("does not reveal the token value in error output", () => {
    process.env.ATLASSIAN_TOKEN = "secret-token";
    expect(() => loadConfigFromEnv()).not.toThrow("secret-token");
  });

  it("error message mentions config file as an alternative", () => {
    expect(() => loadConfigFromEnv()).toThrow(/config\.json/);
  });
});

describe("loadConfigFromEnv on Windows", () => {
  const savedShell = process.env.SHELL;
  const savedPlatform = Object.getOwnPropertyDescriptor(process, "platform")!;
  const envKeys = ["ATLASSIAN_URL", "ATLASSIAN_EMAIL", "ATLASSIAN_TOKEN", "CONFLUENCE_URL", "CONFLUENCE_EMAIL", "CONFLUENCE_TOKEN"];
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of envKeys) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    Object.defineProperty(process, "platform", { value: "win32" });
  });

  afterEach(() => {
    Object.defineProperty(process, "platform", savedPlatform);
    if (savedShell !== undefined) process.env.SHELL = savedShell;
    else delete process.env.SHELL;
    for (const key of envKeys) {
      if (savedEnv[key] !== undefined) process.env[key] = savedEnv[key];
      else delete process.env[key];
    }
  });

  it("suggests PowerShell user environment variables in PowerShell/cmd", () => {
    delete process.env.SHELL;
    process.env.ATLASSIAN_URL = "https://test.atlassian.net";
    let message = "";
    try { loadConfigFromEnv(); } catch (err) { message = (err as Error).message; }
    expect(message).toContain('[Environment]::SetEnvironmentVariable("ATLASSIAN_TOKEN", "your-api-token", "User")');
    expect(message).not.toContain('SetEnvironmentVariable("ATLASSIAN_URL"');
    expect(message).not.toContain("export ");
  });

  it("keeps the Unix advice in Git Bash, which sets SHELL", () => {
    process.env.SHELL = "/usr/bin/bash";
    expect(() => loadConfigFromEnv()).toThrow(/export ATLASSIAN_URL=/);
  });
});

describe("config file", () => {
  const envKeys = ["ATLASSIAN_URL", "ATLASSIAN_EMAIL", "ATLASSIAN_TOKEN", "CONFLUENCE_URL", "CONFLUENCE_EMAIL", "CONFLUENCE_TOKEN"];
  const savedEnv: Record<string, string | undefined> = {};
  let home: string;

  beforeEach(() => {
    for (const key of envKeys) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    home = mkdtempSync(join(tmpdir(), "atlassian-auth-"));
    vi.resetModules();
    vi.doMock("os", async (importOriginal) => ({ ...(await importOriginal<typeof import("os")>()), homedir: () => home }));
  });

  afterEach(() => {
    vi.doUnmock("os");
    rmSync(home, { recursive: true, force: true });
    for (const key of envKeys) {
      if (savedEnv[key] !== undefined) process.env[key] = savedEnv[key];
      else delete process.env[key];
    }
  });

  function writeConfig(contents: string) {
    mkdirSync(join(home, ".config", "atlassian"), { recursive: true });
    writeFileSync(join(home, ".config", "atlassian", "config.json"), contents, "utf-8");
  }

  const json = JSON.stringify({ url: "https://file.atlassian.net", email: "f@b.com", token: "file-tok" });

  it("reads credentials from the config file", async () => {
    writeConfig(json);
    const { loadConfigFromEnv: load } = await import("./auth.js");
    expect(load()).toEqual({ baseUrl: "https://file.atlassian.net", email: "f@b.com", token: "file-tok" });
  });

  it("accepts a config file with a UTF-8 byte-order mark (Windows PowerShell 5.1)", async () => {
    writeConfig("\uFEFF" + json);
    const { loadConfigFromEnv: load } = await import("./auth.js");
    expect(load().token).toBe("file-tok");
  });
});
