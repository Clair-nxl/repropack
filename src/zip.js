import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';

export const ZIP_LIMITS = Object.freeze({
  archiveBytes: 64 * 1024 * 1024,
  entries: 1024,
  entryBytes: 16 * 1024 * 1024,
  totalBytes: 64 * 1024 * 1024,
});

function validateEntryName(name) {
  if (!name || name.includes('\\') || /[\0\r\n]/.test(name) || name.startsWith('/') || /^[A-Za-z]:/.test(name)) throw new Error(`Unsafe ZIP entry path: ${name}`);
  if (name.split('/').some((part) => !part || part === '.' || part === '..')) throw new Error(`Unsafe ZIP entry path: ${name}`);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosTime(date = new Date()) {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

export function createZip(entries, options = {}) {
  const limits = { ...ZIP_LIMITS, ...options };
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const { time, date } = dosTime();
  const normalized = Object.entries(entries).map(([name, value]) => [name, Buffer.isBuffer(value) ? value : Buffer.from(String(value), 'utf8')]);
  if (normalized.length > limits.entries) throw new Error('Too many ZIP entries');
  const declaredTotal = normalized.reduce((sum, [, data]) => sum + data.length, 0);
  if (normalized.some(([, data]) => data.length > limits.entryBytes)) throw new Error('ZIP entry exceeds size limit');
  if (declaredTotal > limits.totalBytes) throw new Error('ZIP total uncompressed size exceeds limit');
  for (const [name, data] of normalized) {
    validateEntryName(name);
    const nameBuffer = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    localParts.push(local, nameBuffer, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuffer);
    offset += local.length + nameBuffer.length + data.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(normalized.length, 8);
  end.writeUInt16LE(normalized.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  const archive = Buffer.concat([...localParts, ...centralParts, end]);
  if (archive.length > limits.archiveBytes) throw new Error('ZIP archive exceeds size limit');
  return archive;
}

export function readZip(buffer, options = {}) {
  const limits = { ...ZIP_LIMITS, ...options };
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) throw new Error('Invalid ReproPack archive');
  if (buffer.length > limits.archiveBytes) throw new Error('ZIP archive exceeds size limit');
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ZIP end record not found');
  const count = buffer.readUInt16LE(eocd + 10);
  if (count > limits.entries) throw new Error('Too many ZIP entries');
  let cursor = buffer.readUInt32LE(eocd + 16);
  const entries = new Map();
  let totalDeclared = 0;
  for (let index = 0; index < count; index++) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error('Invalid ZIP central directory');
    const method = buffer.readUInt16LE(cursor + 10);
    const expectedCrc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const size = buffer.readUInt32LE(cursor + 24);
    if (size > limits.entryBytes) throw new Error(`ZIP entry exceeds size limit: ${buffer.subarray(cursor + 46, cursor + 46 + buffer.readUInt16LE(cursor + 28)).toString('utf8')}`);
    totalDeclared += size;
    if (totalDeclared > limits.totalBytes) throw new Error('ZIP total uncompressed size exceeds limit');
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
    if (method !== 0 && method !== 8) throw new Error(`Unsupported ZIP compression method ${method}`);
    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('Invalid ZIP local header');
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const localName = buffer.subarray(localOffset + 30, localOffset + 30 + localNameLength).toString('utf8');
    if (localName !== name) throw new Error('ZIP local and central entry names differ');
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
    if (compressed.length !== compressedSize) throw new Error(`Truncated ZIP entry: ${name}`);
    const data = method === 8 ? inflateRawSync(compressed, { maxOutputLength: Math.max(1, Math.min(size, limits.entryBytes)) }) : compressed;
    if (data.length !== size || crc32(data) !== expectedCrc) throw new Error(`Corrupt ZIP entry: ${name}`);
    validateEntryName(name);
    if (entries.has(name)) throw new Error(`Duplicate ZIP entry: ${name}`);
    entries.set(name, data);
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

export function digestEntries(entries) {
  const hash = createHash('sha256');
  for (const [name, data] of [...entries.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    if (name === 'checksums.sha256' || name === 'digest.txt') continue;
    hash.update(name);
    hash.update('\0');
    hash.update(data);
    hash.update('\0');
  }
  return hash.digest('hex');
}
