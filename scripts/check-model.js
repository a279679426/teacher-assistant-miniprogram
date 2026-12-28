// 手动执行才会联网，仅发送虚构测试，不读取教师或学生资料。
// Node可能未加载本机系统CA；在新进程中补充可信证书，不关闭TLS校验。
const fs = require('node:fs');
if (!process.env.NODE_EXTRA_CA_CERTS && fs.existsSync('/etc/ssl/cert.pem')) {
  const child = require('node:child_process').spawnSync(process.execPath, [__filename, ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, NODE_EXTRA_CA_CERTS: '/etc/ssl/cert.pem' } });
  process.exit(child.status === null ? 1 : child.status);
}
const https = require('node:https');
const { readConfig } = require('../cloudfunctions/teacherAssistant/runtime-config');
const model = require('../cloudfunctions/teacherAssistant/model');
const domain = require('../cloudfunctions/teacherAssistant/domain');
const config = readConfig();
async function main() {
  if (!config.AI_API_KEY) throw new Error('请先填写cloudfunctions/teacherAssistant/.env.local中的AI_API_KEY');
  if (process.argv.includes('--models')) {
    const endpoint = new URL(config.AI_API_URL);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) throw new Error('模型API地址必须使用HTTPS');
    endpoint.pathname = endpoint.pathname.replace(/\/chat\/completions\/?$/, '/models'); endpoint.search = ''; endpoint.hash = '';
    if (!endpoint.pathname.endsWith('/models')) throw new Error('请使用完整chat/completions接口地址');
    const result = await new Promise((resolve, reject) => {
      const req = https.get(endpoint, { headers: { Authorization: `Bearer ${config.AI_API_KEY}` } }, response => {
        let size = 0; const chunks = [];
        response.on('data', chunk => { size += chunk.length; if (size > 2 * 1024 * 1024) { response.destroy(); reject(new Error('模型列表过大')); } else chunks.push(chunk); });
        response.on('error', () => reject(new Error('模型列表响应中断')));
        response.on('end', () => { try { if (response.statusCode !== 200) throw new Error(); resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (_) { reject(new Error('无法读取模型列表，请核对账号Key或在平台后台查看模型ID')); } });
      });
      req.setTimeout(15000, () => req.destroy());
      req.on('error', () => reject(new Error('无法连接模型列表接口')));
    });
    if (!Array.isArray(result.data)) throw new Error('模型列表格式不兼容，请在平台后台查看模型ID');
    const ids = result.data.map(item => item && item.id).filter(id => typeof id === 'string');
    ids.forEach(id => console.log(JSON.stringify(id)));
    console.log(ids.includes(config.AI_MODEL) ? '当前配置的模型在列表中。' : '当前配置的模型未在列表中，请核对AI_MODEL。');
    return;
  }
  const source = JSON.stringify({ today: '2026-10-21', students: [{ id: 'synthetic-s1', number: 5 }], source: '2026年10月22日下午三点在会议室开班主任会。今天5号主动发言两次。' });
  const reply = await model.complete([{ role: 'system', content: model.ANALYZE_SYSTEM }, { role: 'user', content: source }], config);
  const draft = domain.validateDraft(domain.parseJson(reply), [{ id: 'synthetic-s1', number: 5 }]);
  if (!draft.tasks.length || !draft.records.length) throw new Error('模型能够响应，但虚构样例未完整提取事项和记录，请核对模型能力');
  console.log('模型连通及结构校验通过（仅使用虚构样例）；真实效果仍需人工核对。');
}
main().catch(error => { console.error(/[\u4e00-\u9fff]/.test(error.message) ? error.message : '检查失败，请核对后端配置和网络'); process.exitCode = 1; });
