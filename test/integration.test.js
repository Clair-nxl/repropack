import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { git } from '../src/git.js';
import { recordPack } from '../src/record.js';
import { inspectPack } from '../src/inspect.js';
import { verifyPack } from '../src/verify.js';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'repropack-fixture-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await git(['init'], root);
  await git(['config', 'user.email', 'test@example.com'], root);
  await git(['config', 'user.name', 'ReproPack Test'], root);
  await writeFile(path.join(root, 'value.txt'), 'before\n');
  await git(['add', '.'], root);
  await git(['commit', '-m', 'initial'], root);
  return root;
}

test('record, inspect and clean-room verify reproduce a patched run', async (t) => {
  const root = await fixture(t);
  await writeFile(path.join(root, 'value.txt'), 'after\n');
  await writeFile(path.join(root, 'extra.txt'), 'untracked evidence\n');
  const script = 'const fs=require("fs");if(fs.readFileSync("value.txt","utf8").trim()!=="after"||!fs.existsSync("extra.txt"))process.exit(2);console.log("fixture passed")';
  const output = path.join(root, 'result.repropack');
  const recorded = await recordPack({ cwd: root, command: [process.execPath, '-e', script], output });
  assert.equal(recorded.manifest.result.exitCode, 0);
  const inspected = await inspectPack(output);
  assert.equal(inspected.manifest.format, 'repropack/v1');
  assert.match(inspected.entries.get('report.html').toString(), /COMMAND PASSED/);
  const report = await verifyPack(output);
  assert.equal(report.status, 'REPRODUCED');
  assert.equal(report.actual.exitCode, 0);
  assert.deepEqual(report.environment.drift, []);
});

test('record normalizes repository and working-directory paths', async (t) => {
  const root = await fixture(t);
  const alternate = process.platform === 'win32' ? root.replace(/^([A-Za-z]):/, (_, drive) => `${drive.toLowerCase()}:`) : path.join(root, '.');
  const output = path.join(root, 'normalized.repropack');
  const { manifest } = await recordPack({ cwd: alternate, command: [process.execPath, '-e', ''], output });
  assert.equal(manifest.run.cwd, '.');
  assert.equal((await inspectPack(output)).manifest.run.cwd, '.');
});

test('verification distinguishes reproduction from a successful check', async (t) => {
  const root = await fixture(t);
  const output = path.join(root, 'failure.repropack');
  await recordPack({ cwd: root, command: [process.execPath, '-e', 'console.log("expected failure");process.exit(7)'], output });
  const reproduced = await verifyPack(output);
  assert.equal(reproduced.status, 'REPRODUCED');
  assert.equal(reproduced.actual.exitCode, 7);
  const required = await verifyPack(output, { requireSuccess: true });
  assert.equal(required.status, 'FAILED_EXPECTATION');
});

test('captured logs redact dummy credentials', async (t) => {
  const root = await fixture(t);
  const output = path.join(root, 'secret.repropack');
  await recordPack({ cwd: root, command: [process.execPath, '-e', 'console.log(["API","KEY"].join("_")+"="+["do","not","store","this"].join("-"))'], output });
  const { entries } = await inspectPack(output);
  assert.doesNotMatch(entries.get('run.log').toString(), /do-not-store-this/);
  assert.doesNotMatch(entries.get('report.html').toString(), /do-not-store-this/);
  assert.doesNotMatch(entries.get('manifest.json').toString(), /do-not-store-this/);
});

test('binary patches and untracked binary files survive clean-room replay', async (t) => {
  const root = await fixture(t);
  await writeFile(path.join(root, 'value.bin'), Buffer.from([0, 1, 2, 3]));
  await git(['add', 'value.bin'], root);
  await git(['commit', '-m', 'add binary'], root);
  await writeFile(path.join(root, 'value.bin'), Buffer.from([0, 1, 2, 255, 254, 4]));
  await writeFile(path.join(root, 'extra.bin'), Buffer.from([9, 0, 255]));
  await writeFile(path.join(root, 'too-large.txt'), 'x'.repeat(1_000_001));
  const script = 'const fs=require("fs"),c=require("crypto");const h=p=>c.createHash("sha256").update(fs.readFileSync(p)).digest("hex");if(h("value.bin")!=="b544e70257a568a97e6cbb64853218eb2245c1ca8c6ecdca77272719b0959970"||h("extra.bin")!=="2c2863861bde056a6843ba8adb9f890bc97b983d30de534b0221c0537f85a148")process.exit(2)';
  const output = path.join(root, 'binary.repropack');
  const { manifest } = await recordPack({ cwd: root, command: [process.execPath, '-e', script], output });
  assert.equal(manifest.result.exitCode, 0);
  assert.deepEqual(manifest.files.skippedUntracked, [{ path: 'too-large.txt', reason: 'over-size-limit', sizeBytes: 1_000_001 }]);
  const report = await verifyPack(output);
  assert.equal(report.status, 'REPRODUCED');
  assert.equal(report.actual.exitCode, 0);
});
