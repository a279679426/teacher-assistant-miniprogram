const https = require('node:https');
const http = require('node:http');
async function recognize(buffer, env) {
  if (!env.OCR_API_URL || !env.OCR_API_TOKEN) throw new Error('PaddleOCR尚未配置，请填写后端OCR地址和访问口令');
  let endpoint;
  try { endpoint = new URL(env.OCR_API_URL); } catch (_) { throw new Error('OCR地址格式无效'); }
  const local = ['127.0.0.1', '[::1]', 'localhost'].includes(endpoint.hostname);
  if (endpoint.username || endpoint.password || endpoint.hash || (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && local))) throw new Error('OCR地址须使用HTTPS；本机调试可用localhost HTTP');
  const body = JSON.stringify({ imageBase64: buffer.toString('base64') });
  return new Promise((resolve, reject) => {
    let finished = false, timer;
    const done = (error, value) => { if (finished) return; finished = true; clearTimeout(timer); error ? reject(error) : resolve(value); };
    const request = (endpoint.protocol === 'https:' ? https : http).request(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OCR_API_TOKEN}`, 'Content-Length': Buffer.byteLength(body) } }, response => {
      let size = 0; const chunks = [];
      response.on('error', () => done(new Error('OCR响应中断，请稍后重试')));
      response.on('data', chunk => { size += chunk.length; if (size > 512 * 1024) { done(new Error('OCR返回内容过大')); response.destroy(); } else chunks.push(chunk); });
      response.on('end', () => {
        if (response.statusCode === 429) return done(new Error('OCR正在处理其他截图，请稍后重试'));
        if (response.statusCode < 200 || response.statusCode >= 300) return done(new Error('OCR服务请求失败，请检查地址、访问口令和服务状态'));
        try {
          const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!result.ok || !result.data || typeof result.data.text !== 'string' || result.data.text.length > 16000) throw new Error();
          done(null, { text: result.data.text, engine: 'PaddleOCR' });
        } catch (_) { done(new Error('OCR返回格式不兼容，请检查服务版本')); }
      });
    });
    timer = setTimeout(() => { done(new Error('截图识别超时，请先预热OCR服务或减少截图')); request.destroy(); }, 45000);
    request.on('error', () => done(new Error('无法连接PaddleOCR服务，请检查后端配置')));
    request.end(body);
  });
}
module.exports = { recognize };
