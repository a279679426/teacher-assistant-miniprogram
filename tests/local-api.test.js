const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('../services/local-api/server');
const { mockWx } = require('./helpers');
const api = require('../miniprogram/lib/api');
const config = require('../miniprogram/config');

test('本机接口真实HTTP转发至AI，健康检查不返回Key', async t => {
  let input;
  const server = createServer({ config: { AI_MODEL: 'agnes-3.0-flash', AI_API_KEY: 'test-only-secret' }, intelligence: { async analyze(payload) { input = payload; return { tasks: [], records: [{ content: '完整事件，保留转折和补充' }], engine: 'ai' }; } } });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const url = `http://127.0.0.1:${server.address().port}`;
  const health = await (await fetch(url + '/health')).text(); assert.match(health, /agnes-3.0-flash/); assert.ok(!health.includes('test-only-secret'));
  const text = '今天积极提问，虽然有些问题不贴题，但表现很好';
  const result = await (await fetch(url + '/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'analyze', payload: { text } }) })).json();
  assert.equal(input.text, text); assert.equal(result.data.records.length, 1); assert.equal(result.data.engine, 'ai');
});

test('本机接口拒绝外部网页、非JSON请求和未知操作', async t => {
  const server = createServer({ config: {} }); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const url = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(url + '/health', { headers: { origin: 'https://external.example' } })).status, 403);
  assert.equal((await fetch(url + '/api', { method: 'POST', body: 'untrusted' })).status, 415);
  const unknown = await (await fetch(url + '/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"action":"scheduleReminder"}' })).json();
  assert.equal(unknown.ok, false); assert.match(unknown.message, /云开发/);
});

test('模型不可用时直接报错，不退回标点规则且不发送照片', async () => {
  mockWx(); const previous = config.cloudEnv; config.cloudEnv = '';
  let sent;
  wx.request = options => { sent = options.data; options.fail(); };
  try {
    await assert.rejects(api.analyze('小林积极提问，虽然不贴题，但很好', [{ id: 's1', number: 1, name: '小林' }], [{ path: '/photo.jpg' }], false), /无法连接本机AI/);
    assert.equal(sent.action, 'analyze'); assert.equal(sent.payload.text, '1号积极提问，虽然不贴题，但很好'); assert.equal(sent.payload.fileIds, undefined);
  } finally { config.cloudEnv = previous; }
});

test('真实手机不尝试访问电脑回环地址，未配置时不冒充AI成功', async () => {
  mockWx(); const previous = config.cloudEnv; config.cloudEnv = '';
  wx.getDeviceInfo = () => ({ platform: 'ios' }); wx.request = () => { throw new Error('手机不应请求localhost'); };
  try { assert.equal(api.hasAI(), false); await assert.rejects(api.analyze('观察内容', [{ id: 's1', number: 1, name: '小林' }], []), /AI尚未连接/); }
  finally { config.cloudEnv = previous; }
});
