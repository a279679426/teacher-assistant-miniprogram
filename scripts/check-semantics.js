// 从小程序API入口发起真实请求，验证实际连接和事件归并，仅用虚构样例。
const fs = require('node:fs');
const assert = require('node:assert/strict');
global.wx = {
  getDeviceInfo: () => ({ platform: 'devtools' }),
  request(options) {
    fetch(options.url, { method: options.method, headers: options.header, body: options.method === 'POST' ? JSON.stringify(options.data) : undefined, signal: AbortSignal.timeout(options.timeout) })
      .then(async response => options.success({ statusCode: response.status, data: await response.json() })).catch(() => options.fail());
  }
};
const api = require('../miniprogram/lib/api');
const students = [{ id: 'fiction-1', number: 1, name: '周杰伦' }, { id: 'fiction-2', number: 2, name: '林俊杰' }];
const cases = [
  { text: '周杰伦今天上课非常积极提问，虽然有些问题没问到点子上，但也挺好的，林俊杰在全市中小学生歌唱比赛荣获第二名，被第一名“我为祖国献石油”超越了', count: 2, label: '不同学生两件事；转折和名次比较不拆分' },
  { text: '林俊杰今天参加班级演讲活动。上台时有些紧张，但还是把准备的内容讲完了，结束后向同学致谢。', count: 1, label: '同一事件跨句号、逗号仍合并' },
  { text: '周杰伦今天上午在课堂上主动提问，课间又帮同学找回了丢失的水杯。', count: 2, label: '同一学生不同场景的独立事情拆开' }
];
async function main() {
  const report = { testedAt: new Date().toISOString(), results: [] };
  fs.mkdirSync('artifacts/verification', { recursive: true });
  for (const sample of cases) {
    const start = Date.now(), result = await api.analyze(sample.text, students, []);
    const passed = result.records.length === sample.count && result.tasks.length === 0 && result.engine === 'ai';
    report.results.push({ ...sample, elapsedMs: Date.now() - start, passed, result });
    fs.writeFileSync('artifacts/verification/semantic-regression.json', JSON.stringify(report, null, 2));
    assert.ok(passed, sample.label);
    console.log(`通过：${sample.label} → ${result.records.length}条观察（${result.engineLabel}）`);
  }
}
main().catch(error => { console.error(error.name === 'AssertionError' ? '事件归并未通过，请查看回归报告' : error.message); process.exitCode = 1; });
