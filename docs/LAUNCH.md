# ReproPack launch playbook

## Positioning

**Don't paste logs. Attach a runnable receipt.**

ReproPack is for maintainers and AI coding agents that need evidence they can inspect and replay, not another pasted terminal transcript.

Primary audience: JavaScript/TypeScript maintainers, developer-tool builders, and teams using coding agents. Expand to other ecosystems only after the core workflow is validated there.

North Star: **Weekly Verified Receipts** — unique receipts independently replayed with `REPRODUCED` by someone other than the recorder. Stars are a secondary awareness metric, not proof of activation.

## Release gate

- [ ] `node --check bin/repropack.js` and `node --test` pass locally.
- [ ] CI passes on Windows, macOS, and Linux with Node 20 and 22.
- [ ] `node examples/demo.js` regenerates the expected failing receipt and verification report.
- [ ] The GitHub Release archive contains no generated output or credentials.
- [ ] A second person or machine verifies at least one receipt.
- [ ] Public sample patches and untracked files receive a secret review.
- [ ] README claims match the implementation; do not claim sandboxed or hermetic replay.
- [ ] GitHub repository metadata, topics, license, and release notes are ready; no npm publication is required.

## First 30 days

### Days 1–4: prove the core loop

1. Publish v0.1.0 after the release gate passes.
2. Record receipts for a text patch, a binary patch, and an untracked fixture.
3. Verify them from a clean directory on at least two operating systems.
4. Time the full install → record → inspect → verify path and write down every failure.

### Days 5–10: earn the first real users

1. Ask five maintainers with active bug queues to try one real issue each.
2. Publish three reviewed public examples with the original issue, receipt, HTML, and independent replay result.
3. Publish the Show HN post using the real demo, with the replay limitations stated plainly.
4. Classify feedback into install, redaction, clone, dependency, and exit-semantics failures. Fix activation blockers first.

### Days 11–21: make evidence trustworthy

1. v0.1.1: expand archive-wide secret preflight and environment diagnostics from external replay evidence.
2. Expand environment-drift and skipped-file diagnostics based on external replay failures.
3. Add CI usage examples and document dependency setup for fresh clones.
4. Hold contributor week: triage the issue drafts below and review external pull requests promptly.

### Days 22–30: scale only what works

1. Prototype replay from an explicit local mirror/cache with networking disabled. Keep the limitation documented until it works.
2. Publish activation and replay-reliability data, including failures.
3. Ship v0.2.0 only if it contains a meaningful capability improvement.
4. Choose the next month from measured user problems, not feature requests collected without usage.

## Day 30 scorecard

| Metric | Target |
| --- | ---: |
| Weekly Verified Receipts | ≥20 |
| Receipts across dogfooding/pilot repositories | ≥30 across ≥5 repos |
| Observed users recording within 5 minutes | ≥70% |
| Activated users independently verifying within 10 minutes | ≥50% |
| Independent replay success when declared dependencies exist | ≥80% |
| Activated users creating a second receipt within 7 days | ≥30% |
| Median issue-to-confirmed-reproduction time | <10 minutes |
| Public samples automatically scanned and manually reviewed | 100% |
| External pull requests merged | ≥3 |
| GitHub stars | 500 stretch indicator; never purchased or exchanged |

## Good first issue drafts

### Ed25519 receipt signing

Sign the canonical content digest and allow verification with an explicitly trusted public key. Keep unsigned receipts supported, and never describe an unsigned self-checksum as proof of authorship.

### Configurable output comparison policies

Keep exit-code/signal comparison as the default, then add an explicit opt-in normalized stdout comparison. Document normalization and ensure the default result remains backward compatible.

### Explicit dependency setup hooks

Prototype an opt-in setup command for a fresh clone, with a separate trust prompt and timeout. Record whether setup or the original command caused divergence; do not run setup implicitly during inspection.

### Preserve executable untracked-file modes

Record executable bits for untracked files and restore them during replay, with Linux and macOS integration coverage. Preserve the Windows fallback explicitly.

### Replay from an explicit local mirror or cache

Allow a caller-provided mirror to supply the base commit while networking is disabled. Verify commit identity and test the path on two operating systems before calling it offline replay.

## Weekly review

Publish the number of receipts created, independently verified, and abandoned; median activation time; top replay failure causes; and what changed because of them. Do not repeat launch posts without a substantive new result.
