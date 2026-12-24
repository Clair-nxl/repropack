import { run } from './process.js';
import { realpath } from 'node:fs/promises';

export async function git(args, cwd, options = {}) {
  const result = await run('git', args, { cwd, timeoutMs: options.timeoutMs || 30000 });
  if (result.exitCode !== 0 && !options.allowFailure) {
    throw new Error(`git ${args.join(' ')} failed: ${(result.stderr || result.stdout).trim()}`);
  }
  return result;
}

export async function repositoryInfo(cwd) {
  const root = await realpath((await git(['rev-parse', '--show-toplevel'], cwd)).stdout.trim());
  const commit = (await git(['rev-parse', 'HEAD'], root)).stdout.trim();
  const remote = await git(['remote', 'get-url', 'origin'], root, { allowFailure: true });
  return {
    root,
    commit,
    url: remote.exitCode === 0 ? remote.stdout.trim() : root,
    localOnly: remote.exitCode !== 0,
  };
}
