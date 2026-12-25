# Demo

Run `node examples/demo.js` from the repository root.

The script creates a temporary repository, records a synthetic regression (exit 9), validates the archive, and verifies that the same failure reproduces in a clean checkout.

Expected summary:

```json
{
  "recordedExit": 9,
  "replayStatus": "FAILED_EXPECTATION",
  "actualExit": 9
}
```

`FAILED_EXPECTATION` is the intended result: the failure reproduced, while `--require-success` correctly rejected the failing command.

Generated files in `examples/output/`:

- `broken-build.repropack` — the real ZIP receipt.
- `broken-build.html` — offline report extracted from that receipt.
- `verification.json` — actual replay result.
