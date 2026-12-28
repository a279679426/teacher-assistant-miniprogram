const { buildPdf } = require('./pdf');
const dt = require('./date');
function wrap(ctx, text, width) {
  const lines = [];
  String(text).split('\n').forEach(paragraph => {
    let line = '';
    for (const char of paragraph) { if (line && ctx.measureText(line + char).width > width) { lines.push(line); line = ''; } line += char; }
    lines.push(line);
  });
  return lines;
}
async function exportGrowth(page, student, summary, records) {
  const canvas = await new Promise((resolve, reject) => wx.createSelectorQuery().in(page).select('#export-canvas').fields({ node: true, size: true }).exec(res => res[0] && res[0].node ? resolve(res[0].node) : reject(new Error('导出画布尚未准备好，请重试'))));
  const width = 1240, height = 1754, margin = 100, bottom = 1630, ctx = canvas.getContext('2d'), pages = [];
  canvas.width = width; canvas.height = height; let y = 0;
  const fs = wx.getFileSystemManager();
  function start() { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height); ctx.fillStyle = '#285b45'; ctx.font = '28px sans-serif'; ctx.fillText('拾光 · 学生成长录', margin, 66); ctx.fillStyle = '#26382e'; y = 130; }
  async function finish() {
    ctx.fillStyle = '#8a9381'; ctx.font = '20px sans-serif'; ctx.fillText(`教师核对稿 · ${dt.dateKey()} · ${pages.length + 1}`, margin, height - 55);
    const image = await new Promise((resolve, reject) => wx.canvasToTempFilePath({ canvas, fileType: 'jpg', quality: .9, success: resolve, fail: reject }, page));
    pages.push({ bytes: fs.readFileSync(image.tempFilePath), width, height });
    if (pages.length > 35) throw new Error('本次内容过多，请缩短导出日期范围后重试');
  }
  async function line(text, size, color) {
    ctx.font = `${size}px sans-serif`;
    for (const row of wrap(ctx, text, width - margin * 2)) {
      if (y + size * 1.65 > bottom) { await finish(); start(); ctx.font = `${size}px sans-serif`; }
      ctx.fillStyle = color || '#334433'; ctx.fillText(row, margin, y); y += size * 1.65;
    }
  }
  start(); await line(`${student.name}的成长故事`, 48, '#285b45'); y += 15;
  await line(`学号 ${student.number} · ${records.length}条观察记录`, 26, '#849077'); y += 35;
  await line(summary, 30); y += 35;
  const mediaRecords = records.filter(r => (r.attachments || []).length);
  if (mediaRecords.length) { await finish(); start(); await line('照片里的成长瞬间', 36, '#285b45'); y += 15; }
  for (const record of mediaRecords) {
    await line(`${record.date} · ${record.content}`, 27);
    for (const file of record.attachments.filter(a => a.type === 'image')) {
      try {
        const image = await new Promise((resolve, reject) => { const img = canvas.createImage(); img.onload = () => resolve(img); img.onerror = reject; img.src = file.path; });
        const ratio = Math.min((width - 2 * margin) / image.width, 500 / image.height), w = image.width * ratio, h = image.height * ratio;
        if (y + h > bottom) { await finish(); start(); }
        ctx.drawImage(image, margin, y, w, h); y += h + 32;
      } catch (_) { await line('（本机照片已不可用，请回到记录中检查附件）', 24, '#9a7855'); }
    }
  }
  await finish();
  const path = `${wx.env.USER_DATA_PATH}/成长录-${student.number}-${Date.now()}.pdf`;
  fs.writeFileSync(path, buildPdf(pages)); return path;
}
module.exports = { exportGrowth, wrap };
