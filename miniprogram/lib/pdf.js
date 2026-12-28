// 将已在本机 canvas 渲染的 JPEG 页面封装为 PDF；无需上传学生资料。
function ascii(text) { const bytes = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i); return bytes; }
function concat(chunks) { const size = chunks.reduce((n, b) => n + b.length, 0), output = new Uint8Array(size); let at = 0; chunks.forEach(b => { output.set(b, at); at += b.length; }); return output; }
function buildPdf(pages) {
  if (!pages.length) throw new Error('没有可导出的页面');
  const chunks = [ascii('%PDF-1.4\n')], offsets = [0]; let length = chunks[0].length;
  function object(number, content) { offsets[number] = length; const parts = [ascii(`${number} 0 obj\n`)].concat(content, ascii('\nendobj\n')); parts.forEach(b => { chunks.push(b); length += b.length; }); }
  object(1, [ascii('<< /Type /Catalog /Pages 2 0 R >>')]);
  object(2, [ascii(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`)]);
  pages.forEach((page, i) => {
    const n = 3 + i * 3, jpeg = new Uint8Array(page.bytes);
    object(n, [ascii(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`)]);
    object(n + 1, [ascii(`<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`), jpeg, ascii('\nendstream')]);
    const content = 'q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ';
    object(n + 2, [ascii(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)]);
  });
  const xref = length, count = 3 + pages.length * 3;
  let tail = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let i = 1; i < count; i++) tail += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  tail += `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  chunks.push(ascii(tail)); return concat(chunks).buffer;
}
module.exports = { buildPdf };
