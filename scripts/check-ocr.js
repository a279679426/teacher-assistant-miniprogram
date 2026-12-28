// 真实调用自建OCR；--with-model才进一步将虚构识别文字送至模型。
const fs = require('node:fs');
if (!process.env.NODE_EXTRA_CA_CERTS && fs.existsSync('/etc/ssl/cert.pem')) {
  const child = require('node:child_process').spawnSync(process.execPath, [__filename, ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, NODE_EXTRA_CA_CERTS: '/etc/ssl/cert.pem' } });
  process.exit(child.status === null ? 1 : child.status);
}
const path = require('node:path');
const assert = require('node:assert/strict');
const config = require('../cloudfunctions/teacherAssistant/runtime-config').readConfig();
const ocr = require('../cloudfunctions/teacherAssistant/ocr');
const model = require('../cloudfunctions/teacherAssistant/model');
const domain = require('../cloudfunctions/teacherAssistant/domain');
const root = path.resolve(__dirname, '..');
async function main() {
  const start = Date.now();
  const recognized = await ocr.recognize(fs.readFileSync(path.join(root, 'artifacts/verification/ocr-notice-fixture.png')), config);
  assert.match(recognized.text, /2026/); assert.match(recognized.text, /班主任/);
  assert.match(recognized.text, /5号/); assert.match(recognized.text, /10号/); assert.match(recognized.text, /11号/);
  const report = { testedAt: new Date().toISOString(), fixture: '虚构学校通知与学生观察', ocrMs: Date.now() - start, text: recognized.text, ocrPassed: true };
  console.log('PaddleOCR真实截图识别通过，用时' + (report.ocrMs / 1000).toFixed(1) + '秒。');
  console.log(recognized.text);
  // 先保存OCR结果，模型超时或网络失败也不会丢失识别证据。
  const output = path.join(root, 'artifacts/verification/paddleocr-live-test.json');
  fs.writeFileSync(output, JSON.stringify(report, null, 2));
  if (process.argv.includes('--with-model')) {
    const students = [5, 10, 11].map(number => ({ id: `synthetic-${number}`, number }));
    const draft = domain.validateDraft(domain.parseJson(await model.complete([{ role: 'system', content: model.ANALYZE_SYSTEM }, { role: 'user', content: JSON.stringify({ today: '2026-10-21', students, source: recognized.text }) }], config)), students);
    assert.ok(draft.tasks.some(task => task.date === '2026-10-22' && task.time === '15:00'));
    assert.ok(students.every(student => draft.records.some(record => record.studentIds.includes(student.id))));
    assert.ok(draft.records.some(record => record.studentIds.length === 1 && record.studentIds[0] === 'synthetic-11' && /发言/.test(record.content)));
    report.model = config.AI_MODEL; report.draft = draft; report.modelPassed = true; report.totalMs = Date.now() - start;
    fs.writeFileSync(output, JSON.stringify(report, null, 2));
    console.log('截图→PaddleOCR→Agnes AI通过：会议日期时间正确，5号/10号归档，11号发言记录独立。');
  }
}
main().catch(error => { console.error(error.name === 'AssertionError' ? '识别或整理结果未通过语义核对，请查看虚构样例测试报告' : /[\u4e00-\u9fff]/.test(error.message) ? error.message : 'OCR测试失败，请检查服务状态和测试图片'); process.exitCode = 1; });
