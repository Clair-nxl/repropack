import { mkdtemp, mkdir, writeFile, cp } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { recordPack, inspectPack, verifyPack } from '../src/index.js';
import { git } from '../src/git.js';

const temporary = await mkdtemp(path.join(os.tmpdir(), 'repropack-demo-'));
await git(['init'], temporary);
await git(['config', 'user.email', 'demo@example.com'], temporary);
await git(['config', 'user.name', 'ReproPack Demo'], temporary);
await writeFile(path.join(temporary, 'answer.txt'), 'working\n');
await git(['add', '.'], temporary);
await git(['commit', '-m', 'working fixture'], temporary);
await writeFile(path.join(temporary, 'answer.txt'), 'broken\n');

const output = path.join(temporary, 'broken-build.repropack');
const command = [process.execPath, '-e', 'const fs=require("fs");if(fs.readFileSync("answer.txt","utf8").trim()!=="working"){console.error("regression: answer.txt changed");process.exit(9)}'];
const recorded = await recordPack({ cwd: temporary, command, output });
await inspectPack(output);
const replay = await verifyPack(output, { requireSuccess: true });

const destination = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'output');
await mkdir(destination, { recursive: true });
await cp(output, path.join(destination, 'broken-build.repropack'));
const { entries } = await inspectPack(output);
await writeFile(path.join(destination, 'broken-build.html'), entries.get('report.html'));
await writeFile(path.join(destination, 'verification.json'), `${JSON.stringify(replay, null, 2)}\n`);

console.log(JSON.stringify({ recordedExit: recorded.manifest.result.exitCode, replayStatus: replay.status, actualExit: replay.actual.exitCode, output: destination }, null, 2));
