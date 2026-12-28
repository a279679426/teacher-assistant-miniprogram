// 用手机体验版的平台标识，从小程序API入口真实请求Agnes；仅使用虚构资料。
const fs = require('node:fs');
if (!process.env.NODE_EXTRA_CA_CERTS && fs.existsSync('/etc/ssl/cert.pem')) {
  const child = require('node:child_process').spawnSync(process.execPath, [__filename], { stdio: 'inherit', env: { ...process.env, NODE_EXTRA_CA_CERTS: '/etc/ssl/cert.pem' } });
  process.exit(child.status === null ? 1 : child.status);
}
const https = require('node:https');
const assert = require('node:assert/strict');
global.wx = {
  getDeviceInfo: () => ({ platform: 'ios' }),
  getAccountInfoSync: () => ({ miniProgram: { envVersion: 'trial' } }),
  request(options) {
    let finished = false;
    const finish = fn => { if (!finished) { finished = true; fn(); } };
    const req = https.request(options.url, { method: options.method, headers: options.header }, response => {
      const chunks = []; let size = 0;
      response.on('data', chunk => { size += chunk.length; if (size > 2 * 1024 * 1024) { response.destroy(); finish(() => options.fail({})); } else chunks.push(chunk); });
      response.on('error', () => finish(() => options.fail({})));
      response.on('end', () => finish(() => options.success({ statusCode: response.statusCode, data: Buffer.concat(chunks).toString('utf8') })));
    });
    req.setTimeout(options.timeout, () => { finish(() => options.fail({ errMsg: 'timeout' })); req.destroy(); });
    req.on('error', () => finish(() => options.fail({})));
    req.end(JSON.stringify(options.data));
  }
};
const api = require('../miniprogram/lib/api');
async function main() {
  assert.ok(api.usesDirectAI(), '临时直连尚未启用'); assert.equal(api.usesLocalAI(), false);
  const report = { testedAt: new Date().toISOString(), platform: 'ios/trial adapter (not a real phone)', results: [] };
  const students = [{ id: 'fiction-1', name: '测试甲', number: 1 }, { id: 'fiction-2', name: '测试乙', number: 2 }];
  const started = Date.now();
  const draft = await api.analyze('测试甲今天上课非常积极提问，虽然有些问题没问到点子上，但也挺好的，测试乙今天在全市中小学生歌唱比赛荣获第二名，被第一名“我为祖国献石油”超越了', students, []);
  assert.equal(draft.engine, 'ai'); assert.equal(draft.tasks.length, 0); assert.equal(draft.records.length, 2);
  assert.ok(draft.records.some(r => r.studentIds.includes('fiction-1'))); assert.ok(draft.records.some(r => r.studentIds.includes('fiction-2')));
  report.results.push({ action: 'analyze', elapsedMs: Date.now() - started, result: draft });
  console.log(`文字整理直连通过：完整语义归并为2条观察（${Date.now() - started}ms）`);
  const summaryStart = Date.now();
  const summary = await api.call('summarize', { records: [{ id: 'fiction-r1', date: '2026-10-23', content: '在课堂上主动发言两次', category: '学习表现' }, { id: 'fiction-r2', date: '2026-10-24', content: '帮助同桌收拾学习用品', category: '同伴合作' }] });
  assert.ok(summary.text); assert.ok(summary.sourceIds.length);
  report.results.push({ action: 'summarize', elapsedMs: Date.now() - summaryStart, result: summary });
  fs.mkdirSync('artifacts/verification', { recursive: true });
  fs.writeFileSync('artifacts/verification/direct-ai-live-test.json', JSON.stringify(report, null, 2));
  console.log(`成长小结直连通过，来源引用合法（${Date.now() - summaryStart}ms）。未输出Key；真机合法域名仍需单独验收。`);
}
main().catch(error => { console.error(error.name === 'AssertionError' ? '直连测试校验未通过' : error.message); process.exitCode = 1; });
