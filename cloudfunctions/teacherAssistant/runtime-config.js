const fs = require('node:fs');
const path = require('node:path');
const KEYS = new Set(['AI_API_URL', 'AI_API_KEY', 'AI_MODEL', 'AI_TIMEOUT_MS', 'OCR_API_URL', 'OCR_API_TOKEN', 'SUBSCRIBE_TEMPLATE_ID', 'SUBSCRIBE_TITLE_FIELD', 'SUBSCRIBE_TIME_FIELD', 'SUBSCRIBE_LOCATION_FIELD', 'MINIPROGRAM_STATE']);
// 本地调试读取此文件；云函数控制台环境变量优先。不执行插值或脚本。
function readConfig(env = process.env, filename = path.join(__dirname, '.env.local')) {
  const config = {};
  if (fs.existsSync(filename)) {
    for (const raw of fs.readFileSync(filename, 'utf8').split(/\r?\n/)) {
      const line = raw.trim(), separator = line.indexOf('=');
      if (line.startsWith('#') || separator < 0) continue;
      const key = line.slice(0, separator).trim();
      let value = line.slice(separator + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      if (KEYS.has(key)) config[key] = value;
    }
  }
  for (const key of KEYS) if (env[key] !== undefined) config[key] = env[key];
  return config;
}
module.exports = { readConfig };
