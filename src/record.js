import { mkdir, readFile, writeFile, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { git, repositoryInfo } from './git.js';
import { formatCommand, executeCaptured, shellForCurrentPlatform } from './process.js';
import { findSecrets, redact, redactEnvironment } from './redact.js';
import { createZip, digestEntries } from './zip.js';
import { renderReport } from './report.js';

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'run';
}

async function untrackedEntries(root, outputPath, maxBytes) {
  const listing = await git(['ls-files', '--others', '--exclude-standard', '-z'], root);
  const entries = {};
  const skipped = [];
  for (const relative of listing.stdout.split('\0').filter(Boolean)) {
    const absolute = path.resolve(root, relative);
    const reportPath = outputPath.replace(/\.repropack$/, '.html');
    if (absolute === outputPath || absolute === reportPath || relative.split(/[\\/]/).includes('node_modules')) continue;
    const info = await lstat(absolute);
    const sensitive = /(^|\/)(?:\.env(?:\..+)?|\.npmrc|\.netrc|\.pypirc|\.dockercfg|\.git-credentials|[^/]+\.(?:pem|key|p12|pfx|keystore|jks)|id_(?:rsa|ed25519)|credentials(?:\.json)?)$/i.test(relative.replaceAll('\\', '/'));
    if (sensitive || info.isSymbolicLink() || !info.isFile() || info.size > maxBytes) {
      skipped.push({ path: relative, reason: sensitive ? 'sensitive-file' : info.isSymbolicLink() ? 'symbolic-link' : info.isFile() ? 'over-size-limit' : 'not-a-regular-file', sizeBytes: info.size });
      continue;
    }
    entries[`untracked/${relative.replaceAll('\\', '/')}`] = await readFile(absolute);
  }
  return { entries, skipped };
}

function cleanRemote(value) {
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return value;
  try {
    const url = new URL(value);
    url.username = '';
    url.password = '';
    return url.toString();
  } catch {
    return value;
  }
}

function assertNoSecrets(entries) {
  for (const [name, data] of Object.entries(entries)) {
    const text = Buffer.isBuffer(data) ? data.toString('utf8') : String(data);
    const found = findSecrets(text);
    if (found.length) throw new Error(`Credential-like content detected in ${name} (${found.join(', ')}). Remove it before recording; no receipt was written.`);
  }
}

export async function recordPack(options) {
  const cwd = await realpath(path.resolve(options.cwd || process.cwd()));
  if (!options.command?.length) throw new Error('Add a command after --, for example: repropack record -- npm test');
  if (findSecrets(options.command.join('\n')).length) throw new Error('Command arguments contain credential-like data. Use a non-secret test fixture so replay executes the same argv.');
  const repo = await repositoryInfo(cwd);
  const relativeCwd = path.relative(repo.root, cwd).replaceAll('\\', '/') || '.';
  const text = formatCommand(options.command);
  const shell = shellForCurrentPlatform();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outputPath = path.resolve(cwd, options.output || `${slug(path.basename(repo.root))}-${stamp}.repropack`);
  const patchResult = await git(['diff', '--binary', 'HEAD', '--', '.'], repo.root);
  if (Buffer.byteLength(patchResult.stdout) > (options.maxPatchBytes || 10_000_000)) {
    throw new Error('Patch exceeds 10 MB. Commit or reduce the change before packing.');
  }
  const untracked = await untrackedEntries(repo.root, outputPath, options.maxFileBytes || 1_000_000);
  assertNoSecrets({ 'changes.patch': patchResult.stdout, ...untracked.entries });
  const started = Date.now();
  const result = await executeCaptured(options.command[0], options.command.slice(1), { cwd, timeoutMs: options.timeoutMs || 120000 });
  const durationMs = Date.now() - started;
  const output = `$ ${text}\n\n${result.stdout}${result.stderr ? `\n[stderr]\n${result.stderr}` : ''}`;
  const manifest = {
    format: 'repropack/v1',
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    project: { name: path.basename(repo.root) },
    source: { kind: 'git', url: cleanRemote(repo.url), commit: repo.commit, localOnly: repo.localOnly },
    run: {
      command: redact(text),
      argv: [...options.command],
      cwd: relativeCwd,
      shell: shell.kind,
      timeoutMs: options.timeoutMs || 120000,
    },
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      os: `${os.type()} ${os.release()}`,
      variables: redactEnvironment(),
    },
    result: { exitCode: result.exitCode, signal: result.signal, durationMs },
    files: { patch: 'changes.patch', log: 'run.log', untracked: Object.keys(untracked.entries), skippedUntracked: untracked.skipped },
    warnings: [
      ...(repo.localOnly ? ['No origin remote: verification uses the original local repository path.'] : []),
      ...(untracked.skipped.length ? [`Skipped untracked files: ${untracked.skipped.map((item) => item.path).join(', ')}`] : []),
      ...(result.exitCode === null ? ['The command ended without a numeric exit code.'] : []),
    ],
  };
  const entries = {
    'manifest.json': `${JSON.stringify(manifest, null, 2)}\n`,
    'changes.patch': patchResult.stdout,
    'run.log': redact(output),
    ...untracked.entries,
  };
  entries['report.html'] = renderReport(manifest, entries['run.log'], entries['changes.patch']);
  const entryMap = new Map(Object.entries(entries).map(([name, value]) => [name, Buffer.isBuffer(value) ? value : Buffer.from(value)]));
  const checksums = Object.fromEntries([...entryMap].map(([name, data]) => [name, createHash('sha256').update(data).digest('hex')]));
  entries['checksums.sha256'] = `${JSON.stringify(checksums, null, 2)}\n`;
  entryMap.set('checksums.sha256', Buffer.from(entries['checksums.sha256']));
  entries['digest.txt'] = `${digestEntries(entryMap)}\n`;
  assertNoSecrets(entries);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, createZip(entries));
  return { outputPath, manifest, log: entries['run.log'], patch: entries['changes.patch'] };
}
