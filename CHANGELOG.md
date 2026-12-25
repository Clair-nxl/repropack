# Changelog

## Unreleased

- Remove automatic npm/GitHub Packages publishing and all registry authentication from CI.
- Run syntax checks and tests directly with Node.js; distribute releases only through GitHub Releases.
- Add a tag-triggered GitHub Release workflow that builds the source tarball with `git archive` (no npm CLI, no registry token).
- Keep CI on Linux and Windows hosted runners only; macOS runners were cancelled before start due to capacity.

## 0.1.0 — 2026-12-24

Initial public MVP.

- Record Git base commit, pre-execution binary patch, untracked files, exact argv, result, environment allowlist, and redacted logs in a portable `.repropack` ZIP.
- Inspect archive integrity and replay in a fresh clone without shared local object hardlinks or inherited host environment variables.
- Compare exit codes and signals; opt into `--require-success` for CI health checks.
- Generate a standalone HTML report and call record, inspect, and verify through newline-delimited MCP stdio.
- Reject supported credential patterns before execution/artifact writes, skip sensitive files and symbolic links, and validate replay paths.
- Bound archive inspection and Deflate decompression, resolve Windows commands through `PATH`/`PATHEXT`, and cover common registry/CI credential configurations.
- Include the self-contained demo, cross-platform CI, MIT license, contributor guide, format specification, and 30-day launch plan.
- Ship a token-free GitHub Release tarball for direct download.

Verification is not a security sandbox, and checksums establish archive integrity rather than authorship.
