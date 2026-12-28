const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => ['node_modules', 'artifacts', '.git', '.venv', '__pycache__'].includes(e.name) ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]); }
const files = walk(root); let checked = 0;
for (const file of files) {
  if (file.endsWith('.js')) { const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' }); assert.equal(result.status, 0, `${file}\n${result.stderr}`); checked++; }
  if (file.endsWith('.json')) { JSON.parse(fs.readFileSync(file, 'utf8')); checked++; }
  if (file.endsWith('.wxml')) { const text = fs.readFileSync(file, 'utf8'); assert.ok(!/\{\{[^}]*&amp;/.test(text), `WXML表达式不能使用HTML转义：${file}`); assert.ok(!/<br\s*\/>/.test(text), `请使用view实现换行：${file}`); for (const match of text.matchAll(/wx:(?:if|elif)="([^"]*)"/g)) assert.ok(match[1].startsWith('{{'), `WXML条件必须绑定表达式：${file}`); }
}
const config = JSON.parse(fs.readFileSync(path.join(root, 'project.config.json'))), mini = path.join(root, config.miniprogramRoot), app = JSON.parse(fs.readFileSync(path.join(mini, 'app.json')));
app.pages.forEach(page => ['js', 'json', 'wxml', 'wxss'].forEach(ext => assert.ok(fs.existsSync(path.join(mini, `${page}.${ext}`)), `${page}.${ext} 缺失`)));
const navigation = require('../miniprogram/lib/navigation');
assert.equal(app.entryPagePath, navigation.HOME_PAGE, '默认首页与导航入口必须一致');
assert.ok(app.pages.includes(navigation.HOME_PAGE), '默认首页未注册');
assert.ok(app.tabBar.list.some(tab => tab.pagePath === navigation.HOME_PAGE), '默认首页必须是已注册的tab页面');
assert.ok(fs.existsSync(path.join(mini, navigation.shareHome().imageUrl)), '分享静态封面缺失');
app.tabBar.list.forEach(tab => ['iconPath', 'selectedIconPath'].forEach(key => assert.ok(fs.existsSync(path.join(mini, tab[key])), `${tab[key]} 缺失`)));
assert.equal(fs.readFileSync(path.join(mini, 'lib/date.js'), 'utf8'), fs.readFileSync(path.join(root, 'cloudfunctions/teacherAssistant/shared/date.js'), 'utf8'), '修改日期模块后请执行 npm run sync:shared');
assert.equal(fs.readFileSync(path.join(mini, 'lib/ai-core.js'), 'utf8'), fs.readFileSync(path.join(root, 'cloudfunctions/teacherAssistant/shared/ai-core.js'), 'utf8'), '修改AI语义模块后请执行 npm run sync:shared');
console.log(`检查通过：${checked}个 JS/JSON 文件，全部页面入口、导航图标及共享模块完整。`);
