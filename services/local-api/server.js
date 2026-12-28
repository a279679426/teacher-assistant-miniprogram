// 仅供本机微信开发者工具使用；密钥只从后端配置读取。
const http = require('node:http');
const ai = require('../../cloudfunctions/teacherAssistant/ai');
const ocr = require('../../cloudfunctions/teacherAssistant/ocr');
const { readConfig } = require('../../cloudfunctions/teacherAssistant/runtime-config');
const MAX_BODY = 4 * 1024 * 1024 + 4096;
function createServer({ config = readConfig(), intelligence = ai, recognize = ocr.recognize } = {}) {
  let active = 0;
  return http.createServer(async (req, res) => {
    const send = (status, value) => { if (res.destroyed) return; res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };
    // 防DNS重绑定及任意网页跨站调用：不开放CORS，不接受外部Host/Origin。
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '') || req.headers.origin && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(req.headers.origin)) return send(403, { ok: false, message: '仅允许本机开发者工具访问' });
    if (req.method === 'GET' && req.url === '/health') return send(200, { ok: true, data: { service: 'teacher-local-api', model: config.AI_MODEL || '', configured: !!config.AI_API_KEY } });
    if (req.method !== 'POST' || req.url !== '/api') return send(404, { ok: false, message: '接口不存在' });
    if (!(req.headers['content-type'] || '').startsWith('application/json')) return send(415, { ok: false, message: '请使用JSON请求' });
    if (active >= 2) return send(429, { ok: false, message: '已有请求正在整理，请稍后再试' });
    active++;
    try {
      const chunks = []; let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > MAX_BODY) { send(413, { ok: false, message: '请求过大，请分次整理' }); return; } chunks.push(chunk); }
      const event = JSON.parse(Buffer.concat(chunks).toString('utf8')), payload = event && event.payload || {};
      let data;
      if (event.action === 'analyze') data = await intelligence.analyze(payload, config);
      else if (event.action === 'summarize') data = await intelligence.summarize(payload, config);
      else if (event.action === 'recognize') {
        const value = payload.imageBase64;
        if (typeof value !== 'string' || !value || value.length > 4 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new Error('图片编码无效或超过3MB');
        const buffer = Buffer.from(value, 'base64');
        if (!buffer.length || buffer.length > 3 * 1024 * 1024) throw new Error('请使用3MB以内的截图');
        data = await recognize(buffer, config);
      } else throw new Error('本机联调仅支持AI整理、小结和截图识别；微信提醒需要部署云开发');
      send(200, { ok: true, data });
    } catch (error) {
      const message = error instanceof SyntaxError ? '请求格式无效' : error.message || '';
      send(400, { ok: false, message: /[\u4e00-\u9fff]/.test(message) && message.length < 200 ? message : '本机AI服务请求失败，请检查后端配置和网络' });
    } finally { active--; }
  });
}
if (require.main === module) {
  const server = createServer(); server.requestTimeout = 60000;
  server.listen(8867, '127.0.0.1', () => console.log('教师助手本机AI服务已启动：127.0.0.1:8867；不记录原文和密钥'));
  server.on('error', error => { console.error(error.code === 'EADDRINUSE' ? '本机8867端口已占用，请先检查已有服务' : '本机AI服务启动失败'); process.exitCode = 1; });
}
module.exports = { createServer };
