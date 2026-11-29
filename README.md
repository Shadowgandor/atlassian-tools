# atlassian-tools

CLI and MCP server for Atlassian Cloud. Manage Confluence pages and Jira issues from your terminal or AI agent — with a single set of credentials.

## Features

- **Confluence** — Pages: search (space-scoped or full CQL), read, create (from content or template), copy, update, delete; plus comments, labels, attachments, and child pages
- **Jira** — Issues: search (JQL), view, create (with subtask support), update, transition, delete; plus comments, attachments, issue links, work logs, epics, boards, sprints, and user search
- **Shared auth** — One set of credentials (`ATLASSIAN_URL`, `ATLASSIAN_EMAIL`, `ATLASSIAN_TOKEN`) for all products
- **CLI** — `atlassian` command with product subcommands, interactive confirmations, coloured output
- **MCP server** — Expose all operations as tools for AI agents (Claude Code, etc.)
- **Markdown support** — Automatically converts `.md` files to Confluence storage format; and parses markdown headings/lists/tables/bold/italic into native ADF nodes for Jira descriptions
- **Flexible Jira descriptions** — Three formats: `plain` (verbatim), `markdown` (headings, lists, tables, inline styles), `adf` (raw ADF JSON); load from inline text or a file
- **Secure by design** — Credentials are read from environment variables or an optional config file you create; the tool never writes, logs or prints your token

## Installation

```bash
npm install -g atlassian-tools
```

Or run without installing:

```bash
npx atlassian-tools atlassian confluence auth
```

### Standalone binary (no Node.js, npm, or admin rights required)

For machines where you can't install software, such as managed laptops, each [GitHub release](https://github.com/Shadowgandor/atlassian-tools/releases) ships self-contained executables for Windows, macOS and Linux with the runtime built in. Download one file into a folder you own and run it. Nothing gets installed.

**Windows (PowerShell, no admin):**

```powershell
$dir = "$env:LOCALAPPDATA\Programs\atlassian"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$ProgressPreference = "SilentlyContinue"
Invoke-WebRequest "https://github.com/Shadowgandor/atlassian-tools/releases/latest/download/atlassian-windows-x64.exe" -OutFile "$dir\atlassian.exe"
Unblock-File "$dir\atlassian.exe"
& "$dir\atlassian.exe" --version
```

**macOS / Linux:**

```bash
mkdir -p ~/bin
curl -fsSL -o ~/bin/atlassian \
  https://github.com/Shadowgandor/atlassian-tools/releases/latest/download/atlassian-darwin-arm64   # or -darwin-x64, -linux-x64, -linux-arm64
chmod +x ~/bin/atlassian
~/bin/atlassian --version
```

See **[docs/standalone-binaries.md](docs/standalone-binaries.md)** for the full guide. It covers adding the folder to PATH without admin rights, setting credentials on Windows, verifying checksums, using the binaries with Claude Code and MCP, updating, troubleshooting (SmartScreen, Gatekeeper, AppLocker) and building them yourself.

### Environment variables

```bash
export ATLASSIAN_URL="https://your-instance.atlassian.net"
export ATLASSIAN_EMAIL="you@example.com"
export ATLASSIAN_TOKEN="your-api-token"
```

Generate an API token at https://id.atlassian.com/manage-profile/security/api-tokens

Instead of environment variables, you can put the values in `~/.config/atlassian/config.json` (`%USERPROFILE%\.config\atlassian\config.json` on Windows). Environment variables take priority, and the file fills in any that are missing:

```json
{
  "url": "https://your-instance.atlassian.net",
  "email": "you@example.com",
  "token": "your-api-token"
}
```

The file is plain text, so on macOS and Linux make it readable only by you with `chmod 600 ~/.config/atlassian/config.json`.

> **Migration note:** The legacy `CONFLUENCE_URL`, `CONFLUENCE_EMAIL`, and `CONFLUENCE_TOKEN` variables are still supported. `CONFLUENCE_URL` is expected to include `/wiki` — the tool strips it automatically.

## CLI usage

All write/delete commands prompt for confirmation. Pass `-y` to skip (useful in scripts).

### Confluence

