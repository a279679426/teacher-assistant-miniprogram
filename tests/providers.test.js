const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { readConfig } = require('../cloudfunctions/teacherAssistant/runtime-config');
function adapter(file, result, status = 200) {
  let requestData;
  const transport = { request(endpoint, options, callback) {
    const req = new EventEmitter(); req.destroy = () => {};
    req.end = body => {
      requestData = { endpoint, options, body: JSON.parse(body) };
      queueMicrotask(() => { const response = new EventEmitter(); response.statusCode = status; response.destroy = () => {}; callback(response); response.emit('data', Buffer.from(JSON.stringify(result))); response.emit('end'); req.emit('close'); });
    };
    return req;
  } };
  const module = { exports: {} }, filename = path.join(__dirname, '../cloudfunctions/teacherAssistant', file);
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), { module, exports: module.exports, URL, Buffer, setTimeout, clearTimeout, require: name => ['node:https', 'node:http'].includes(name) ? transport : require(name.startsWith('.') ? path.resolve(path.dirname(filename), name) : name) }, { filename });
  return { provider: module.exports, data: () => requestData };
}
test('后端配置读取Key且环境变量优先；不会执行本地配置内容', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'teacher-config-')), filename = path.join(directory, '.env.local');
  try {
    fs.writeFileSync(filename, '# config\nAI_API_KEY="local-key"\nAI_MODEL=agnes-3.0-flash\nOCR_API_TOKEN=$(do-not-execute)\nPATH=ignored\n');
    const config = readConfig({ AI_API_KEY: 'console-key' }, filename);
    assert.equal(config.AI_API_KEY, 'console-key'); assert.equal(config.AI_MODEL, 'agnes-3.0-flash'); assert.equal(config.PATH, undefined); assert.equal(config.OCR_API_TOKEN, '$(do-not-execute)');
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
test('聊天接口发送配置的模型和Bearer Key，读取标准回复', async () => {
  const r = adapter('model.js', { choices: [{ message: { content: '{"tasks":[],"records":[]}' } }] });
  const text = await r.provider.complete([{ role: 'user', content: '虚构测试' }], { AI_API_URL: 'https://provider.example/v1/chat/completions', AI_API_KEY: 'test-only-secret', AI_MODEL: 'agnes-3.0-flash' });
  assert.match(text, /tasks/); assert.equal(r.data().body.model, 'agnes-3.0-flash'); assert.equal(r.data().options.headers.Authorization, 'Bearer test-only-secret');
});
test('聊天服务失败不会把提供商返回的密钥和错误正文传给前端', async () => {
  const r = adapter('model.js', { error: 'SECRET_FROM_UPSTREAM' }, 401);
  await assert.rejects(r.provider.complete([], { AI_API_URL: 'https://provider.example/v1/chat/completions', AI_API_KEY: 'test-only-secret', AI_MODEL: 'agnes-3.0-flash' }), error => /模型服务请求失败/.test(error.message) && !/SECRET|test-only/.test(error.message));
  await assert.rejects(r.provider.complete([], { AI_API_URL: 'http://provider.example/api', AI_API_KEY: 'x', AI_MODEL: 'm' }), /HTTPS/);
});
test('PaddleOCR仅收到图片，返回可核对文字；远端HTTP地址被拒绝', async () => {
  const r = adapter('ocr.js', { ok: true, data: { text: '明天开会', lines: [] } });
  const result = await r.provider.recognize(Buffer.from('synthetic'), { OCR_API_URL: 'http://127.0.0.1:8866/ocr', OCR_API_TOKEN: 'test-token' });
  assert.equal(result.text, '明天开会'); assert.equal(r.data().body.imageBase64, Buffer.from('synthetic').toString('base64')); assert.equal(r.data().body.messages, undefined);
  await assert.rejects(r.provider.recognize(Buffer.from('test'), { OCR_API_URL: 'http://ocr.example/ocr', OCR_API_TOKEN: 'x' }), /HTTPS/);
});
test('OCR返回异常和忙碌有明确提示', async () => {
  const env = { OCR_API_URL: 'https://ocr.example/ocr', OCR_API_TOKEN: 'test-token' };
  await assert.rejects(adapter('ocr.js', { ok: true, data: { text: 1 } }).provider.recognize(Buffer.from('test'), env), /格式不兼容/);
  await assert.rejects(adapter('ocr.js', { error: 'sensitive upstream details' }, 429).provider.recognize(Buffer.from('test'), env), /其他截图/);
});
