const store = require('./store');
const api = require('./api');
const dt = require('./date');
function uniqueIds(items, name) {
  const seen = new Set();
  items.forEach(item => { if (!item || typeof item.id !== 'string' || seen.has(item.id)) throw new Error(`${name}标识缺失或重复`); seen.add(item.id); }); return seen;
}
function validateBackup(bundle) {
  if (!bundle || bundle.format !== 'teacher-assistant-backup' || bundle.version !== 1) throw new Error('这不是兼容的教师助手备份文件');
  const s = bundle.workspace;
  if (!s || s.schema !== 1) throw new Error('备份版本不兼容');
  ['classes', 'students', 'tasks', 'records', 'sources'].forEach(k => { if (!Array.isArray(s[k]) || s[k].length > 20000) throw new Error('备份资料格式异常或数量过多'); });
  const classes = uniqueIds(s.classes, '班级'), students = uniqueIds(s.students, '学生');
  uniqueIds(s.tasks, '事项'); uniqueIds(s.records, '观察'); uniqueIds(s.sources, '来源');
  s.classes.forEach(c => { if (typeof c.name !== 'string' || !c.name.trim()) throw new Error('班级名称无效'); });
  const numberKeys = new Set();
  s.students.forEach(v => {
    if (!classes.has(v.classId) || typeof v.name !== 'string' || !v.name.trim() || !Number.isInteger(v.number) || v.number < 1) throw new Error('学生名单格式无效');
    const k = `${v.classId}:${v.number}`; if (numberKeys.has(k)) throw new Error('备份中有重复学号'); numberKeys.add(k);
  });
  s.tasks.forEach(t => { if (!classes.has(t.classId)) throw new Error('事项班级缺失'); store.validateTask(t); });
  s.records.forEach(r => { const student = s.students.find(v => v.id === r.studentId); if (!students.has(r.studentId) || student.classId !== r.classId || !classes.has(r.classId) || typeof r.content !== 'string' || !Number.isFinite(dt.timestamp(r.date, '12:00'))) throw new Error('成长记录格式异常'); });
  if (s.classes.length && !classes.has(s.activeClassId)) throw new Error('当前班级不存在');
  const media = bundle.media || {};
  if (Array.isArray(media) || typeof media !== 'object') throw new Error('附件格式无效');
  for (const entry of Object.values(media)) if (!entry || typeof entry.base64 !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(entry.base64) || entry.base64.length > 15 * 1024 * 1024) throw new Error('附件数据无效或过大');
  for (const item of s.records.concat(s.sources)) {
    if (!Array.isArray(item.attachments)) throw new Error('附件列表无效');
    item.attachments.forEach(a => { if (!a || a.type !== 'image' || !Object.prototype.hasOwnProperty.call(media, a.path)) throw new Error('附件未包含在备份中'); });
  }
  return s;
}
function exportBackup() {
  const s = store.get(), fs = wx.getFileSystemManager(), media = {};
  let total = 0;
  for (const item of s.records.concat(s.sources)) for (const attachment of item.attachments || []) {
    if (media[attachment.path]) continue;
    let base64;
    try { base64 = fs.readFileSync(attachment.path, 'base64'); } catch (_) { throw new Error('有照片已无法读取，请先检查相关记录，再导出完整备份'); }
    total += base64.length; if (total > 25 * 1024 * 1024) throw new Error('备份照片超过25MB，当前版本请先分批整理照片');
    media[attachment.path] = { base64 };
  }
  const bundle = { format: 'teacher-assistant-backup', version: 1, exportedAt: new Date().toISOString(), workspace: s, media };
  const path = `${wx.env.USER_DATA_PATH}/教师助手备份-${Date.now()}.json`;
  fs.writeFileSync(path, JSON.stringify(bundle), 'utf8'); return path;
}
async function cancelAll() {
  for (const task of store.get().tasks.filter(t => ['scheduled', 'scheduling', 'unknown'].includes(t.notification))) {
    await api.cancelReminder(task);
    store.patchTask(task.id, { notification: 'local' });
  }
}
async function restoreBackup(bundle) {
  const incoming = JSON.parse(JSON.stringify(validateBackup(bundle))), fs = wx.getFileSystemManager(), paths = {};
  // 先保证旧提醒可以取消；失败时不覆盖现有本机资料。
  await cancelAll();
  for (const task of incoming.tasks.filter(t => ['scheduled', 'scheduling', 'unknown'].includes(t.notification))) await api.cancelReminder(task);
  const written = [];
  try {
    Object.keys(bundle.media || {}).forEach((old, i) => {
      const path = `${wx.env.USER_DATA_PATH}/restored-${Date.now()}-${i}.jpg`;
      fs.writeFileSync(path, bundle.media[old].base64, 'base64'); paths[old] = path; written.push(path);
    });
    incoming.records.concat(incoming.sources).forEach(item => { item.attachments = item.attachments.map(a => ({ path: paths[a.path], type: 'image' })); });
    incoming.tasks.forEach(t => { t.notification = 'local'; delete t.reminderJobId; });
    incoming.settings = { observationHints: !incoming.settings || incoming.settings.observationHints !== false };
    wx.setStorageSync(store.KEY, incoming);
    wx.removeStorageSync('teacher-assistant.draft.v1');
  } catch (error) { written.forEach(path => { try { fs.unlinkSync(path); } catch (_) {} }); throw error; }
}
module.exports = { validateBackup, exportBackup, restoreBackup, cancelAll };
