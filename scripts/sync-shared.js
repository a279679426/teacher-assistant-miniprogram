const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const target = path.join(root, 'cloudfunctions/teacherAssistant/shared');
fs.mkdirSync(target, { recursive: true });
for (const file of ['date.js', 'ai-core.js']) fs.copyFileSync(path.join(root, 'miniprogram/lib', file), path.join(target, file));
console.log('共享日期与AI语义模块已同步到云函数。');
