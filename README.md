# ReproPack

[![CI](https://github.com/Clair-nxl/repropack/actions/workflows/ci.yml/badge.svg)](https://github.com/Clair-nxl/repropack/actions/workflows/ci.yml)
[![GitHub Packages](https://img.shields.io/badge/registry-GitHub%20Packages-2b7bb9?logo=github)](https://github.com/users/Clair-nxl/packages/npm/repropack)
[![Node.js ≥20](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![MIT license](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

**Don’t paste logs. Attach a runnable receipt.**

ReproPack turns a real command, its Git state, its output, and its exit code into one `.repropack` file. A maintainer can inspect the evidence, then replay it in a clean checkout — without asking for another round of “what changed on your machine?”

```text
your working tree          one portable receipt          clean checkout
commit + patch        ──▶  manifest.json + changes  ──▶  same state
command + output      ──▶  run.log + report.html    ──▶  rerun command
exit code             ──▶  SHA-256 checksums        ──▶  REPRODUCED?
```

## Why another debugging tool?

A log says what you saw. A ReproPack lets someone else run it.

- **Real state:** base commit, binary Git diff, and untracked files.
- **Real outcome:** exit code, signal, duration, stdout, and stderr.
- **Real replay:** clone, checkout, apply, rerun, compare.
- **Easy handoff:** one ZIP plus a standalone HTML preview.
- **Agent-ready:** the same operations are available over MCP.
- **Small core:** Node.js ≥20, no runtime dependencies, no daemon.

## Quickstart

安装走 GitHub Packages（公共包，但 GitHub 的 npm registry 要求携带令牌读取，令牌只需 `read:packages` 权限）：

```bash
# 1) 任意目录写一份 .npmrc（${NODE_AUTH_TOKEN} 由环境变量提供，不要写死令牌）
cat > ~/.npmrc <<'NPMRC'
@clair-nxl:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
NPMRC

# 2) 设置令牌（GitHub → Settings → Developer settings → Personal access tokens）
export NODE_AUTH_TOKEN=ghp_你的令牌

# 3) 安装
npm install --global @clair-nxl/repropack

# 或者直接从仓库装，不需要任何令牌：
git clone https://github.com/Clair-nxl/repropack.git
cd repropack
npm install -g .

# 不想安装？直接用 GitHub 源码运行（免令牌）：
npx github:Clair-nxl/repropack --help

# 在任意有 HEAD 提交的 Git 仓库里：
repropack record --output bug.repropack -- npm test

# 只检查、不执行任何东西：
repropack inspect bug.repropack

# 在临时干净检出里回放：
repropack verify bug.repropack
```

`REPRODUCED` means the replay produced the **same exit code and signal** as the original run. It does not mean the command passed.

For CI or a fix check, additionally require a successful replay:

```bash
repropack verify bug.repropack --require-success --json
```

The command exits non-zero when the result diverges or the required success condition fails. Add `--keep` to retain the replay workspace for inspection.

## A 60-second demo

```bash
npm run demo
```

The demo creates a disposable Git repository, introduces a failing change, records it, validates the archive, and replays it in a clean checkout. Outputs stay under `examples/output/`.

## What goes into a receipt?

| Entry | Purpose |
| --- | --- |
| `manifest.json` | Source, command, environment allowlist, result, warnings |
| `changes.patch` | Binary-capable diff against `HEAD` |
| `untracked/` | Untracked files within size limits |
| `run.log` | Redacted command output and exit evidence |
| `report.html` | Offline, human-readable preview |
| `checksums.sha256` | Per-entry SHA-256 |
| `digest.txt` | Digest of the complete archive contents |

See [the format contract](docs/FORMAT.md).

## Use it from an AI agent

Start the stdio MCP server:

```bash
repropack mcp
```

Example MCP client configuration:

```json
{
  "mcpServers": {
    "repropack": {
      "command": "repropack",
      "args": ["mcp"]
    }
  }
}
```

Tools:

- `repropack_record({ command: ["npm", "test"], cwd, output, timeoutMs })`
- `repropack_inspect({ file })`
- `repropack_verify({ file, requireSuccess })`

A typical agent loop is: reproduce first, attach the receipt to the issue, replay after the fix with `requireSuccess: true`.

## Privacy and replay boundaries

**Review every receipt before sharing it.**

- Command metadata and captured logs go through best-effort credential redaction. Environment capture is an allowlist, not a full environment dump.
- **Source patches and untracked files are preserved byte-for-byte so replay remains faithful. They are not rewritten.** An archive-wide preflight rejects supported credential patterns before artifacts are written; this is a safety check, not a guarantee that every secret is recognized.
- Credential-like command arguments are rejected instead of being silently changed. Use a non-secret test fixture so replay executes exactly the original argv.
- `.env`, `.npmrc`, `.netrc`, `.pypirc`, common key/credential files, and symbolic links are skipped and recorded in `skippedUntracked`. Ignored files, including `node_modules`, are not captured; replay may require dependency setup.
- A receipt records a command; it is not a VM, container, dependency lock, network sandbox, or deterministic-build proof. External services, environment differences, and missing dependencies can make replay diverge.
- With no `origin`, verification uses the original local repository path and reports a warning. Such a receipt is portable evidence, but not a self-contained repository backup.
- `verify` executes the recorded command with an isolated HOME/temp directory, a minimal environment, and no shared local Git object hardlinks. It is still not a security sandbox: inspect untrusted receipts first and replay them only in an environment intended for untrusted code.

## Commands

```text
repropack record [--output FILE] [--timeout MS] -- COMMAND [ARGS...]
repropack verify FILE [--require-success] [--keep] [--json]
repropack inspect FILE [--json]
repropack mcp
```

Defaults: 120-second command timeout, 10 MB patch limit, 1 MB per untracked file. Untracked files above the limit are listed in warnings and `manifest.files.skippedUntracked` with a machine-readable reason and size.

Archive inspection is bounded to 64 MB on disk, 1,024 entries, 16 MB per entry, and 64 MB total declared uncompressed content. Deflate decompression has an output cap, and inspection checks file size before reading the archive.

## Programmatic API

```js
import { recordPack, inspectPack, verifyPack } from 'repropack';

await recordPack({ cwd: process.cwd(), command: ['npm', 'test'], output: 'bug.repropack' });
await inspectPack('bug.repropack');
const report = await verifyPack('bug.repropack', { requireSuccess: true });
console.log(report.status);
```

## Development

```bash
npm run check
npm run test:coverage
npm pack --dry-run
```

The integration tests create disposable Git repositories and exercise real record → inspect → clean-room verify flows. No commit or push is performed in your working repository.

## Roadmap

- The v0.1.0 MVP includes ZIP integrity, binary patches, untracked files, offline reports, the CLI, JavaScript API, and MCP stdio server.
- [Full roadmap](ROADMAP.md)
- [Changelog](CHANGELOG.md)
- [Launch playbook](docs/LAUNCH.md)
- [Show HN draft](docs/SHOW_HN.md)
- [Contributing guide](CONTRIBUTING.md)

## License

MIT © ReproPack contributors