```bash
# Verify connection
atlassian confluence auth

# Spaces
atlassian confluence spaces
atlassian confluence spaces --limit 50

# Read a page
atlassian confluence read 12345678
atlassian confluence read 12345678 --json

# Search pages in a space
atlassian confluence search -s DEV
atlassian confluence search -s DEV -t "Architecture"

# CQL search — full-text across all spaces, label filters, date ranges, etc.
atlassian confluence cql 'type=page AND text ~ "kubernetes"'
atlassian confluence cql 'type=page AND label = "approved" AND space.key = "DEV"'
atlassian confluence cql 'type=page AND lastModified > "2024-01-01"' --limit 10

# List child pages
atlassian confluence children 12345678

# List available templates
atlassian confluence templates
atlassian confluence templates -s DEV

# Create a page (prompts for confirmation)
atlassian confluence create -s DEV -t "New RFC" -f proposal.md
atlassian confluence create -s DEV -t "New RFC" -f proposal.md --parent 87654321
atlassian confluence create -s DEV -t "Draft" -f draft.md --draft
# Create from a template
atlassian confluence create -s DEV -t "Q3 Retro" --template "Retrospective"
atlassian confluence create -s DEV -t "Meeting" --template "Meeting Notes" --parent 87654321

# Update a page
atlassian confluence update 12345678 -f updated.md -m "Revised section 3"
atlassian confluence update 12345678 -t "New Title"

# Copy a page
atlassian confluence copy 12345678 -t "Copy of RFC" -d 87654321
atlassian confluence copy 12345678 -t "Copy of RFC" -d 87654321 --attachments --labels

# Delete a page
atlassian confluence delete 12345678

# Comments
atlassian confluence comments 12345678
atlassian confluence comment 12345678 -t "Looks good, approved."

# Labels
atlassian confluence labels 12345678
atlassian confluence add-label 12345678 rfc approved
atlassian confluence remove-label 12345678 rfc

# Attachments
atlassian confluence attachments 12345678
atlassian confluence attach 12345678 /path/to/screenshot.png
atlassian confluence attach 12345678 /path/to/diagram.pdf -c "Architecture diagram v2"
```

### Jira

```bash
# Verify connection
atlassian jira auth

# Projects
atlassian jira projects
atlassian jira projects --limit 50

# Search issues
atlassian jira list --project CARD --status "In Progress"
atlassian jira list --jql 'assignee = currentUser() AND status != Done'
atlassian jira list --type Bug --limit 10

# View an issue
atlassian jira view CARD-42
atlassian jira view CARD-42 --json

# Create an issue (prompts for confirmation)
atlassian jira create --project CARD --type Bug --summary "Fix login"
atlassian jira create --project CARD --type Task --summary "Set up CI" --priority High
# Create a subtask
atlassian jira create --project CARD --type Subtask --summary "Write tests" --parent CARD-42

# Descriptions — three formats (default: plain, stored verbatim)
# plain: **bold** and # Heading are stored as literal characters
atlassian jira create --project CARD --type Task --summary "Refactor auth" \
  --description "Inline plain text description"

# markdown: headings, lists, bold/italic/code/links become native Jira formatting
atlassian jira create --project CARD --type Task --summary "Refactor auth" \
  --description "## Goals\n\n- Remove legacy middleware\n- Add **OAuth2** support" \
  --description-format markdown

# Load description from a markdown file (useful for long descriptions)
atlassian jira create --project CARD --type Story --summary "API redesign" \
  --description-file ./description.md --description-format markdown

# Load a pre-built ADF JSON document directly
atlassian jira create --project CARD --type Task --summary "Migrate DB" \
  --description-adf-file ./description.adf.json

# Validate and preview an ADF file before submitting
atlassian jira validate-adf ./description.adf.json

# Update an issue
atlassian jira update CARD-42 --priority High --summary "Fix login regression"
atlassian jira update CARD-42 --labels "critical,frontend"
atlassian jira update CARD-42 --description-file ./updated.md --description-format markdown

# Transition an issue
atlassian jira transition CARD-42 --list          # show available transitions
atlassian jira transition CARD-42 --to "In Progress"

# Delete an issue
atlassian jira delete CARD-42

# Comments
atlassian jira comments CARD-42
atlassian jira comment CARD-42 -t "Blocked on CARD-10, see discussion."

# Issue links
atlassian jira link-types                         # show available link types
atlassian jira links CARD-42                      # list links on an issue
atlassian jira link CARD-42 --type "Blocks" --target CARD-99
atlassian jira link CARD-42 --type "Relates to" --target CARD-7

# Work logs
atlassian jira worklogs CARD-42
atlassian jira log CARD-42 --time "2h 30m"
atlassian jira log CARD-42 --time "1d" --comment "Implemented auth flow"

# Attachments
atlassian jira attachments CARD-42
atlassian jira attach CARD-42 /path/to/screenshot.png

# User search (find accountIds for assignee)
atlassian jira users "Jane Smith"
atlassian jira users "jane@"

# Epics
atlassian jira epic CARD-5                        # list all issues in an epic

# Boards & sprints
atlassian jira boards
atlassian jira sprints 42                         # list sprints on board 42
atlassian jira sprints 42 --state active
atlassian jira move-to-sprint 10 CARD-42 CARD-43  # move issues to sprint 10
```

