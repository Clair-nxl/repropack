# Roadmap

ReproPack advances by independently verified use, not by feature count.

## v0.1.0 — runnable receipt MVP

- Record Git base, tracked patch, untracked files, exact argv, environment, result, and redacted logs.
- Inspect integrity-checked ZIP receipts and read standalone HTML reports.
- Replay in a clean checkout and distinguish reproduction from required success.
- Verify binary patches and untracked binary files in clean-room tests.
- Report environment drift and machine-readable skipped-file reasons.
- Reject supported credential patterns across the archive before writing artifacts.
- Use record, inspect, and verify through the CLI or MCP.

## v0.1.1 — trust and coverage

- Ed25519 receipt signing and trusted-public-key verification.
- Extended MCP tool-call and error-contract coverage.

## v0.1.2 — repeatable environments

- Explicit dependency setup hooks with clear trust semantics.
- CI recorder/verifier examples.
- Replay from an explicit local repository mirror/cache.
- Better diagnostics for missing tools and environment differences.

## Later, only with user evidence

- Optional process/network/filesystem sandbox adapters by platform.
- Language-specific environment manifests and setup recipes.
- Issue tracker integrations and richer HTML diff review.
- Evidence bundles for multiple related commands.

Replay remains an explicit action. ReproPack will not describe itself as hermetic, self-contained, or sandboxed until the corresponding implementation and tests support those words.
