const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const domain = require('../cloudfunctions/teacherAssistant/domain');
const dt = require('../miniprogram/lib/date');
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
function runtime(overrides = {}) {
  const tables = new Map(); let openid = 'teacher-a', now = dt.timestamp('2026-10-21', '10:00'), count = 0, sendError = null;
  const env = { SUBSCRIBE_TEMPLATE_ID: 'template', MINIPROGRAM_STATE: 'developer', OCR_API_URL: 'https://ocr.example/ocr', OCR_API_TOKEN: 'test-only-token' };
  const deleted = [], downloaded = [], modelInputs = [];
  const table = name => { if (!tables.has(name)) tables.set(name, new Map()); return tables.get(name); };
  const doc = (name, id) => ({
    async get() { return { data: clone(table(name).get(id) || null) }; },
    async set({ data }) { table(name).set(id, Object.assign({}, clone(data), { _id: id })); },
    async update({ data }) { if (!table(name).has(id)) throw new Error('not exist'); table(name).set(id, Object.assign({}, table(name).get(id), clone(data))); }
  });
  const matches = (entry, query) => Object.entries(query).every(([key, value]) => value && value.op ? value.op === 'lte' ? entry[key] <= value.n : entry[key] < value.n : entry[key] === value);
  const collection = name => ({
    doc: id => doc(name, id),
    where: query => ({
      async update({ data }) { for (const [id, entry] of table(name)) if (matches(entry, query)) await doc(name, id).update({ data }); },
      limit: limit => ({ async get() { return { data: clone([...table(name).values()].filter(entry => matches(entry, query)).slice(0, limit)) }; } })
    })
  });
  let transactionQueue = Promise.resolve();
  const db = { collection, command: { lte: n => ({ op: 'lte', n }), lt: n => ({ op: 'lt', n }) }, runTransaction(fn) { const p = transactionQueue.then(() => fn({ collection })); transactionQueue = p.catch(() => {}); return p; } };
  const cloud = { init() {}, database: () => db, getWXContext: () => ({ OPENID: openid }), async downloadFile({ fileID }) { downloaded.push(fileID); return { fileContent: overrides.buffer || Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) }; }, async deleteFile({ fileList }) { deleted.push(...fileList); }, openapi: { subscribeMessage: { async send() { count++; if (sendError) throw sendError; return { errCode: 0 }; } } } };
  const filename = path.resolve(__dirname, '../cloudfunctions/teacherAssistant/index.js'), exports = {};
  class Clock extends Date { static now() { return now; } }
  const context = { exports, Date: Clock, Buffer, process: { env }, console, require: name => name === 'wx-server-sdk' ? cloud : name === './runtime-config' ? { readConfig: value => value } : name === './ocr' ? { recognize: overrides.recognize || (async () => ({ text: '明天下午三点开会' })) } : name === './model' ? { ANALYZE_SYSTEM: 'system', complete: async messages => { modelInputs.push(messages); return JSON.stringify({ tasks: [], records: [] }); } } : require(name.startsWith('.') ? path.resolve(path.dirname(filename), name) : name) };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  return { call: (action, payload) => exports.main({ action, payload }), timer: () => exports.main({ Type: 'Timer', TriggerName: 'teacher-reminder-minute' }), tables, setUser: value => { openid = value; }, advance: minutes => { now += minutes * 60000; }, count: () => count, failSend: error => { sendError = error; }, env, deleted, downloaded, modelInputs };
}
function task(id) { return { templateId: 'template', taskId: id || 'task-1', title: '班主任会', date: '2026-10-21', time: '11:00', remindMinutes: 30, location: '会议室' }; }
test('模型结果拒绝越权学生、非法日期；无对象记录保留确认提示', () => {
  const students = [{ id: 's1', number: 1 }];
  assert.throws(() => domain.validateDraft({ tasks: [], records: [{ date: '2026-10-21', content: '发言两次', studentIds: ['foreign'] }] }, students), /名单以外/);
  assert.throws(() => domain.validateDraft({ tasks: [{ title: '会议', date: '2026-02-29', time: '15:00' }], records: [] }, students), /日期/);
  const result = domain.validateDraft({ tasks: [], records: [{ date: '2026-10-21', content: '发言两次', studentIds: [] }] }, students);
  assert.match(result.records[0].warning, /确认/);
});
test('订阅字段映射、中文长度限制和发布环境可配置', () => {
  const msg = domain.buildMessage(Object.assign(task(), { _openid: 'a', title: '很长的会议标题'.repeat(10) }), { SUBSCRIBE_TEMPLATE_ID: 'x' });
  assert.equal(Array.from(msg.data.thing1.value).length, 20); assert.equal(msg.miniprogramState, 'developer');
  assert.throws(() => domain.buildMessage(task(), { SUBSCRIBE_TITLE_FIELD: 'amount1' }), /字段/);
});
test('云端按微信身份隔离，不能取消其他老师的任务', async () => {
  const r = runtime(); assert.equal((await r.call('scheduleReminder', task())).ok, true);
  r.setUser('teacher-b'); const status = await r.call('reminderStatus', { taskIds: ['task-1'] }); assert.equal(status.data[0].status, 'missing');
  await r.call('cancelReminder', { taskId: 'task-1' });
  r.setUser(null); r.advance(31); await r.timer(); assert.equal(r.count(), 1);
});
test('前端伪造Timer事件不能触发全量消息发送', async () => {
  const r = runtime(); await r.call('scheduleReminder', task()); r.advance(31);
  assert.equal((await r.timer()).ok, false); assert.equal(r.count(), 0);
});
test('取消后不发送，重复或并发定时触发只发送一次', async () => {
  const r = runtime(); await r.call('scheduleReminder', task('cancel')); await r.call('cancelReminder', { taskId: 'cancel' });
  await r.call('scheduleReminder', task('send')); r.setUser(null); r.advance(31);
  await Promise.all([r.timer(), r.timer()]); await r.timer(); assert.equal(r.count(), 1);
});
test('过期提醒跳过；平台明确拒绝和网络未知结果都不盲目重发', async () => {
  const expired = runtime(); await expired.call('scheduleReminder', task()); expired.advance(70); expired.setUser(null); await expired.timer(); assert.equal(expired.count(), 0);
  for (const error of [{ errCode: 43101 }, new Error('timeout')]) {
    const r = runtime(); await r.call('scheduleReminder', task()); r.failSend(error); r.setUser(null); r.advance(31); await r.timer(); await r.timer(); assert.equal(r.count(), 1);
    const job = [...r.tables.get('teacher_reminders').values()][0]; assert.equal(job.status, error.errCode ? 'failed' : 'unknown');
  }
});
test('后端密钥不自动注入常规配置；模板不一致拒绝排期', async () => {
  const config = require('../miniprogram/config'); assert.equal(config.AI_API_KEY, undefined);
  const r = runtime(), payload = task(); payload.templateId = 'wrong'; assert.equal((await r.call('scheduleReminder', payload)).ok, false);
});
async function upload(r) {
  const response = await r.call('createUpload', { count: 1 }); assert.equal(response.ok, true);
  return { ticket: response.data.ticket, fileIds: response.data.paths.map(p => `cloud://test.bucket/${p}`) };
}
test('OCR凭证按用户隔离且只能使用一次；识别后清理截图', async () => {
  const r = runtime(), payload = await upload(r);
  r.setUser('teacher-b'); assert.equal((await r.call('recognize', payload)).ok, false); assert.equal(r.downloaded.length, 0); assert.equal(r.deleted.length, 0);
  r.setUser('teacher-a'); const forged = { ...payload, fileIds: ['cloud://test.bucket/foreign.jpg'] };
  assert.equal((await r.call('recognize', forged)).ok, false); assert.equal(r.deleted.length, 0);
  const result = await r.call('recognize', payload); assert.equal(result.ok, true); assert.equal(result.data.text, '明天下午三点开会'); assert.deepEqual(r.deleted, Array.from(payload.fileIds));
  assert.equal((await r.call('recognize', payload)).ok, false); assert.equal(r.downloaded.length, 1); assert.equal(r.modelInputs.length, 0);
});
test('OCR失败或格式无效仍清理获准截图；过期凭证不读取文件', async () => {
  for (const overrides of [{ recognize: async () => { throw new Error('识别服务失败'); } }, { buffer: Buffer.from('invalid image') }]) {
    const r = runtime(overrides), payload = await upload(r); assert.equal((await r.call('recognize', payload)).ok, false); assert.deepEqual(r.deleted, Array.from(payload.fileIds));
  }
  const r = runtime(), payload = await upload(r); r.advance(11);
  assert.equal((await r.call('recognize', payload)).ok, false); assert.equal(r.downloaded.length, 0);
});
test('OCR和文字整理分别限流，刚识别完可以直接整理；模型仅收到文字', async () => {
  const r = runtime(), payload = await upload(r); await r.call('recognize', payload);
  assert.equal((await r.call('analyze', { text: '明天下午三点开会', students: [{ id: 's1', number: 1 }] })).ok, true);
  assert.equal(typeof r.modelInputs[0][1].content, 'string');
  assert.equal((await r.call('analyze', { text: '再次整理', students: [{ id: 's1', number: 1 }] })).ok, false);
});
