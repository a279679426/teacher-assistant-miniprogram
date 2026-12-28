const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const req = http.get('http://127.0.0.1:8867/health', res => {
  let body = ''; res.on('data', chunk => body += chunk);
  res.on('end', () => { try { const value = JSON.parse(body); if (value.data && value.data.service === 'teacher-local-api') return console.log(`本机AI服务已运行，模型：${value.data.model}`); } catch (_) {} console.error('8867端口已有其他服务，请核对'); process.exitCode = 1; });
});
req.setTimeout(2000, () => req.destroy());
req.on('error', () => {
  const directory = path.join(root, 'artifacts'); fs.mkdirSync(directory, { recursive: true });
  const log = fs.openSync(path.join(directory, 'local-api.log'), 'a');
  const env = { ...process.env }; if (!env.NODE_EXTRA_CA_CERTS && fs.existsSync('/etc/ssl/cert.pem')) env.NODE_EXTRA_CA_CERTS = '/etc/ssl/cert.pem';
  const child = spawn(process.execPath, [path.join(root, 'services/local-api/server.js')], { cwd: root, env, detached: true, stdio: ['ignore', log, log] });
  child.unref(); fs.closeSync(log); fs.writeFileSync(path.join(directory, 'local-api.pid'), String(child.pid));
  console.log('本机AI服务启动中；日志：artifacts/local-api.log');
});
