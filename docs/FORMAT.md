# ReproPack format v1

A `.repropack` is a ZIP archive. The reference writer uses stored entries; the reader accepts stored and deflated entries. Entry names use `/` and must not be absolute or contain `..` path components.

## Required entries

- `manifest.json`: UTF-8 JSON with `format: "repropack/v1"`.
- `changes.patch`: output of `git diff --binary HEAD -- .`; may be empty.
- `run.log`: redacted display log.
- `report.html`: standalone HTML preview.
- `checksums.sha256`: a JSON object mapping every content entry name to its SHA-256 hex digest.
- `digest.txt`: SHA-256 over all entries except `checksums.sha256` and `digest.txt` themselves.

`untracked/...` entries are optional and are listed in `manifest.files.untracked`.

## Manifest

Important fields:

```json
{
  "format": "repropack/v1",
  "id": "uuid",
  "createdAt": "ISO-8601 timestamp",
  "project": { "name": "repository-name" },
  "source": { "kind": "git", "url": "origin or local path", "commit": "full HEAD", "localOnly": false },
  "run": { "command": "redacted display command", "argv": ["original", "arguments"], "cwd": ".", "shell": "cmd or sh", "timeoutMs": 120000 },
  "environment": { "node": "v...", "platform": "win32", "arch": "x64", "os": "...", "variables": {} },
  "result": { "exitCode": 1, "signal": null, "durationMs": 123 },
  "files": { "patch": "changes.patch", "log": "run.log", "untracked": ["untracked/path.txt"], "skippedUntracked": [{ "path": "large.bin", "reason": "over-size-limit", "sizeBytes": 1000001 }] },
  "warnings": []
}
```

The reference implementation executes `argv` directly where possible, avoiding shell reinterpretation. On Windows it resolves extensionless commands such as `npm` through `PATH`/`PATHEXT`; `.cmd`/`.bat` commands then use the platform shell with conservative metacharacter rejection. `run.command` is derived from `argv` and inspection rejects disagreement. The original `argv` is preserved for faithful replay; archive preflight rejects recognized credentials instead of replaying redacted arguments.

## Resource limits

The reference reader accepts at most 64 MB of archive bytes, 1,024 entries, 16 MB per entry, and 64 MB total declared uncompressed bytes. Deflate output is capped by the validated per-entry limit before checksum verification. `inspect` checks the file size before reading it. The writer enforces the same budgets.

## Integrity verification

`inspect` reads the central directory, validates paths and entry CRC32 values, requires the checksum set to cover exactly the content entries, recomputes each SHA-256, and compares the full content digest. Entry ordering uses Unicode code units rather than host locale. Changing bytes, names, metadata, or the digest invalidates the archive.

Integrity detects modification; it does not prove who created the archive. Authentic provenance requires a future signing mechanism.

## Replay algorithm

1. Validate the archive without running its command.
2. Clone `source.url` into a fresh temporary directory and check out `source.commit`.
3. Run `git apply --check`, then apply `changes.patch` if non-empty.
4. Restore every listed untracked file.
5. Execute the recorded command in `run.cwd` with the original timeout.
6. Compare exit code and signal. With `requireSuccess`, also require exit code 0. Verification output includes recorded/actual Node, platform, and architecture plus a `drift` list; drift does not change status.
7. Delete the temporary workspace unless `--keep` was supplied.

Statuses: `REPRODUCED`, `DIVERGED`, and `FAILED_EXPECTATION` (outcome matched, but success was required and the command failed).