## MCP server usage

Add to your Claude Code config (`~/.claude.json` or project `.mcp.json`):

```json
{
  "mcpServers": {
    "atlassian": {
      "command": "atlassian-mcp",
      "env": {
        "ATLASSIAN_URL": "https://your-instance.atlassian.net",
        "ATLASSIAN_EMAIL": "you@example.com",
        "ATLASSIAN_TOKEN": "your-api-token"
      }
    }
  }
}
```

Or without a global install:

```json
{
  "mcpServers": {
    "atlassian": {
      "command": "npx",
      "args": ["--package=atlassian-tools", "-y", "atlassian-mcp"],
      "env": {
        "ATLASSIAN_URL": "https://your-instance.atlassian.net",
        "ATLASSIAN_EMAIL": "you@example.com",
        "ATLASSIAN_TOKEN": "your-api-token"
      }
    }
  }
}
```

With the [standalone binary](docs/standalone-binaries.md), set `command` to its full path, e.g. `"/Users/you/bin/atlassian-mcp"` or, on Windows, `"C:\\Users\\you\\AppData\\Local\\Programs\\atlassian\\atlassian-mcp.exe"`.

### Available tools

#### Confluence

| Tool                              | Description                                 | Confirmation needed |
|-----------------------------------|---------------------------------------------|---------------------|
| `confluence_auth`                 | Verify connection                           | No                  |
| `confluence_list_spaces`          | List spaces                                 | No                  |
| `confluence_read_page`            | Read page content by ID                     | No                  |
| `confluence_search_pages`         | Search by space key and title               | No                  |
| `confluence_search_cql`           | Full-text CQL search across all spaces      | No                  |
| `confluence_list_templates`       | List page templates for a space or globally | No                  |
| `confluence_list_child_pages`     | List child pages of a page                  | No                  |
| `confluence_create_page`          | Create a new page (supports `templateName`) | **Yes**             |
| `confluence_copy_page`            | Copy a page to a new location               | **Yes**             |
| `confluence_update_page`          | Update an existing page                     | **Yes**             |
| `confluence_delete_page`          | Delete a page                               | **Yes**             |
| `confluence_list_comments`        | List comments on a page                     | No                  |
| `confluence_add_comment`          | Add a comment to a page                     | **Yes**             |
| `confluence_list_labels`          | List labels on a page                       | No                  |
| `confluence_add_labels`           | Add labels to a page                        | **Yes**             |
| `confluence_remove_label`         | Remove a label from a page                  | **Yes**             |
| `confluence_list_attachments`     | List attachments on a page                  | No                  |
| `confluence_upload_attachment`    | Upload a file as an attachment to a page    | **Yes**             |

#### Jira

| Tool                              | Description                                 | Confirmation needed |
|-----------------------------------|---------------------------------------------|---------------------|
| `jira_auth`                       | Verify connection                           | No                  |
| `jira_list_projects`              | List projects                               | No                  |
| `jira_get_issue`                  | Get issue details by key                    | No                  |
| `jira_search_issues`              | Search with JQL or filters                  | No                  |
| `jira_create_issue`               | Create a new issue (supports `parentKey` for subtasks, `descriptionFormat` for plain/markdown/adf) | **Yes** |
| `jira_update_issue`               | Update an existing issue (supports `descriptionFormat` for plain/markdown/adf) | **Yes** |
| `jira_transition_issue`           | Transition issue status                     | **Yes**             |
| `jira_delete_issue`               | Delete an issue                             | **Yes**             |
| `jira_list_comments`              | List comments on an issue                   | No                  |
| `jira_add_comment`                | Add a comment to an issue                   | **Yes**             |
| `jira_list_link_types`            | List available issue link types             | No                  |
| `jira_list_issue_links`           | List links on an issue                      | No                  |
| `jira_link_issues`                | Link two issues together                    | **Yes**             |
| `jira_remove_issue_link`          | Remove a link between two issues            | **Yes**             |
| `jira_list_worklogs`              | List work log entries on an issue           | No                  |
| `jira_log_work`                   | Log time worked on an issue                 | **Yes**             |
| `jira_list_attachments`           | List attachments on an issue                | No                  |
| `jira_upload_attachment`          | Upload a file as an attachment to an issue  | **Yes**             |
| `jira_search_users`               | Search users by name or email (for accountIds) | No               |
| `jira_list_epic_issues`           | List all issues in an epic                  | No                  |
| `jira_list_boards`                | List Scrum and Kanban boards                | No                  |
| `jira_list_sprints`               | List sprints on a board                     | No                  |
| `jira_move_to_sprint`             | Move issues to a sprint                     | **Yes**             |

