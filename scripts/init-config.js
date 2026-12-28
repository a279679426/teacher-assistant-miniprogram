const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.join(__dirname, '..');
const testFile = path.join(root, 'miniprogram/config.ai-test.js');
if (!fs.existsSync(testFile)) fs.copyFileSync(path.join(root, 'miniprogram/config.ai-test.example.js'), testFile, fs.constants.COPYFILE_EXCL);
const cloudFile = path.join(root, 'cloudfunctions/teacherAssistant/.env.local');
const serviceFile = path.join(root, 'services/paddleocr/.env.local');
const { readConfig } = require('../cloudfunctions/teacherAssistant/runtime-config');
// 只生成不存在的文件；已有配置不覆盖，也不输出密钥。
const existingCloud = readConfig({}, cloudFile), existingService = readConfig({}, serviceFile);
if (existingCloud.OCR_API_TOKEN && existingService.OCR_API_TOKEN && existingCloud.OCR_API_TOKEN !== existingService.OCR_API_TOKEN) throw new Error('两处OCR口令不一致，请手动核对；脚本不会覆盖已有配置');
const token = existingCloud.OCR_API_TOKEN || existingService.OCR_API_TOKEN || crypto.randomBytes(32).toString('hex');
for (const [file, template] of [[cloudFile, 'cloudfunctions/teacherAssistant/.env.example'], [serviceFile, 'services/paddleocr/.env.example']]) {
  if (!fs.existsSync(file)) {
    const content = fs.readFileSync(path.join(root, template), 'utf8').replace(/^OCR_API_TOKEN=.*$/m, `OCR_API_TOKEN=${token}`);
    fs.writeFileSync(file, content, { mode: 0o600, flag: 'wx' });
    console.log(`已创建 ${path.relative(root, file)}（未输出密钥）`);
  } else console.log(`保留已有 ${path.relative(root, file)}`);
}
