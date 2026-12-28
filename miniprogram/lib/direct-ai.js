const config = require('../config');
const core = require('./ai-core');
function networkError(error) {
  let native = String(error && error.errMsg || '');
  const key = config.testAI && config.testAI.apiKey;
  if (key) native = native.split(key).join('[已隐藏]');
  native = native.replace(/Bearer\s+[^\s,;"']+/gi, 'Bearer [已隐藏]').replace(/(https?:\/\/[^\s?#]+)[?#][^\s]*/gi, '$1').slice(0, 240);
  let message;
  if (/ERR_NAME_NOT_RESOLVED|ERR_DNS|\bDNS\b|domain.*(?:resolve|resolution)|(?:resolve|resolution).*domain|域名解析/i.test(native)) message = '模型域名解析失败，请切换网络后重试；原文已保留';
  else if (/CERT_|\bTLS\b|\bSSL\b|证书/i.test(native)) message = '模型HTTPS证书或TLS连接失败，请检查网络或联系服务方；原文已保留';
  else if (/not\s+in\s+(?:the\s+)?(?:request\s+)?(?:domain|url)\s+(?:white\s*)?list|domain.*not\s+allowed|ERR_BLOCKED_BY_DOMAIN|不在.*合法域名/i.test(native)) message = '微信request域名校验未通过。后台已添加域名时，请刷新开发者工具“项目配置→域名信息”，再上传新的体验版';
  else if (/timeout/i.test(native)) message = '模型整理超时，请稍后重试；原文已保留';
  else message = '无法连接Agnes，请检查手机网络及服务状态；原文已保留';
  const code = error && (typeof error.errno === 'number' ? error.errno : typeof error.errCode === 'number' ? error.errCode : null);
  return new Error(message + (native ? `\n微信错误：${native}` : '') + (code == null ? '' : `\n错误码：${code}`));
}
function usesDirectAI() {
  if (config.cloudEnv || !config.testAI || !config.testAI.enabled || !config.testAI.apiKey) return false;
  try {
    const info = wx.getAccountInfoSync && wx.getAccountInfoSync();
    return !!info && ['develop', 'trial'].includes(info.miniProgram && info.miniProgram.envVersion);
  } catch (_) { return false; }
}
function complete(messages) {
  if (!usesDirectAI()) return Promise.reject(new Error('临时直连仅在开发版、体验版启用'));
  const settings = config.testAI;
  if (settings.apiUrl !== 'https://apihub.agnes-ai.com/v1/chat/completions') return Promise.reject(new Error('临时直连接口配置无效'));
  const timeout = Number(settings.timeoutMs || 45000);
  if (!Number.isInteger(timeout) || timeout < 5000 || timeout > 50000) return Promise.reject(new Error('模型超时配置须为5000—50000毫秒'));
  return new Promise((resolve, reject) => wx.request({
    url: settings.apiUrl, method: 'POST', timeout,
    header: { 'content-type': 'application/json', Authorization: `Bearer ${settings.apiKey}` },
    data: { model: settings.model, messages, temperature: .1, max_tokens: 4000 },
    success(response) {
      const code = response.statusCode;
      if (code === 401 || code === 403) return reject(new Error('Agnes认证或模型权限失败，请检查测试Key'));
      if (code === 402) return reject(new Error('Agnes额度不足，请检查平台余额'));
      if (code === 429) return reject(new Error('模型请求过于频繁，请稍后重试'));
      if (code < 200 || code >= 300) return reject(new Error('模型服务请求失败，请稍后重试'));
      let data = response.data;
      try { if (typeof data === 'string') data = JSON.parse(data); } catch (_) { return reject(new Error('模型返回格式不兼容，请重试')); }
      const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (typeof content !== 'string' || !content.trim() || content.length > 2 * 1024 * 1024) return reject(new Error('模型返回格式不兼容，请重试'));
      resolve(content);
    },
    fail(error) { reject(networkError(error)); }
  }));
}
async function call(action, payload) {
  const env = { AI_MODEL: config.testAI && config.testAI.model };
  if (action === 'analyze') return Object.assign(await core.analyze(payload, env, { complete }), { engineLabel: `${env.AI_MODEL} · 直连测试` });
  if (action === 'summarize') return core.summarize(payload, env, { complete });
  throw new Error('临时直连仅支持文字整理和成长小结');
}
module.exports = { usesDirectAI, call };
