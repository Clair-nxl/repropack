import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

const binary = path.resolve('bin/repropack.js');
const receipt = path.resolve('examples/output/broken-build.repropack');

before(async () => {
  await promisify(execFile)(process.execPath, [path.resolve('examples/demo.js')]);
});

function collect(child, input) {
  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (exitCode) => resolve({ exitCode, stdout, stderr }));
    if (input) child.stdin.end(input); else child.stdin.end();
  });
}

test('CLI inspects and enforces require-success', async () => {
  const inspected = await collect(spawn(process.execPath, [binary, 'inspect', receipt, '--json']));
  assert.equal(inspected.exitCode, 0, inspected.stderr);
  assert.equal(JSON.parse(inspected.stdout).format, 'repropack/v1');
  const verified = await collect(spawn(process.execPath, [binary, 'verify', receipt, '--require-success']));
  assert.equal(verified.exitCode, 1, verified.stderr);
  assert.match(verified.stdout, /FAILED_EXPECTATION/);
});

test('MCP initialize, tools/list and ping use JSON-RPC over stdio', async () => {
  const messages = [
    { jsonrpc: '2.0', id: 0, method: 'initialize', params: {} },
    { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    { jsonrpc: '2.0', id: 3, method: 'ping', params: {} },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'repropack_inspect', arguments: { file: receipt } } },
  ];
  const result = await collect(spawn(process.execPath, [binary, 'mcp'], { stdio: ['pipe', 'pipe', 'pipe'] }), `${messages.map((item) => JSON.stringify(item)).join('\n')}\n`);
  assert.equal(result.exitCode, 0, result.stderr);
  const responses = result.stdout.trim().split('\n').map((line) => JSON.parse(line));
  assert.equal(responses.length, 4);
  assert.equal(responses[0].id, 0);
  assert.equal(responses[0].result.serverInfo.name, 'repropack');
  assert.deepEqual(responses[1].result.tools.map((tool) => tool.name), ['repropack_record', 'repropack_verify', 'repropack_inspect']);
  assert.deepEqual(responses[2].result, {});
  const inspection = JSON.parse(responses[3].result.content[0].text);
  assert.equal(inspection.format, 'repropack/v1');
});

test('MCP reports parse, method and parameter errors with JSON-RPC codes', async () => {
  const lines = [
    '{not-json',
    JSON.stringify({ jsonrpc: '2.0', id: 'unknown', method: 'missing/method' }),
    JSON.stringify({ jsonrpc: '2.0', id: 'params', method: 'tools/call', params: { name: 42 } }),
  ];
  const result = await collect(spawn(process.execPath, [binary, 'mcp'], { stdio: ['pipe', 'pipe', 'pipe'] }), `${lines.join('\n')}\n`);
  assert.equal(result.exitCode, 0, result.stderr);
  const responses = result.stdout.trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(responses.map((item) => item.error.code), [-32700, -32601, -32602]);
  assert.equal(responses[1].id, 'unknown');
  assert.equal(responses[2].id, 'params');
});
