const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { mockWx, loadPage } = require('./helpers');
const store = require('../miniprogram/lib/store');
const config = require('../miniprogram/config');
const api = require('../miniprogram/lib/api');
const dt = require('../miniprogram/lib/date');
beforeEach(() => {
  mockWx(); store.init();
  wx.showModal = options => { if (options.success) options.success({ confirm: true }); return Promise.resolve({ confirm: true }); };
  // 交互/存储测试使用固定后端草稿；语义效果由真实模型回归样例单独验证。
  wx.request = options => {
    if (options.method === 'GET') return options.success({ statusCode: 200, data: { ok: true, data: { configured: true, model: 'agnes-3.0-flash' } } });
    const payload = options.data.payload, roster = payload.students || [];
    const ids = roster.filter(s => [5, 10].includes(s.number)).map(s => s.id), eleven = roster.find(s => s.number === 11);
    const result = { tasks: [{ title: '班主任会', date: dt.shiftDate(dt.dateKey(), 1), time: '15:00', kind: 'event', remindMinutes: 30, studentIds: [], warning: '' }], records: [{ content: '5号、10号作业优秀', date: dt.dateKey(), category: '学习表现', studentIds: ids, warning: '' }], warnings: [], engine: 'ai', engineLabel: 'agnes-3.0-flash · 语义整理' };
    if (eleven) result.records.push({ content: '11号发言两次', date: dt.dateKey(), category: '学习表现', studentIds: [eleven.id], warning: '' });
    options.success({ statusCode: 200, data: { ok: true, data: result } });
  };
});
test('随手记页面：输入→整理→核对→保存→学生时间线→撤销', async () => {
  const page = loadPage('compose'); page.onLoad(); page.onShow();
  page.input({ detail: { value: '明天下午三点开班主任会。今天5号、10号作业优秀。11号发言两次。' } });
  await page.analyze(); assert.equal(page.data.draft.tasks.length, 1); assert.equal(page.data.draft.records.length, 2);
  page.save(); assert.equal(page.data.saved.recordCount, 3); assert.equal(page.data.saved.taskCount, 1);
  const student = loadPage('student'); student.onLoad({ id: 'demo_s11' }); student.onShow();
  assert.ok(student.data.records.some(r => r.content === '11号发言两次')); student.summarize(); assert.match(student.data.summaryText, /发言两次/);
  page.undo(); assert.equal(page.data.saved, null); assert.equal(store.get().records.length, 4);
});
test('切换班级后丢弃上一班级的整理结果与草稿，避免跨班归档', async () => {
  store.addClass('一班', '5 小林');
  const page = loadPage('compose'); page.onLoad(); page.onShow(); page.input({ detail: { value: '今天5号作业优秀' } }); await page.analyze();
  store.addClass('二班', '5 小陈'); page.onShow(); assert.equal(page.data.draft, null); assert.equal(page.data.text, '');
});
test('事项页面编辑并完成任务；缺少配置不会声称提醒开启', async () => {
  const page = loadPage('task'); page.onLoad({ id: 'demo_t1' }); page.input({ currentTarget: { dataset: { field: 'title' } }, detail: { value: '新的家长会提纲' } });
  await page.save(); assert.equal(store.get().tasks.find(t => t.id === 'demo_t1').title, '新的家长会提纲');
  await assert.rejects(api.requestReminder(page.data.task), /尚未配置/);
  await page.toggleDone(); assert.equal(store.get().tasks.find(t => t.id === 'demo_t1').status, 'done');
});
test('提醒必须由点击同步发起授权，服务端确认排期后才视为开启', async () => {
  const savedEnv = config.cloudEnv, savedTemplate = config.subscribeTemplateId;
  config.cloudEnv = 'test-env'; config.subscribeTemplateId = 'template';
  let requested = false;
  wx.requestSubscribeMessage = options => { requested = true; options.success({ template: 'accept' }); };
  wx.cloud = { callFunction: async options => { assert.equal(options.data.action, 'scheduleReminder'); return { result: { ok: true, data: { id: 'job' } } }; } };
  try {
    const id = store.saveTask({ title: '明日会议', date: dt.shiftDate(dt.dateKey(), 1), time: '15:00', remindMinutes: 30 });
    const promise = api.requestReminder(store.get().tasks.find(t => t.id === id));
    assert.equal(requested, true); assert.equal((await promise).id, 'job');
  } finally { config.cloudEnv = savedEnv; config.subscribeTemplateId = savedTemplate; }
});
test('排期请求断网时保留待核验状态，避免误报提醒未开启和删除旧排期', async () => {
  const savedEnv = config.cloudEnv, savedTemplate = config.subscribeTemplateId;
  config.cloudEnv = 'test-env'; config.subscribeTemplateId = 'template';
  wx.requestSubscribeMessage = options => options.success({ template: 'accept' });
  wx.cloud = { callFunction: async () => { throw new Error('timeout'); } };
  try {
    const id = store.saveTask({ title: '明日会议', date: dt.shiftDate(dt.dateKey(), 1), time: '15:00', remindMinutes: 30 });
    await assert.rejects(api.requestReminder(store.get().tasks.find(t => t.id === id)), /未确认/);
    assert.equal(store.get().tasks.find(t => t.id === id).notification, 'unknown');
    await assert.rejects(api.cancelReminder(store.get().tasks.find(t => t.id === id)), /未确认/);
  } finally { config.cloudEnv = savedEnv; config.subscribeTemplateId = savedTemplate; }
});
test('未开通云开发时默认调用本机AI，照片不上传且false也不能切回规则', async () => {
  let uploaded = false; wx.cloud = { uploadFile: async () => { uploaded = true; } };
  const result = await api.analyze('今天5号作业优秀', store.members(store.get()), [{ path: '/mock/photo.jpg', type: 'image' }], false);
  assert.equal(result.engine, 'ai'); assert.equal(uploaded, false);
});
test('云端文字整理不上传成长照片，名字尽量替换为学号', async () => {
  const savedEnv = config.cloudEnv; config.cloudEnv = 'test-env'; let payload;
  wx.cloud = { uploadFile: async () => { throw new Error('不应上传成长照片'); }, callFunction: async options => { payload = options.data.payload; return { result: { ok: true, data: { tasks: [], records: [] } } }; } };
  try {
    await api.analyze('小林今天发言', [{ id: 's1', number: 5, name: '小林' }], [{ path: '/growth.jpg', type: 'image' }], true);
    assert.equal(payload.text, '5号今天发言'); assert.equal(payload.fileIds, undefined); assert.equal(payload.students[0].name, undefined);
  } finally { config.cloudEnv = savedEnv; }
});
test('截图识别失败时前端仍删除临时上传', async () => {
  const savedEnv = config.cloudEnv; config.cloudEnv = 'test-env'; const deleted = [];
  wx.cloud = { callFunction: async options => options.data.action === 'createUpload' ? { result: { ok: true, data: { ticket: 't', paths: ['analysis/test.jpg'] } } } : { result: { ok: false, message: 'OCR暂时不可用' } }, uploadFile: async () => ({ fileID: 'cloud://env/analysis/test.jpg' }), deleteFile: async ({ fileList }) => { deleted.push(...fileList); } };
  try {
    await assert.rejects(api.recognizeImages([{ path: '/notice.jpg' }]), /OCR暂时不可用/);
    assert.deepEqual(deleted, ['cloud://env/analysis/test.jpg']);
  } finally { config.cloudEnv = savedEnv; }
});
test('通知截图识别回填为可编辑文字，模型失败不丢失已提取原文', async () => {
  const oldRecognize = api.recognizeImages, oldAnalyze = api.analyze;
  const page = loadPage('compose'); page.onLoad(); page.onShow(); page.setData({ aiReady: true, text: '原有观察' });
  wx.showModal = async options => { if (options.success) options.success({ confirm: true }); return { confirm: true }; };
  wx.chooseMedia = async () => ({ tempFiles: [{ tempFilePath: '/notice.png', size: 1024 }] });
  api.recognizeImages = async () => ({ text: '明天下午三点开会' });
  try {
    await page.recognizeScreenshot(); assert.equal(page.data.text, '原有观察\n\n明天下午三点开会'); assert.equal(page.data.attachments.length, 0); assert.equal(page.data.busy, false);
    api.analyze = async () => { throw new Error('模型暂时不可用'); };
    await page.analyze();
    assert.equal(page.data.text, '原有观察\n\n明天下午三点开会'); assert.equal(page.data.draft, null);
  } finally { api.recognizeImages = oldRecognize; api.analyze = oldAnalyze; }
});
test('识别阶段跟随实际请求切换，结束后退出等待状态', async () => {
  const oldRecognize = api.recognizeImages;
  const page = loadPage('compose'); page.onLoad(); page.onShow(); page.setData({ aiReady: true });
  wx.showModal = async () => ({ confirm: true }); wx.chooseMedia = async () => ({ tempFiles: [{ tempFilePath: '/notice.png', size: 1024 }] });
  let release;
  api.recognizeImages = async (images, progress) => { progress('recognize'); await new Promise(resolve => { release = resolve; }); progress('cleanup'); return { text: '明天开会' }; };
  try {
    const pending = page.recognizeScreenshot(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(page.data.busy, true); assert.equal(page.data.processingStage, 'recognize');
    page.input({ detail: { value: '处理中不应修改输入' } }); assert.equal(page.data.text, '');
    release(); await pending; assert.equal(page.data.processingStage, ''); assert.equal(page.data.busy, false); assert.equal(page.data.text, '明天开会');
  } finally { api.recognizeImages = oldRecognize; }
});
test('AI请求失败时停止动画并保留原文，可重新发起整理', async () => {
  const oldAnalyze = api.analyze;
  const page = loadPage('compose'); page.onLoad(); page.onShow(); page.setData({ text: '今天5号作业优秀' });
  wx.showModal = async () => ({ confirm: true }); let fail;
  api.analyze = () => new Promise((resolve, reject) => { fail = reject; });
  try {
    const pending = page.analyze(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(page.data.processingStage, 'analyze'); assert.equal(page.data.busy, true);
    fail(new Error('请求超时')); await pending;
    assert.equal(page.data.processingStage, ''); assert.equal(page.data.busy, false); assert.equal(page.data.text, '今天5号作业优秀');
  } finally { api.analyze = oldAnalyze; }
});
test('识别过程中切换班级时不将旧班截图文字写入新班级', async () => {
  const oldRecognize = api.recognizeImages;
  const page = loadPage('compose'); page.onLoad(); page.onShow(); page.setData({ aiReady: true, text: '旧班观察' });
  wx.showModal = async () => ({ confirm: true }); wx.chooseMedia = async () => ({ tempFiles: [{ tempFilePath: '/notice.png', size: 1024 }] });
  api.recognizeImages = async () => { store.addClass('新班', '1 小陈'); page.onShow(); return { text: '旧班通知' }; };
  try { await page.recognizeScreenshot(); assert.equal(page.data.text, ''); assert.equal(page.data.busy, false); }
  finally { api.recognizeImages = oldRecognize; }
});
test('查看照片或PDF后返回时保留已核对的小结，记录变化时使其失效', () => {
  const page = loadPage('student'); page.onLoad({ id: 'demo_s11' }); page.onShow(); page.summarize();
  const text = page.data.summaryText; page.onShow(); assert.equal(page.data.summaryText, text);
  store.updateRecord('demo_r1', { content: '老师核对后的新观察', category: '学习表现' }); page.onShow(); assert.equal(page.data.summaryText, '');
});
test('日程支持查看当前周之外的事项，日期跳转后仍可回到今天', () => {
  const date = dt.shiftDate(dt.dateKey(), 21);
  const id = store.saveTask({ title: '三周后的活动', date, time: '14:00', remindMinutes: 30 });
  const page = loadPage('today'); page.refresh(); page.changeDate({ detail: { value: date } });
  assert.ok(page.data.tasks.some(t => t.id === id)); assert.ok(page.data.week.some(day => day.key === date));
  page.changeWeek({ currentTarget: { dataset: { days: 7 } } }); assert.equal(page.data.selectedDate, dt.shiftDate(date, 7));
  page.backToday(); assert.equal(page.data.selectedDate, dt.dateKey());
});
test('日历调用采用北京时间Unix秒和秒单位提前量', async () => {
  const page = loadPage('task'); page.onLoad({ id: 'demo_t1' }); let options;
  wx.addPhoneCalendar = async value => { options = value; };
  await page.calendar();
  assert.equal(options.startTime, Math.floor(dt.timestamp(page.data.task.date, page.data.task.time) / 1000));
  assert.equal(options.alarmOffset, 1800); assert.equal(typeof options.endTime, 'string');
});
