import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import path from 'node:path';

export function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env || process.env,
      shell: options.shell,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timeout = options.timeoutMs ? setTimeout(() => {
      if (settled) return;
      child.kill('SIGTERM');
      setTimeout(() => { if (!settled) child.kill('SIGKILL'); }, 2000).unref();
    }, options.timeoutMs) : null;
    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', (error) => {
      settled = true;
      if (timeout) clearTimeout(timeout);
      reject(error);
    });
    child.on('close', (exitCode, signal) => {
      settled = true;
      if (timeout) clearTimeout(timeout);
      resolve({ exitCode, signal, stdout, stderr });
    });
  });
}

export function commandText(command, args = []) {
  return [command, ...args].map((part) => /\s/.test(part) ? JSON.stringify(part) : part).join(' ');
}

export function formatCommand(parts) {
  return parts.map((part) => /^[A-Za-z0-9_./:@%+=,-]+$/.test(part) ? part : JSON.stringify(part)).join(' ');
}

function windowsBatchText(command, args) {
  return [command, ...args].map((part) => {
    if (/[&|<>^%!"\r\n]/.test(part)) throw new Error('Windows batch arguments contain shell metacharacters; use a direct executable instead');
    return /\s/.test(part) ? `"${part}"` : part;
  }).join(' ');
}

async function resolveWindowsExecutable(command, options) {
  if (/\.[a-z0-9]+$/i.test(command)) return command;
  const env = options.env || process.env;
  const variable = (name) => {
    const key = Object.keys(env).find((item) => item.toLowerCase() === name.toLowerCase());
    return key ? env[key] : undefined;
  };
  const extensions = (variable('PATHEXT') || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean);
  const hasDirectory = command.includes('/') || command.includes('\\');
  const directories = hasDirectory ? [''] : (variable('PATH') || '').split(path.delimiter);
  for (const directory of directories) {
    for (const extension of extensions) {
      const candidate = path.resolve(options.cwd || process.cwd(), directory || '.', `${command}${extension.toLowerCase()}`);
      try {
        if ((await stat(candidate)).isFile()) return candidate;
      } catch { /* Try the next PATHEXT candidate. */ }
    }
  }
  return command;
}

export async function executeCaptured(command, args, options = {}) {
  const resolved = process.platform === 'win32' ? await resolveWindowsExecutable(command, options) : command;
  const isWindowsBatch = process.platform === 'win32' && /\.(?:cmd|bat)$/i.test(resolved);
  return isWindowsBatch
    ? run(windowsBatchText(resolved, args), [], { ...options, shell: true })
    : run(resolved, args, options);
}

export function shellForCurrentPlatform() {
  return process.platform === 'win32'
    ? { command: process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c'], kind: 'cmd' }
    : { command: '/bin/sh', args: ['-c'], kind: 'sh' };
}
