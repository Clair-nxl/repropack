import path from 'node:path';
import { recordPack } from './record.js';
import { verifyPack } from './verify.js';
import { inspectPack } from './inspect.js';
import { startMcpServer } from './mcp.js';

const HELP = `ReproPack — portable, runnable receipts

Usage:
  repropack record [--output FILE] [--timeout MS] -- COMMAND [ARGS...]
  repropack verify FILE [--require-success] [--keep] [--json]
  repropack inspect FILE [--json]
  repropack mcp

Examples:
  repropack record -- npm test
  repropack verify ./my-app-2026-01-01.repropack
  repropack verify ./fix.repropack --require-success

The verify exit code is 0 only when the recorded outcome is reproduced
(and, with --require-success, the replayed command exits 0).
`;

function option(args, name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : fallback;
}

export async function main(args) {
  const [command, ...rest] = args;
  if (!command || command === '--help' || command === '-h' || command === 'help') { console.log(HELP); return; }
  if (command === '--version' || command === '-v') {
    const { readFile } = await import('node:fs/promises');
    console.log(JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version);
    return;
  }
  if (command === 'record') {
    const separator = rest.indexOf('--');
    if (separator < 0 || separator === rest.length - 1) throw new Error('Usage: repropack record [--output FILE] [--timeout MS] -- COMMAND [ARGS...]');
    const ownArgs = rest.slice(0, separator);
    const commandArgs = rest.slice(separator + 1);
    const output = option(ownArgs, '--output');
    const timeoutMs = Number(option(ownArgs, '--timeout', 120000));
    if (output && !output.endsWith('.repropack')) throw new Error('Output must end with .repropack');
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new Error('--timeout must be a positive integer in milliseconds');
    if (ownArgs.some((item, index) => ['--output', '--timeout'].includes(item) && (index + 1 >= ownArgs.length || ownArgs[index + 1].startsWith('--')))) throw new Error('Missing value for a ReproPack option');
    const recorded = await recordPack({
      command: commandArgs,
      output,
      timeoutMs,
    });
    console.log(`\n  ${recorded.manifest.result.exitCode === 0 ? '✓' : '●'} ReproPack created: ${recorded.outputPath}`);
    console.log(`  Recorded exit code: ${recorded.manifest.result.exitCode}`);
    console.log(`  Preview: ${recorded.outputPath.replace(/\.repropack$/, '.html')}`);
    const { writeFile } = await import('node:fs/promises');
    await writeFile(recorded.outputPath.replace(/\.repropack$/, '.html'), recorded.log ? (await inspectPack(recorded.outputPath)).entries.get('report.html') : '');
    return;
  }
  if (command === 'inspect') {
    const file = rest.find((item) => !item.startsWith('--'));
    if (!file) throw new Error('Usage: repropack inspect FILE [--json]');
    const { manifest } = await inspectPack(path.resolve(file));
    console.log(rest.includes('--json') ? JSON.stringify(manifest, null, 2) : [
      `Format:  ${manifest.format}`,
      `Project: ${manifest.project.name}`,
      `Command: ${manifest.run.command}`,
      `Commit:  ${manifest.source.commit}`,
      `Result:  exit ${manifest.result.exitCode} in ${manifest.result.durationMs} ms`,
      'Integrity: OK',
    ].join('\n'));
    return;
  }
  if (command === 'verify') {
    const file = rest.find((item) => !item.startsWith('--'));
    if (!file) throw new Error('Usage: repropack verify FILE [--require-success] [--keep] [--json]');
    const report = await verifyPack(path.resolve(file), { requireSuccess: rest.includes('--require-success'), keep: rest.includes('--keep') });
    if (rest.includes('--json')) console.log(JSON.stringify(report, null, 2));
    else {
      console.log(`\n${report.status === 'REPRODUCED' ? '✓' : '✗'} ${report.status}`);
      console.log(`  Expected exit: ${report.expected.exitCode}; actual exit: ${report.actual.exitCode}`);
      console.log(`  Command: ${report.command}`);
      if (report.environment?.drift.length) console.log(`  Environment drift: ${report.environment.drift.join(', ')}`);
      if (report.workspace) console.log(`  Workspace: ${report.workspace}`);
      if (report.status !== 'REPRODUCED') console.log(`\n${report.stdout}${report.stderr}`);
    }
    if (report.status !== 'REPRODUCED') process.exitCode = 1;
    return;
  }
  if (command === 'mcp') { await startMcpServer(); return; }
  throw new Error(`Unknown command: ${command}\n\n${HELP}`);
}