## Project structure

```
src/
├── core/           # Shared: auth, HTTP client, types, table parser
│   ├── client.ts   # Generic Atlassian HTTP client (auth, fetch, errors)
│   ├── auth.ts     # Environment-based config loader
│   ├── table.ts    # Shared GFM pipe-table parser (used by both converters)
│   ├── types.ts    # Shared TypeScript interfaces
│   ├── version.ts  # Package version (inlined into standalone binaries)
│   └── index.ts    # Barrel export
├── confluence/     # Confluence-specific client + types
│   ├── client.ts   # Confluence REST API client
│   ├── markdown.ts # Markdown → Confluence storage format converter
│   ├── types.ts    # Confluence interfaces
│   └── index.ts    # Barrel export
├── jira/           # Jira-specific client + types
│   ├── client.ts   # Jira REST API v3 client
│   ├── helpers.ts  # ADF conversion + JQL builder
│   ├── types.ts    # Jira interfaces
│   └── index.ts    # Barrel export
├── cli/            # Commander.js with product subcommands
│   ├── index.ts    # Main entry point
│   ├── helpers.ts  # Shared CLI utilities
│   ├── confluence.ts
│   └── jira.ts
└── mcp/            # MCP server exposing all tools
    └── index.ts
```

## Programmatic usage

```typescript
import { ConfluenceClient } from "atlassian-tools/confluence";
import { JiraClient } from "atlassian-tools/jira";
import { loadConfigFromEnv } from "atlassian-tools";

const config = loadConfigFromEnv();
const confluence = new ConfluenceClient(config);
const jira = new JiraClient(config);

// Pages
const pages = await confluence.searchPages({ spaceKey: "DEV", title: "RFC" });
const results = await confluence.searchCQL('type=page AND text ~ "kubernetes"');
const children = await confluence.listChildPages("12345678");
const templates = await confluence.listTemplates("DEV");
const copy = await confluence.copyPage({ pageId: "12345678", title: "Copy of RFC", destinationPageId: "87654321" });

// Comments & labels
await confluence.addComment("12345678", "<p>Approved.</p>");
await confluence.addLabels("12345678", ["approved", "published"]);

// Attachments
await confluence.uploadAttachment({ pageId: "12345678", filePath: "/tmp/diagram.png" });

// Jira issues
const issues = await jira.searchIssues({ project: "CARD", status: "In Progress" });
const epicIssues = await jira.listEpicIssues("CARD-5");
await jira.addComment("CARD-42", "Blocked on infra, see CARD-10.");
await jira.linkIssues("CARD-42", "Blocks", "CARD-99");
await jira.addWorklog({ issueKey: "CARD-42", timeSpent: "2h", comment: "Auth implementation" });
await jira.uploadAttachment({ issueKey: "CARD-42", filePath: "/tmp/screenshot.png" });

// Description formats — plain (default), markdown, or raw ADF
await jira.createIssue({
  projectKey: "CARD", issueType: "Task", summary: "Refactor auth",
  description: "## Goals\n\n- Remove legacy middleware\n- Add **OAuth2** support",
  descriptionFormat: "markdown",
});
await jira.updateIssue({
  issueKey: "CARD-42",
  description: JSON.stringify({ type: "doc", version: 1, content: [] }),
  descriptionFormat: "adf",
});

// Validate ADF before submitting
import { validateAdf, markdownToAdf } from "atlassian-tools/jira";
const adf = markdownToAdf("## Title\n\n- item one\n- item two");
const { valid, error } = validateAdf(adf);
if (!valid) throw new Error(error);

// Boards & sprints
const boards = await jira.listBoards();
const sprints = await jira.listSprints(boards[0].id, "active");
await jira.moveToSprint(sprints[0].id, ["CARD-42", "CARD-43"]);

// User search
const users = await jira.searchUsers("Jane Smith");
```

## Development

```bash
# Run CLI in dev mode (no build step)
npm run dev:cli -- confluence auth
npm run dev:cli -- jira list --project CARD

# Run MCP server in dev mode
npm run dev:mcp

# Build
npm run build

# Test
npm test

# Lint
npm run lint
```

## License

MIT — GeeveeH Software
