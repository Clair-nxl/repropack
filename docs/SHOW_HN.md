# Show HN draft

## Title

Show HN: ReproPack – Don’t paste logs; attach a runnable receipt

Alternative: Show HN: ReproPack – Replay bug reports in a fresh Git checkout

## Post

I built ReproPack because a pasted stack trace often omits the exact working tree and command that produced it. Coding agents make this worse: “tests pass” is a claim, not portable evidence.

ReproPack records a real command into a `.repropack` ZIP containing the Git base commit, binary patch, untracked files, exact argv, exit code/signal, redacted output, and checksums. It also emits a standalone HTML report that makes no network requests.

A maintainer can inspect the evidence without executing it, or run `repropack verify` to clone the base revision, apply the changes, replay the command, and compare the actual exit code and signal.

The included demo records a command that exits 9, replays it in a fresh checkout, observes exit 9 again, and returns `REPRODUCED`. With `--require-success`, that same replay is `FAILED_EXPECTATION`: reproducing a failure and requiring success are deliberately separate semantics.

Current boundaries: replay needs access to the repository origin and the original environment/dependencies; it is not a sandbox or a hermetic/offline build system. Patches and untracked file contents are preserved as-is, so shared receipts need review. The project currently targets Node.js 20+ and Git and has no runtime npm dependencies.

I’m looking for maintainers willing to try it on one real bug report. The most useful feedback is where install, recording, fresh-clone replay, or result semantics break down.

## Demo transcript

```text
$ node examples/demo.js
recordedExit=9
replayStatus=FAILED_EXPECTATION
actualExit=9
$ node --test
tests 18
pass 17
skipped 1
fail 0
```

Update these numbers if the test suite changes; keep the transcript tied to the actual demo.
