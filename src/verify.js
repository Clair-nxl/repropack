import { mkdir, mkdtemp, lstat, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { git } from './git.js';
import { executeCaptured, run } from './process.js';
import { inspectPack } from './inspect.js';

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

async function safePath(root, relative) {
  const rootReal = await realpath(root);
  let current = rootReal;
  for (const segment of relative.split('/').filter((part) => part && part !== '.')) {
    current = path.join(current, segment);
    try {
      if ((await lstat(current)).isSymbolicLink()) throw new Error(`Symbolic link in replay path: ${relative}`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      break;
    }
  }
  const destination = path.resolve(rootReal, relative);
  if (!isInside(rootReal, destination)) throw new Error('Replay path escapes the checkout');
  if (destination === rootReal) return destination;
  await mkdir(path.dirname(destination), { recursive: true });
  const parentReal = await realpath(path.dirname(destination));
  if (!isInside(rootReal, parentReal)) throw new Error(`Replay parent escapes the checkout: ${rootReal} -> ${parentReal} (relative: ${path.relative(rootReal, parentReal)})`);
  return destination;
}

async function replayEnvironment(parent, recorded) {
  const home = path.join(parent, 'home');
  const temp = path.join(parent, 'tmp');
  await mkdir(home, { recursive: true });
  await mkdir(temp, { recursive: true });
  const allowed = new Set(['path', 'pathext', 'comspec', 'systemroot', 'windir', 'systemdrive', 'lang', 'lc_all']);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.has(key.toLowerCase())));
  const gitConfig = path.join(home, 'gitconfig');
  await writeFile(gitConfig, '');
  return { ...env, ...recorded, HOME: home, USERPROFILE: home, TMP: temp, TEMP: temp, TMPDIR: temp, XDG_CACHE_HOME: path.join(home, '.cache'), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: gitConfig, REPROPACK_REPLAY: '1' };
}

export async function verifyPack(file, options = {}) {
  const { manifest, entries } = await inspectPack(file);
  const parent = await mkdtemp(path.join(os.tmpdir(), 'repropack-'));
  const root = path.join(parent, 'repo');
  try {
    await git(['clone', '--no-checkout', '--no-hardlinks', manifest.source.url, root], process.cwd(), { timeoutMs: options.cloneTimeoutMs || 120000 });
    await git(['checkout', manifest.source.commit], root, { timeoutMs: 60000 });
    const patch = entries.get('changes.patch')?.toString('utf8') || '';
    if (patch.trim()) {
      await writeFile(path.join(parent, 'changes.patch'), patch);
      await git(['apply', '--check', path.join(parent, 'changes.patch')], root);
      await git(['apply', path.join(parent, 'changes.patch')], root);
    }
    for (const name of manifest.files.untracked || []) {
      if (!name.startsWith('untracked/')) throw new Error(`Invalid untracked entry: ${name}`);
      const data = entries.get(name);
      if (!data) throw new Error(`Missing untracked file: ${name}`);
      const destination = await safePath(root, name.slice('untracked/'.length));
      await writeFile(destination, data);
    }
    const cwd = await safePath(root, manifest.run.cwd);
    const env = await replayEnvironment(parent, manifest.environment?.variables || {});
    const started = Date.now();
    const result = manifest.run.argv?.length
      ? await executeCaptured(manifest.run.argv[0], manifest.run.argv.slice(1), { cwd, env, timeoutMs: manifest.run.timeoutMs })
      : await run(manifest.run.command, [], { cwd, env, timeoutMs: manifest.run.timeoutMs, shell: true });
    const reproduced = result.exitCode === manifest.result.exitCode && result.signal === manifest.result.signal;
    const passed = reproduced && (!options.requireSuccess || result.exitCode === 0);
    const actualEnvironment = { node: process.version, platform: process.platform, arch: process.arch };
    const drift = Object.keys(actualEnvironment).filter((key) => manifest.environment?.[key] && manifest.environment[key] !== actualEnvironment[key]);
    const report = {
      status: passed ? 'REPRODUCED' : reproduced ? 'FAILED_EXPECTATION' : 'DIVERGED',
      reproduced,
      expected: manifest.result,
      actual: { exitCode: result.exitCode, signal: result.signal, durationMs: Date.now() - started },
      command: manifest.run.command,
      commit: manifest.source.commit,
      environment: { recorded: manifest.environment, actual: actualEnvironment, drift },
      stdout: result.stdout,
      stderr: result.stderr,
      workspace: options.keep ? root : undefined,
    };
    if (options.reportPath) await writeFile(options.reportPath, `${JSON.stringify(report, null, 2)}\n`);
    return report;
  } finally {
    if (options.keep) {
      // The caller receives the path in the report for inspection.
    } else {
      await rm(parent, { recursive: true, force: true });
    }
  }
}
