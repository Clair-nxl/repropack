import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { git } from '../src/git.js';
import { recordPack } from '../src/record.js';
import { inspectPack } from '../src/inspect.js';
import { verifyPack } from '../src/verify.js';
import { createZip, digestEntries } from '../src/zip.js';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'repropack-security-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await git(['init'], root);
  await git(['config', 'user.email', 'test@example.com'], root);
  await git(['config', 'user.name', 'ReproPack Test'], root);
  await writeFile(path.join(root, 'value.txt'), 'before\n');
  await git(['add', '.'], root);
  await git(['commit', '-m', 'initial'], root);
  return root;
}

test('captures the working tree before the recorded command mutates it', async (t) => {
  const root = await fixture(t);
  const script = 'const fs=require("fs");if(fs.readFileSync("value.txt","utf8").trim()!=="before")process.exit(2);fs.writeFileSync("value.txt","after\n")';
  const output = path.join(root, 'baseline.repropack');
  await recordPack({ cwd: root, command: [process.execPath, '-e', script], output });
  assert.equal((await inspectPack(output)).entries.get('changes.patch').toString(), '');
  assert.equal((await verifyPack(output)).status, 'REPRODUCED');
});

test('rejects credential-like source and arguments before execution or artifact writes', async (t) => {
  const root = await fixture(t);
  const output = path.join(root, 'secret.repropack');
  await assert.rejects(recordPack({ cwd: root, command: [process.execPath, '-e', 'console.log(process.argv[1])', 'API_KEY=abc123verysecret'], output }), /Command arguments contain credential-like data/);
  await writeFile(path.join(root, 'value.txt'), 'API_KEY=abc123verysecret\n');
  await assert.rejects(recordPack({ cwd: root, command: [process.execPath, '-e', 'require("fs").writeFileSync("ran","yes")'], output }), /Credential-like content detected in changes.patch/);
  await assert.rejects(readFile(output), /ENOENT/);
  await assert.rejects(readFile(path.join(root, 'ran')), /ENOENT/);
});

test('skips sensitive files and symbolic links instead of reading their targets', async (t) => {
  const root = await fixture(t);
  const outside = path.join(root, '..', 'outside-secret.txt');
  await writeFile(outside, 'API_KEY=abc123verysecret');
  t.after(() => rm(outside, { force: true }));
  await writeFile(path.join(root, '.env'), 'API_KEY=abc123verysecret');
  try { await symlink(outside, path.join(root, 'evidence.txt')); } catch (error) {
    if (['EPERM', 'EACCES'].includes(error.code)) { t.skip('Symbolic links require additional Windows privilege'); return; }
    throw error;
  }
  const output = path.join(root, 'links.repropack');
  const { manifest } = await recordPack({ cwd: root, command: [process.execPath, '-e', ''], output });
  assert.deepEqual(manifest.files.skippedUntracked.map((item) => item.reason).sort(), ['sensitive-file', 'symbolic-link']);
  const { entries } = await inspectPack(output);
  assert.equal(entries.has('untracked/evidence.txt'), false);
  assert.equal(entries.has('untracked/.env'), false);
});

test('skips common credential config files on every platform', async (t) => {
  const root = await fixture(t);
  for (const name of ['.npmrc', '.netrc', '.pypirc', '.dockercfg', '.git-credentials']) {
    await writeFile(path.join(root, name), 'password very-secret-password\n');
  }
  const output = path.join(root, 'configs.repropack');
  const { manifest } = await recordPack({ cwd: root, command: [process.execPath, '-e', ''], output });
  assert.equal(manifest.files.skippedUntracked.filter((item) => item.reason === 'sensitive-file').length, 5);
  const { entries } = await inspectPack(output);
  for (const name of ['.npmrc', '.netrc', '.pypirc', '.dockercfg', '.git-credentials']) assert.equal(entries.has(`untracked/${name}`), false);
});

