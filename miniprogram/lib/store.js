const dt = require('./date');
const KEY = 'teacher-assistant.workspace.v1';
const CATEGORIES = ['学习表现', '同伴合作', '体育活动', '艺术表达', '劳动实践', '日常观察'];
const copy = value => JSON.parse(JSON.stringify(value));
let sequence = 0;
function id(prefix) { return `${prefix}_${Date.now().toString(36)}_${(++sequence).toString(36)}_${Math.random().toString(36).slice(2, 8)}`; }
function initial() { return { schema: 1, classes: [], students: [], tasks: [], records: [], sources: [], activeClassId: '', settings: { observationHints: true }, demo: false }; }
function demo() {
  const s = initial(), today = dt.dateKey(), yesterday = dt.shiftDate(today, -1), cls = 'demo_class';
  s.demo = true; s.activeClassId = cls;
  s.classes = [{ id: cls, name: '三年级（2）班', demo: true }];
  const names = ['林小禾', '陈星野', '许知夏', '周一诺', '沈沐阳', '宋可欣'];
  const nums = [1, 5, 10, 11, 15, 20];
  s.students = names.map((name, i) => ({ id: `demo_s${nums[i]}`, classId: cls, name, number: nums[i] }));
  s.tasks = [
    { id: 'demo_t1', classId: cls, title: '准备家长会沟通提纲', date: today, time: '16:00', kind: 'deadline', remindMinutes: 30, status: 'pending', location: '办公室', notification: 'local', studentIds: [] },
    { id: 'demo_t2', classId: cls, title: '班主任例会 · 带好本周考勤表', date: today, time: '14:30', kind: 'event', remindMinutes: 30, status: 'pending', location: '二楼会议室', notification: 'local', studentIds: [] },
    { id: 'demo_t3', classId: cls, title: '提交运动会报名表', date: dt.shiftDate(today, 1), time: '12:00', kind: 'deadline', remindMinutes: 30, status: 'pending', location: '', notification: 'local', studentIds: [] }
  ];
  const samples = [
    ['demo_s5', '今天作业书写清楚，订正时主动检查了计算过程。', '学习表现', today],
    ['demo_s11', '课堂主动举手发言两次，表达比上周更完整。', '学习表现', today],
    ['demo_s10', '接力比赛掉棒后坚持跑完全程，赛后主动安慰队友。', '体育活动', yesterday],
    ['demo_s1', '值日时主动整理图书角，并提醒同学一起分类。', '劳动实践', yesterday]
  ];
  s.records = samples.map((a, i) => ({ id: `demo_r${i}`, classId: cls, studentId: a[0], content: a[1], category: a[2], date: a[3], sourceId: '', attachments: [], createdAt: Date.now() - i * 1000 }));
  return s;
}
function validate(state) {
  if (!state || state.schema !== 1 || !['classes', 'students', 'tasks', 'records', 'sources'].every(k => Array.isArray(state[k]))) throw new Error('本机资料格式异常，请先在“我的”导出备份，不要清除缓存。');
  return state;
}
function init() {
  const state = wx.getStorageSync(KEY);
  if (!state) wx.setStorageSync(KEY, demo());
  else validate(state);
}
function get() { return copy(validate(wx.getStorageSync(KEY))); }
function mutate(fn) { const state = get(); const result = fn(state); wx.setStorageSync(KEY, state); return result; }
function activeClass(state) { return state.classes.find(c => c.id === state.activeClassId); }
function members(state) { return state.students.filter(s => s.classId === state.activeClassId).sort((a, b) => a.number - b.number); }
function setActiveClass(classId) { mutate(s => { if (!s.classes.some(c => c.id === classId)) throw new Error('班级不存在'); s.activeClassId = classId; }); }
function importStudents(text) {
  const list = text.trim().split(/[\n;；]+/).map(s => s.trim()).filter(Boolean);
  if (!list.length) throw new Error('请填写学生名单，每行一名');
  const seen = new Set();
  return list.map(line => {
    const match = line.match(/^(\d{1,3})\s*(?:号|[、,，.．\t ])\s*(\S.*?)\s*$/);
    if (!match || !match[2].trim() || match[2].length > 30) throw new Error(`无法识别“${line.slice(0, 20)}”，请使用“5 张小禾”格式`);
    const number = Number(match[1]);
    if (number < 1 || seen.has(number)) throw new Error(`学号${number}重复或无效`);
    seen.add(number); return { number, name: match[2].trim() };
  });
}
function addClass(name, text) {
  if (!name.trim() || name.trim().length > 30) throw new Error('班级名称请填写1—30个字');
  const students = importStudents(text), classId = id('class');
  mutate(s => {
    if (s.demo) Object.assign(s, initial());
    s.classes.push({ id: classId, name: name.trim() });
    s.students.push(...students.map(student => Object.assign(student, { id: id('student'), classId })));
    s.activeClassId = classId;
  });
  return classId;
}
function validateTask(task) {
  if (!task.title || !task.title.trim()) throw new Error('请填写事项标题');
  if (task.title.length > 160) throw new Error('事项标题最多160字');
  if (!Number.isFinite(dt.timestamp(task.date, task.time))) throw new Error('请确认事项日期和时间');
  if (![0, 10, 30, 60, 1440].includes(Number(task.remindMinutes))) throw new Error('提醒时间无效');
}
function saveBatch(draft, sourceText, attachments) {
  if (!draft.tasks.length && !draft.records.length) throw new Error('请至少保留一条事项或观察');
  return mutate(s => {
    if (!activeClass(s)) throw new Error('请先建立班级');
    const validIds = new Set(members(s).map(v => v.id));
    draft.tasks.forEach(t => { validateTask(t); if ((t.studentIds || []).some(v => !validIds.has(v))) throw new Error('事项关联学生不属于当前班级'); });
    draft.records.forEach(r => {
      if (!r.content || !r.content.trim()) throw new Error('观察内容不能为空');
      if (!r.studentIds.length) throw new Error('请为每条观察选择学生');
      if (!r.studentIds.every(v => validIds.has(v))) throw new Error('学生不属于当前班级，请重新整理');
      if (!Number.isFinite(dt.timestamp(r.date, '12:00'))) throw new Error('观察日期无效');
    });
    const sourceId = id('source'), now = Date.now();
    s.sources.push({ id: sourceId, classId: s.activeClassId, text: sourceText, attachments: attachments || [], createdAt: now });
    const taskIds = [];
    draft.tasks.forEach(t => {
      const task = Object.assign({}, t, { id: id('task'), classId: s.activeClassId, sourceId, status: 'pending', notification: 'local', createdAt: now });
      delete task.warning; taskIds.push(task.id); s.tasks.push(task);
    });
    draft.records.forEach(r => r.studentIds.forEach(studentId => s.records.push({ id: id('record'), classId: s.activeClassId, studentId, content: r.content.trim(), date: r.date, category: CATEGORIES.includes(r.category) ? r.category : '日常观察', sourceId, attachments: r.includePhotos === false ? [] : (attachments || []), createdAt: now })));
    return { sourceId, taskIds, taskCount: draft.tasks.length, recordCount: draft.records.reduce((n, r) => n + r.studentIds.length, 0) };
  });
}
function undoBatch(sourceId) { mutate(s => { if (s.tasks.some(t => t.sourceId === sourceId && ['scheduled', 'scheduling', 'unknown'].includes(t.notification))) throw new Error('请先取消本次保存事项的微信提醒'); s.tasks = s.tasks.filter(t => t.sourceId !== sourceId); s.records = s.records.filter(r => r.sourceId !== sourceId); s.sources = s.sources.filter(r => r.id !== sourceId); }); }
function saveTask(task) {
  validateTask(task);
  return mutate(s => {
    const existing = task.id && s.tasks.find(t => t.id === task.id);
    if (task.id && !existing) throw new Error('事项不存在');
    if (existing && ['scheduled', 'scheduling', 'unknown'].includes(existing.notification)) throw new Error('请先取消微信提醒，再编辑这条事项');
    const next = Object.assign({}, existing || {}, task, { id: existing ? existing.id : id('task'), classId: existing ? existing.classId : s.activeClassId, notification: 'local', status: task.status || 'pending' });
    if (!s.classes.some(c => c.id === next.classId)) throw new Error('请先建立班级');
    s.tasks = s.tasks.filter(t => t.id !== next.id).concat(next); return next.id;
  });
}
function patchTask(taskId, patch) { mutate(s => { const task = s.tasks.find(t => t.id === taskId); if (!task) throw new Error('事项不存在'); Object.assign(task, patch); }); }
function pruneSources(s) { const used = new Set(s.tasks.concat(s.records).map(v => v.sourceId).filter(Boolean)); s.sources = s.sources.filter(v => used.has(v.id)); }
function removeTask(taskId) { mutate(s => { const t = s.tasks.find(t => t.id === taskId); if (t && ['scheduled', 'scheduling', 'unknown'].includes(t.notification)) throw new Error('请先取消微信提醒'); s.tasks = s.tasks.filter(t => t.id !== taskId); pruneSources(s); }); }
function removeRecord(recordId) { mutate(s => { s.records = s.records.filter(r => r.id !== recordId); pruneSources(s); }); }
function updateRecord(recordId, patch) { mutate(s => { const r = s.records.find(r => r.id === recordId); if (!r) throw new Error('记录不存在'); if (!patch.content.trim()) throw new Error('记录内容不能为空'); r.content = patch.content.trim(); r.category = patch.category; }); }
function setSetting(key, value) { mutate(s => { s.settings[key] = value; }); }
function reset() { wx.setStorageSync(KEY, initial()); }
function summary(student, records) {
  if (!records.length) return '这个时间段还没有观察记录。先记录具体事件，再生成成长小结。';
  const sorted = records.slice().sort((a, b) => a.date.localeCompare(b.date));
  const lines = [`${student.name}的成长记录`, `${sorted[0].date} 至 ${sorted[sorted.length - 1].date} · ${records.length}条记录`, '', '以下仅根据已保存的事件整理，供老师核对，不推断长期性格。'];
  CATEGORIES.forEach(cat => { const list = sorted.filter(r => r.category === cat); if (list.length) lines.push('', `【${cat}】`, ...list.map(r => `${dt.displayDate(r.date)}：${r.content}`)); });
  lines.push('', '老师可以结合实际观察补充沟通建议。'); return lines.join('\n');
}
module.exports = { KEY, CATEGORIES, id, initial, init, get, mutate, members, activeClass, setActiveClass, importStudents, addClass, saveBatch, undoBatch, saveTask, patchTask, removeTask, removeRecord, updateRecord, setSetting, reset, summary, validateTask };
