const https = require('node:https');
async function complete(messages, env) {
  if (!env.AI_API_URL || !env.AI_API_KEY || !env.AI_MODEL) throw new Error('云端模型尚未配置，请在控制台填写模型地址、密钥和模型名');
  const timeout = Number(env.AI_TIMEOUT_MS || 45000);
  if (!Number.isInteger(timeout) || timeout < 5000 || timeout > 50000) throw new Error('模型超时配置须为5000—50000毫秒');
  let endpoint;
  try { endpoint = new URL(env.AI_API_URL.trim()); } catch (_) { throw new Error('模型API地址格式无效，请填写完整聊天接口地址'); }
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.hash) throw new Error('模型服务地址必须使用HTTPS');
  const body = JSON.stringify({ model: env.AI_MODEL, messages, temperature: .1, max_tokens: 4000 });
  return new Promise((resolve, reject) => {
    let finished = false;
    const done = (error, value) => { if (finished) return; finished = true; error ? reject(error) : resolve(value); };
    const req = https.request(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.AI_API_KEY}`, 'Content-Length': Buffer.byteLength(body) } }, response => {
      let size = 0, chunks = [];
      response.on('data', chunk => { size += chunk.length; if (size > 2 * 1024 * 1024) { response.destroy(); done(new Error('模型返回内容过大')); } else chunks.push(chunk); });
      response.on('error', () => done(new Error('模型响应中断，请稍后重试')));
      response.on('end', () => {
        if (response.statusCode < 200 || response.statusCode >= 300) return done(new Error('模型服务请求失败，请检查服务配置、额度及模型权限'));
        try { const result = JSON.parse(Buffer.concat(chunks).toString('utf8')); const content = result.choices && result.choices[0] && result.choices[0].message && result.choices[0].message.content; if (typeof content !== 'string' || !content.trim()) throw new Error(); done(null, content); }
        catch (_) { done(new Error('模型返回格式不兼容，请检查服务是否支持聊天补全接口')); }
      });
    });
    const timer = setTimeout(() => { req.destroy(); done(new Error('模型整理超时，请稍后重试')); }, timeout);
    req.on('close', () => clearTimeout(timer)); req.on('error', () => done(new Error('无法连接模型服务，请检查配置'))); req.end(body);
  });
}
const { ANALYZE_SYSTEM } = require('./shared/ai-core');
module.exports = { complete, ANALYZE_SYSTEM };