test('rejects composite credentials in ordinary untracked files before execution', async (t) => {
  const root = await fixture(t);
  await writeFile(path.join(root, 'settings.json'), '{"client_secret":"very-secret-password"}\n');
  const output = path.join(root, 'composite.repropack');
  await assert.rejects(recordPack({ cwd: root, command: [process.execPath, '-e', 'require("fs").writeFileSync("ran","yes")'], output }), /Credential-like content detected in untracked\/settings.json/);
  await assert.rejects(readFile(output), /ENOENT/);
  await assert.rejects(readFile(path.join(root, 'ran')), /ENOENT/);
  await writeFile(path.join(root, 'settings.json'), '{"clientSecret":"very-secret-password"}\n');
  await assert.rejects(recordPack({ cwd: root, command: [process.execPath, '-e', ''], output }), /Credential-like content detected in untracked\/settings.json/);
  await rm(path.join(root, 'settings.json'));
  await assert.rejects(recordPack({ cwd: root, command: [process.execPath, '--token', 'very-secret-password'], output }), /Command arguments contain credential-like data/);
  await assert.rejects(readFile(output), /ENOENT/);
});

test('Windows resolves npm through PATHEXT for record and clean-room replay', { skip: process.platform !== 'win32' }, async (t) => {
  const root = await fixture(t);
  const output = path.join(root, 'npm.repropack');
  const { manifest } = await recordPack({ cwd: root, command: ['npm', '--version'], output });
  assert.equal(manifest.result.exitCode, 0);
  const report = await verifyPack(output);
  assert.equal(report.status, 'REPRODUCED', report.stderr);
  assert.equal(report.actual.exitCode, 0);
});

test('removes remote URL userinfo from the manifest', async (t) => {
  const root = await fixture(t);
  await git(['remote', 'add', 'origin', 'https://user:ghp_12345678901234567890@example.com/repo.git'], root);
  const output = path.join(root, 'remote.repropack');
  await recordPack({ cwd: root, command: [process.execPath, '-e', ''], output });
  const { manifest } = await inspectPack(output);
  assert.equal(manifest.source.url, 'https://example.com/repo.git');
  assert.doesNotMatch(JSON.stringify(manifest), /ghp_12345678901234567890/);
});

test('inspect rejects a display command that disagrees with argv', async (t) => {
  const root = await fixture(t);
  const output = path.join(root, 'valid.repropack');
  await recordPack({ cwd: root, command: [process.execPath, '-e', ''], output });
  const { manifest, entries } = await inspectPack(output);
  manifest.run.command = 'npm test';
  entries.set('manifest.json', Buffer.from(JSON.stringify(manifest)));
  entries.delete('checksums.sha256');
  entries.delete('digest.txt');
  const checksums = Object.fromEntries([...entries].map(([name, data]) => [name, createHash('sha256').update(data).digest('hex')]));
  entries.set('checksums.sha256', Buffer.from(JSON.stringify(checksums)));
  entries.set('digest.txt', Buffer.from(digestEntries(entries)));
  const bad = path.join(root, 'bad.repropack');
  await writeFile(bad, createZip(Object.fromEntries(entries)));
  await assert.rejects(inspectPack(bad), /Display command and argv disagree/);
});

test('CLI only parses options before the command separator', async (t) => {
  const root = await fixture(t);
  const binary = path.resolve('bin/repropack.js');
  const child = spawn(process.execPath, [binary, 'record', '--', process.execPath, '-e', '', '--output', 'result.txt'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const exitCode = await new Promise((resolve) => child.on('close', resolve));
  assert.equal(exitCode, 0, stderr);
  const files = await readdir(root);
  assert.equal(files.filter((name) => name.endsWith('.repropack')).length, 1);
  assert.equal(files.includes('result.txt'), false);
});

test('replay does not inherit arbitrary host environment variables', async (t) => {
  const root = await fixture(t);
  const key = 'REPROPACK_TEST_ISOLATION';
  const previous = process.env[key];
  delete process.env[key];
  t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  const output = path.join(root, 'environment.repropack');
  await recordPack({ cwd: root, command: [process.execPath, '-e', `if(process.env.${key})process.exit(4)`], output });
  process.env[key] = 'host-value';
  const report = await verifyPack(output);
  assert.equal(report.status, 'REPRODUCED');
  assert.equal(report.actual.exitCode, 0);
});
