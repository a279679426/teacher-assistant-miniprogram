const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildPdf } = require('../miniprogram/lib/pdf');
test('多页PDF的对象偏移、页面数量和JPEG字节正确', () => {
  const jpeg = Uint8Array.from([255, 216, 0, 1, 2, 255, 217]);
  const buffer = Buffer.from(buildPdf([{ bytes: jpeg.buffer, width: 1240, height: 1754 }, { bytes: jpeg.buffer, width: 1240, height: 1754 }])), text = buffer.toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4')); assert.match(text, /\/Count 2/); assert.ok(buffer.includes(Buffer.from(jpeg)));
  const offset = Number(text.match(/startxref\n(\d+)/)[1]); assert.equal(text.slice(offset, offset + 4), 'xref');
  const entries = text.slice(offset).split('\n').slice(3, 11);
  entries.forEach((entry, i) => { const n = Number(entry.slice(0, 10)); assert.equal(text.slice(n, n + `${i + 1} 0 obj`.length), `${i + 1} 0 obj`); });
});
