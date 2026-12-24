import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { digestEntries, readZip, ZIP_LIMITS } from './zip.js';
import { formatCommand } from './process.js';

function validateManifest(manifest) {
  if (!manifest || manifest.format !== 'repropack/v1') throw new Error(`Unsupported format: ${manifest?.format}`);
  if (typeof manifest.source?.url !== 'string' || !manifest.source.url || typeof manifest.source.commit !== 'string' || !manifest.source.commit) throw new Error('Invalid source manifest');
  if (!Array.isArray(manifest.run?.argv) || !manifest.run.argv.length || manifest.run.argv.some((part) => typeof part !== 'string')) throw new Error('Invalid command argv');
  if (manifest.run.command !== formatCommand(manifest.run.argv)) throw new Error('Display command and argv disagree');
  if (typeof manifest.run.cwd !== 'string' || pathIsUnsafe(manifest.run.cwd)) throw new Error('Invalid working directory');
  if (!(typeof manifest.result?.exitCode === 'number' || manifest.result?.exitCode === null)) throw new Error('Invalid recorded exit code');
  if (!Array.isArray(manifest.files?.untracked)) throw new Error('Invalid untracked file manifest');
}

function pathIsUnsafe(value) {
  return pathIsAbsolute(value) || value.includes('\\') || value.split('/').some((part) => part === '..' || part === '.' && value !== '.');
}

function pathIsAbsolute(value) {
  return value.startsWith('/') || /^[A-Za-z]:/.test(value);
}

export async function inspectPack(file) {
  const info = await stat(file);
  if (info.size > ZIP_LIMITS.archiveBytes) throw new Error('ReproPack archive exceeds size limit');
  const entries = readZip(await readFile(file));
  const manifestData = entries.get('manifest.json');
  if (!manifestData) throw new Error('manifest.json is missing');
  const manifest = JSON.parse(manifestData.toString('utf8'));
  validateManifest(manifest);
  for (const required of ['changes.patch', 'run.log', 'report.html', 'checksums.sha256', 'digest.txt']) {
    if (!entries.has(required)) throw new Error(`Required entry is missing: ${required}`);
  }
  const expectedDigest = entries.get('digest.txt')?.toString('utf8').trim();
  const actualDigest = digestEntries(entries);
  if (!expectedDigest || expectedDigest !== actualDigest) throw new Error('Archive digest mismatch');
  const checksums = JSON.parse(entries.get('checksums.sha256').toString('utf8'));
  const expectedNames = [...entries.keys()].filter((name) => name !== 'checksums.sha256' && name !== 'digest.txt').sort();
  if (JSON.stringify(Object.keys(checksums).sort()) !== JSON.stringify(expectedNames)) throw new Error('Checksum manifest does not cover exactly the content entries');
  for (const [name, expected] of Object.entries(checksums)) {
    const data = entries.get(name);
    if (!data || typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected) || createHash('sha256').update(data).digest('hex') !== expected) throw new Error(`Checksum mismatch: ${name}`);
  }
  return { manifest, entries };
}
