import readline from 'node:readline';
import { recordPack } from './record.js';
import { verifyPack } from './verify.js';
import { inspectPack } from './inspect.js';

const TOOLS = [
  {
    name: 'repropack_record',
    description: 'Run a command in a Git repository and create a portable .repropack receipt.',
    inputSchema: {
      type: 'object', required: ['command'],
      properties: {
        command: { type: 'array', items: { type: 'string' }, description: 'Executable and arguments, without a shell prefix' },
        cwd: { type: 'string' }, output: { type: 'string' }, timeoutMs: { type: 'number', default: 120000 },
      },
    },
  },
  {
    name: 'repropack_verify',
    description: 'Replay a .repropack in a clean checkout and compare actual exit codes.',
    inputSchema: { type: 'object', required: ['file'], properties: { file: { type: 'string' }, requireSuccess: { type: 'boolean', default: false } } },
  },
  {
    name: 'repropack_inspect',
    description: 'Validate and read a ReproPack manifest without executing its command.',
    inputSchema: { type: 'object', required: ['file'], properties: { file: { type: 'string' } } },
  },
];

function text(value, isError = false) {
  return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }], isError };
}

export async function startMcpServer() {
  const reader = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of reader) {
    if (!line.trim()) continue;
    let message;
    try { message = JSON.parse(line); } catch {
      process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
      continue;
    }
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } })}\n`);
      continue;
    }
    if (!Object.hasOwn(message, 'id')) continue;
    let response;
    try {
      if (message.method === 'initialize') {
        response = { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'repropack', version: '0.1.0' } };
      } else if (message.method === 'tools/list') {
        response = { tools: TOOLS };
      } else if (message.method === 'tools/call') {
        if (!message.params || typeof message.params.name !== 'string' || (message.params.arguments !== undefined && (typeof message.params.arguments !== 'object' || message.params.arguments === null || Array.isArray(message.params.arguments)))) {
          process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32602, message: 'Invalid params' } })}\n`);
          continue;
        }
        const { name, arguments: args = {} } = message.params;
        if (name === 'repropack_record') {
          const result = await recordPack(args);
          response = text({ outputPath: result.outputPath, result: result.manifest.result, warnings: result.manifest.warnings });
        } else if (name === 'repropack_verify') {
          response = text(await verifyPack(args.file, { requireSuccess: args.requireSuccess }));
        } else if (name === 'repropack_inspect') {
          response = text((await inspectPack(args.file)).manifest);
        } else {
          response = text(`Unknown tool: ${name}`, true);
        }
      } else if (message.method === 'ping') {
        response = {};
      } else {
        process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `Method not found: ${message.method}` } })}\n`);
        continue;
      }
      process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, result: response })}\n`);
    } catch (error) {
      process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32000, message: error.message } })}\n`);
    }
  }
}
