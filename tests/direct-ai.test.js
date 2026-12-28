const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { mockWx } = require('./helpers');
const config = require('../miniprogram/config');
const api = require('../miniprogram/lib/api');
let previous;
beforeEach(() => {
  mockWx(); previous = { cloudEnv: config.cloudEnv, testAI: config.testAI };
  config.cloudEnv = '';
  config.testAI = { enabled: true, apiUrl: 'https://apihub.agnes-ai.com/v1/chat/completions', model: 'agnes-3.0-flash', apiKey: 'synthetic-key', timeoutMs: 45000 };
  wx.getDeviceInfo = () => ({ platform: 'ios' });
  wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'trial' } });
});
afterEach(() => Object.assign(config, previous));
test('手机体验版直接请求Agnes，姓名替换学号、不上传照片并校验结果', async () => {
  let sent;
  wx.request = options => { sent = options; options.success({ statusCode: 200, data: { choices: [{ message: { content: JSON.stringify({ tasks: [], records: [{ content: '积极提问，虽然还不够贴题，但值得鼓励', date: '2026-10-24', studentIds: ['s1'], category: '学习表现' }] }) } }] } }); };
  const result = await api.analyze('小林积极提问，虽然不够贴题，但值得鼓励', [{ id: 's1', name: '小林', number: 1 }], [{ path: '/photo.jpg' }]);
  assert.equal(api.usesLocalAI(), false); assert.equal(api.hasAI(), true);
  assert.equal(sent.url, config.testAI.apiUrl); assert.equal(sent.header.Authorization, 'Bearer synthetic-key');
  assert.ok(!JSON.stringify(sent.data).includes('小林')); assert.ok(!JSON.stringify(sent.data).includes('/photo.jpg'));
  assert.equal(result.records.length, 1); assert.match(result.engineLabel, /直连测试/);
});
test('直连小结仍校验引用来源，不接受模型伪造记录', async () => {
  wx.request = options => options.success({ statusCode: 200, data: { choices: [{ message: { content: '{"text":"虚构小结","sourceIds":["forged"]}' } }] } });
  await assert.rejects(api.call('summarize', { records: [{ id: 'r1', date: '2026-10-24', content: '主动发言' }] }), /来源无法核对/);
});
test('域名拦截、认证失败、超时均给出明确错误，不回退规则或返回上游正文', async () => {
  const input = () => api.analyze('观察', [{ id: 's1', number: 1, name: '小林' }], []);
  wx.request = options => options.fail({ errMsg: 'request:fail url not in domain list' });
  await assert.rejects(input(), /request域名校验未通过/);
  wx.request = options => options.success({ statusCode: 401, data: { error: 'synthetic-key' } });
  await assert.rejects(input(), error => /认证/.test(error.message) && !error.message.includes('synthetic-key'));
  wx.request = options => options.fail({ errMsg: 'request:fail timeout' });
  await assert.rejects(input(), /超时/);
});
test('云环境优先，正式版或无法确认版本时不启用临时直连', () => {
  config.cloudEnv = 'cloud'; assert.equal(api.usesDirectAI(), false);
  config.cloudEnv = ''; wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'release' } });
  assert.equal(api.usesDirectAI(), false); assert.equal(api.hasAI(), false);
  wx.getAccountInfoSync = undefined; assert.equal(api.usesDirectAI(), false);
});
test('DNS和证书错误不误报白名单拦截，保留经过脱敏的微信错误', async () => {
  const input = () => api.analyze('观察', [{ id: 's1', number: 1, name: '小林' }], []);
  wx.request = options => options.fail({ errMsg: 'request:fail domain resolution failed ERR_NAME_NOT_RESOLVED', errno: 600001 });
  await assert.rejects(input(), error => /解析失败/.test(error.message) && !/域名校验未通过/.test(error.message) && /600001/.test(error.message));
  wx.request = options => options.fail({ errMsg: 'request:fail SSL certificate domain mismatch' });
  await assert.rejects(input(), error => /证书或TLS/.test(error.message) && !/域名校验未通过/.test(error.message));
  wx.request = options => options.fail({ errMsg: 'request:fail synthetic-key Bearer another-secret https://apihub.agnes-ai.com/v1/chat/completions?token=private-token' });
  await assert.rejects(input(), error => !/synthetic-key|another-secret|private-token/.test(error.message));
});
test('手机文字AI直连不冒充PaddleOCR已部署', async () => {
  assert.equal(api.hasAI(), true); assert.equal(api.hasOCR(), false);
  await assert.rejects(api.recognizeImages([{ path: '/notice.jpg' }]), /PaddleOCR/);
});
