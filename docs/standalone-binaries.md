# Standalone binaries

`atlassian` (CLI) and `atlassian-mcp` (MCP server) are published as self-contained executables. The JavaScript runtime is built in, so they run on machines **without Node.js, npm, or admin rights** — for example a locked-down company laptop. Each one is a single file: you download it, put it in a folder you own, and run it. Nothing is installed, no registry entries are written, and removing it is a matter of deleting the file.

- [Downloads](#downloads)
- [Windows](#windows) — download, PATH, credentials, usage, Claude Code, updating, troubleshooting
- [macOS](#macos)
- [Linux](#linux)
- [Building the binaries yourself](#building-the-binaries-yourself)

## Downloads

Every [GitHub release](https://github.com/Shadowgandor/atlassian-tools/releases) contains:

| Platform              | CLI                         | MCP server                      |
|-----------------------|-----------------------------|---------------------------------|
| Windows x64           | `atlassian-windows-x64.exe` | `atlassian-mcp-windows-x64.exe` |
| macOS (Apple Silicon) | `atlassian-darwin-arm64`    | `atlassian-mcp-darwin-arm64`    |
| macOS (Intel)         | `atlassian-darwin-x64`      | `atlassian-mcp-darwin-x64`      |
| Linux x64             | `atlassian-linux-x64`       | `atlassian-mcp-linux-x64`       |
| Linux arm64           | `atlassian-linux-arm64`     | `atlassian-mcp-linux-arm64`     |

plus `SHA256SUMS.txt` to verify them. The latest version of any file is always at
`https://github.com/Shadowgandor/atlassian-tools/releases/latest/download/<file name>`.

You only need the MCP server if you connect an AI agent through MCP. To let an agent such as Claude Code run Confluence and Jira commands, the CLI is enough.

Each file is roughly 85–110 MB because it carries its own runtime.

---

## Windows

Everything below runs in a normal (non-administrator) **PowerShell** window and only touches your own user profile. Windows 10 and 11 (x64) are supported. On Windows 11 on ARM, the x64 binary runs under the built-in emulation.

> **Before you start:** some organisations use application control (AppLocker, WDAC, or a third-party agent) that only allows programs from approved locations or publishers. If that applies to your laptop, the binary will be blocked whatever folder you put it in. There's no supported way around that — ask your IT team to approve it. The steps below are for laptops that only stop you *installing* things.

### 1. Download

The examples use `%LOCALAPPDATA%\Programs\atlassian` (for example `C:\Users\you\AppData\Local\Programs\atlassian`). This is the standard Windows folder for per-user programs, and you can always write to it.

```powershell
$dir  = "$env:LOCALAPPDATA\Programs\atlassian"
$base = "https://github.com/Shadowgandor/atlassian-tools/releases/latest/download"
New-Item -ItemType Directory -Force -Path $dir | Out-Null

$ProgressPreference = "SilentlyContinue"   # makes Invoke-WebRequest much faster in Windows PowerShell 5.1
Invoke-WebRequest "$base/atlassian-windows-x64.exe" -OutFile "$dir\atlassian.exe"
# Only if you need the MCP server:
Invoke-WebRequest "$base/atlassian-mcp-windows-x64.exe" -OutFile "$dir\atlassian-mcp.exe"

# Remove the "downloaded from the internet" mark so Windows doesn't block or warn on every run
Get-ChildItem "$dir\*.exe" | Unblock-File
```

The files are renamed to `atlassian.exe` and `atlassian-mcp.exe` so the commands are short.

**Other ways to download:**
- **`curl.exe`**, built into Windows 10 (1803) and later: `curl.exe -fL -o "$dir\atlassian.exe" "$base/atlassian-windows-x64.exe"`
- **A browser:** download from the releases page and move the file into the folder. Then run the `Unblock-File` line above, or right-click the file → **Properties** → tick **Unblock** → **OK**.

### 2. Verify the download (recommended)

```powershell
Invoke-WebRequest "$base/SHA256SUMS.txt" -OutFile "$env:TEMP\atlassian-SHA256SUMS.txt"
$expected = ((Select-String -Path "$env:TEMP\atlassian-SHA256SUMS.txt" -Pattern ' atlassian-windows-x64\.exe$').Line -split '\s+')[0]
$actual   = (Get-FileHash "$dir\atlassian.exe" -Algorithm SHA256).Hash
if ($actual -eq $expected) { "OK - checksum matches" } else { "MISMATCH - do not run this file" }
```

For the MCP server, use the pattern `' atlassian-mcp-windows-x64\.exe$'` and the path `"$dir\atlassian-mcp.exe"`.

### 3. Add the folder to your PATH

This changes only **your user** PATH, so no admin rights are needed:

```powershell
$dir      = "$env:LOCALAPPDATA\Programs\atlassian"
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
$entries  = @($userPath -split ';' | Where-Object { $_ })
if ($entries -notcontains $dir) {
  [Environment]::SetEnvironmentVariable("Path", (($entries + $dir) -join ';'), "User")
}
```

**Close and reopen** PowerShell (and any editor or terminal running inside it, such as VS Code) so it picks up the new PATH. Then check:

```powershell
atlassian --version
```

You can do the same thing without PowerShell: open **Start**, search for **"Edit environment variables for your account"**, select **Path** under *User variables* → **Edit** → **New**, and paste the folder path.

If you'd rather leave PATH alone, call the binary by its full path, e.g. `& "$env:LOCALAPPDATA\Programs\atlassian\atlassian.exe" --version`.

### 4. Set your credentials

Create an API token at <https://id.atlassian.com/manage-profile/security/api-tokens>. The tool needs three values: `ATLASSIAN_URL`, `ATLASSIAN_EMAIL` and `ATLASSIAN_TOKEN`. Choose **one** of these options:

**Option A — user environment variables** (persist across sessions, no admin needed):

```powershell
[Environment]::SetEnvironmentVariable("ATLASSIAN_URL",   "https://your-instance.atlassian.net", "User")
[Environment]::SetEnvironmentVariable("ATLASSIAN_EMAIL", "you@example.com", "User")
[Environment]::SetEnvironmentVariable("ATLASSIAN_TOKEN", "your-api-token", "User")
```

Open a new PowerShell window afterwards. The values are stored unencrypted in your user registry, so they're readable by anything running as your account. That's the same level of protection as a shell profile on macOS or Linux.

**Option B — config file** at `%USERPROFILE%\.config\atlassian\config.json`:

```powershell
New-Item -ItemType Directory -Force -Path "$HOME\.config\atlassian" | Out-Null
@'
{
  "url": "https://your-instance.atlassian.net",
  "email": "you@example.com",
  "token": "your-api-token"
}
'@ | Set-Content -Path "$HOME\.config\atlassian\config.json" -Encoding UTF8
```

Environment variables take priority over the file. This file is also stored unencrypted.

**Option C — current window only** (nothing is stored anywhere; the token is typed without being shown):

```powershell
$env:ATLASSIAN_URL   = "https://your-instance.atlassian.net"
$env:ATLASSIAN_EMAIL = "you@example.com"
$env:ATLASSIAN_TOKEN = [System.Net.NetworkCredential]::new("", (Read-Host "Atlassian API token" -AsSecureString)).Password
```

Then check the connection:

```powershell
atlassian confluence auth
atlassian jira auth
```

If something is missing, the error message lists which value isn't set and shows the PowerShell command to set it.

### 5. Use it

All commands from the [README](../README.md#cli-usage) work the same way. A few examples in PowerShell:

```powershell
atlassian confluence spaces
atlassian confluence search -s DEV -t "Architecture"
atlassian confluence create -s DEV -t "New RFC" -f .\proposal.md
atlassian confluence attach 12345678 "C:\Users\you\Pictures\diagram.png"

atlassian jira list --project CARD --status "In Progress"
atlassian jira list --jql "assignee = currentUser() AND status = 'In Progress'"
atlassian jira view CARD-123
atlassian jira create --project CARD --type Task --summary "Fix login" --description-file .\desc.md --description-format markdown
```

**Quoting in JQL and CQL:** put the whole query in double quotes and use **single quotes** for values inside it, as in the `--jql` example above. JQL accepts single-quoted values, and this form works the same in PowerShell 5.1, PowerShell 7 and `cmd.exe`. Embedded double quotes (`"status = \"Done\""`) are handled differently by each shell and Windows PowerShell 5.1 often mangles them.

**Long text:** for descriptions, comments and page bodies, write the text to a file and pass it with `-f`, `--description-file` or similar, rather than typing it inline.

**Confirmations:** commands that create, change or delete something ask `[y/N]` first. Add `-y` to skip the prompt in scripts, or `--dry-run` (where supported) to preview without changing anything.

**Exit codes:** `0` on success and `1` on any error, so `if ($LASTEXITCODE -ne 0) { ... }` works in scripts.

### Using it with Claude Code (or another AI agent) on Windows

**Agent runs the CLI (recommended):** Claude Code on Windows usually runs commands through Git Bash, which inherits your Windows user PATH. Once step 3 is done, the agent can simply run `atlassian jira list ...`; Git Bash finds `atlassian.exe` automatically. Credentials from option A or B are picked up too. Restart Claude Code after changing PATH or environment variables.

**MCP server:** point `command` at the full path of the `.exe` in `~/.claude.json` or the project's `.mcp.json`. Backslashes must be doubled in JSON:

```json
{
  "mcpServers": {
    "atlassian": {
      "command": "C:\\Users\\you\\AppData\\Local\\Programs\\atlassian\\atlassian-mcp.exe",
      "env": {
        "ATLASSIAN_URL": "https://your-instance.atlassian.net",
        "ATLASSIAN_EMAIL": "you@example.com",
        "ATLASSIAN_TOKEN": "your-api-token"
      }
    }
  }
}
```

If you set credentials with option A or B, you can leave out the `env` block.

### Updating

Run the step 1 commands again; they overwrite the old files. Windows won't let you replace an `.exe` while it's running, so first close anything using it, including Claude Code or other MCP clients that keep `atlassian-mcp.exe` open. Run `atlassian --version` to confirm the new version.

### Uninstalling

```powershell
Remove-Item -Recurse -Force "$env:LOCALAPPDATA\Programs\atlassian"
Remove-Item -Recurse -Force "$HOME\.config\atlassian" -ErrorAction SilentlyContinue
foreach ($name in "ATLASSIAN_URL", "ATLASSIAN_EMAIL", "ATLASSIAN_TOKEN") {
  [Environment]::SetEnvironmentVariable($name, $null, "User")
}
```

Then remove the folder from your user PATH (step 3 explains where to find it).

### Troubleshooting (Windows)

| Symptom | Cause and fix |
|---|---|
| `atlassian : The term 'atlassian' is not recognized…` | The folder isn't on PATH, or this window was opened before you changed it. Open a new window, or call the `.exe` by its full path. |
| "Windows protected your PC" (SmartScreen) | The file still has the downloaded-from-internet mark. Run `Unblock-File` on it (step 1). If your organisation has turned off the "Run anyway" option, ask IT. |
| "This app has been blocked by your system administrator" / "…blocked by group policy" | Application control (AppLocker/WDAC) is in force. Only IT can allow the binary. |
| The file disappears or is quarantined right after download | Antivirus or Defender flagged an unsigned, unknown executable. Ask IT to review it; you can give them the SHA-256 checksum from `SHA256SUMS.txt`. |
| `Missing required environment variables` though you set them | Environment variables set with option A only reach windows (and programs like Claude Code) opened **after** you set them. Restart the terminal or program. |
| `Unable to connect` or certificate errors | You may be behind a corporate proxy or TLS inspection. Check that `https://your-instance.atlassian.net` opens in a browser, and ask IT about proxy settings for command-line tools. |
| `✓` / `✗` symbols or colours look garbled | You're using the old console host. Windows Terminal displays them correctly. To turn colours off, set `$env:FORCE_COLOR = "0"`. |

---

## macOS

```bash
mkdir -p ~/bin
# Apple Silicon (M1 and later). On an Intel Mac use atlassian-darwin-x64.
curl -fsSL -o ~/bin/atlassian \
  https://github.com/Shadowgandor/atlassian-tools/releases/latest/download/atlassian-darwin-arm64
chmod +x ~/bin/atlassian
~/bin/atlassian --version
```

Run `uname -m` if you're unsure which Mac you have: `arm64` means Apple Silicon, `x86_64` means Intel.

To call it as `atlassian`, add `export PATH="$HOME/bin:$PATH"` to `~/.zshrc` and open a new terminal.

**Gatekeeper:** macOS marks files downloaded with a **browser** as quarantined and blocks them, because the binaries aren't notarized by Apple. Downloading with `curl` as shown above avoids this. If you used a browser, clear the mark:

```bash
xattr -d com.apple.quarantine ~/bin/atlassian
```

If your organisation's endpoint software blocks unsigned binaries outright, only IT can allow it.

Set credentials in `~/.zshrc` (`export ATLASSIAN_URL=...` etc.) or in `~/.config/atlassian/config.json`. The [README](../README.md#environment-variables) has the details.

## Linux

```bash
mkdir -p ~/.local/bin
# x64. On ARM (e.g. Graviton, Raspberry Pi 64-bit) use atlassian-linux-arm64.
curl -fsSL -o ~/.local/bin/atlassian \
  https://github.com/Shadowgandor/atlassian-tools/releases/latest/download/atlassian-linux-x64
chmod +x ~/.local/bin/atlassian
atlassian --version
```

`~/.local/bin` is on PATH by default in most distributions. If it isn't, add `export PATH="$HOME/.local/bin:$PATH"` to your shell profile. The binaries need glibc, so standard distributions like Ubuntu, Debian, Fedora and RHEL work, while Alpine and other musl-based systems do not.

## Building the binaries yourself

You need [Bun](https://bun.sh) on the build machine only (`brew install oven-sh/bun/bun` on macOS). One machine can build every platform:

```bash
npm ci
npm run build:bin                  # all platforms → release/
npm run build:bin -- windows-x64   # one or more specific platforms
```

Valid platform names: `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`, `windows-x64`.

Pushing a `v*` tag runs `.github/workflows/release-binaries.yml`. It runs the tests, builds every platform and publishes the files with `SHA256SUMS.txt` to a GitHub release.
