import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { createZip, readZip } from '../src/zip.js';

function deflatedEntry(name, data, declaredSize) {
  const filename = Buffer.from(name);
  const compressed = deflateRawSync(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x800, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(declaredSize, 22);
  local.writeUInt16LE(filename.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x800, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(declaredSize, 24);
  central.writeUInt16LE(filename.length, 28);
  const centralStart = local.length + filename.length + compressed.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + filename.length, 12);
  end.writeUInt32LE(centralStart, 16);
  return Buffer.concat([local, filename, compressed, central, filename, end]);
}

test('ZIP round-trip preserves UTF-8, binary data and checksums', () => {
  const archive = createZip({ 'manifest.json': '{"ok":true}', 'nested/说明.txt': '可复现', 'raw.bin': Buffer.from([0, 1, 2, 255]) });
  const entries = readZip(archive);
  assert.equal(entries.get('nested/说明.txt').toString(), '可复现');
  assert.deepEqual([...entries.get('raw.bin')], [0, 1, 2, 255]);
  const dataOffset = archive.indexOf(Buffer.from('raw.bin')) + Buffer.byteLength('raw.bin');
  archive[dataOffset] ^= 1;
  assert.throws(() => readZip(archive));
});

test('ZIP reader rejects traversal paths', () => {
  assert.throws(() => createZip({ '../escape.txt': 'no' }), /Unsafe ZIP entry path/);
  const archive = createZip({ 'valid..name.txt': 'yes' });
  assert.equal(readZip(archive).get('valid..name.txt').toString(), 'yes');
});

test('ZIP reader enforces archive, count, entry and total limits', () => {
  const one = createZip({ 'a.txt': 'a' });
  assert.throws(() => readZip(one, { archiveBytes: 10 }), /archive exceeds/);
  assert.throws(() => readZip(createZip({ 'a.txt': 'a', 'b.txt': 'b' }), { entries: 1 }), /Too many/);
  assert.throws(() => readZip(createZip({ 'a.txt': 'a'.repeat(60), 'b.txt': 'b'.repeat(60) }), { entryBytes: 100, totalBytes: 100 }), /total uncompressed/);
  assert.throws(() => createZip({ 'a.txt': 'a'.repeat(101) }, { entryBytes: 100 }), /entry exceeds/);
});

test('Deflate entries are rejected by declared and actual output limits', () => {
  const data = Buffer.alloc(1024 * 1024, 65);
  const declaredTooLarge = deflatedEntry('bomb.txt', data, data.length);
  assert.throws(() => readZip(declaredTooLarge, { entryBytes: 1024 }), /entry exceeds size limit: bomb.txt/);
  const liesAboutOutput = deflatedEntry('bomb.txt', data, 1024);
  assert.throws(() => readZip(liesAboutOutput, { entryBytes: 2048, totalBytes: 4096 }));
});
