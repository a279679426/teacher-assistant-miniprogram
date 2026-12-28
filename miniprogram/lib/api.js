const config = require('../config');
const dt = require('./date');
const directAI = require('./direct-ai');
const AI_ACTIONS = ['analyze', 'summarize', 'recognize'];
function usesLocalAI() {
  if (config.cloudEnv || !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(config.localApiUrl || '')) return false;
  const device = wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync ? wx.getSystemInfoSync() : {};
  return device.platform === 'devtools';
}
function usesDirectAI() { return directAI.usesDirectAI(); }
function hasAI() { return !!config.cloudEnv || usesDirectAI() || usesLocalAI(); }
function hasOCR() { return !!config.cloudEnv || usesLocalAI(); }
function requestLocal(url, method, data) {
  return new Promise((resolve, reject) => wx.request({ url: config.localApiUrl + url, method, data, timeout: 60000, header: { 'content-type': 'application/json' }, success: response => {
    const result = response.data;
    if (!result || !result.ok) return reject(new Error(result && result.message || '本机AI服务暂时不可用'));
    resolve(result.data);
  }, fail: () => reject(new Error('无法连接本机AI服务，请在项目目录运行 npm run dev 后重试；原文已保留')) }));
}
async function aiStatus() {
  if (usesDirectAI()) return { configured: true, model: config.testAI.model, mode: 'direct-test' };
  if (usesLocalAI()) return requestLocal('/health', 'GET');
  if (config.cloudEnv) return call('aiStatus', {});
  return { configured: false, model: '' };
}
async function call(action, payload) {
  if (['analyze', 'summarize'].includes(action) && usesDirectAI()) return directAI.call(action, payload);
  if (AI_ACTIONS.includes(action) && usesLocalAI()) return requestLocal('/api', 'POST', { action, payload });
  if (!config.cloudEnv || !wx.cloud) throw new Error('还未连接云开发，请先在配置中填写环境ID并部署云函数');
  let response;
  try { response = await wx.cloud.callFunction({ name: config.cloudFunction, data: { action, payload } }); }
  catch (_) { const error = new Error('云端请求结果未确认，请稍后核对状态后再操作'); error.uncertain = true; throw error; }
  const result = response.result;
  if (!result || !result.ok) throw new Error(result && result.message || '云端暂时不可用，请稍后再试');
  return result.data;
}
async function analyze(text, students, photos) {
  if (!hasAI()) throw new Error('AI尚未连接。开发者工具请启动本机服务；手机体验版可配置临时直连或部署云函数。原文已保留');
  // 仅发送文字与学生编号。成长录照片不参与模型请求。名单姓名尽量替换为学号。
  let masked = text;
  students.slice().sort((a, b) => b.name.length - a.name.length).forEach(s => { masked = masked.split(s.name).join(`${s.number}号`); });
  return call('analyze', { text: masked, students: students.map(s => ({ id: s.id, number: s.number })), today: dt.dateKey() });
}
async function recognizeImages(images, onProgress = () => {}) {
  if (!Array.isArray(images) || images.length !== 1) throw new Error('每次请选择一张通知截图');
  if (!hasOCR()) throw new Error('手机端尚未连接PaddleOCR。可先用手机识图提字，再粘贴文字进行AI整理');
  if (usesLocalAI()) {
    onProgress('upload');
    const imageBase64 = wx.getFileSystemManager().readFileSync(images[0].path, 'base64');
    onProgress('recognize');
    return call('recognize', { imageBase64 });
  }
  const uploaded = [];
  try {
    onProgress('upload');
    const upload = await call('createUpload', { count: images.length });
    for (let i = 0; i < images.length; i++) {
      const result = await wx.cloud.uploadFile({ cloudPath: upload.paths[i], filePath: images[i].path });
      uploaded.push(result.fileID);
    }
    onProgress('recognize');
    return await call('recognize', { fileIds: uploaded, ticket: upload.ticket });
  } finally {
    if (uploaded.length) { onProgress('cleanup'); await wx.cloud.deleteFile({ fileList: uploaded }).catch(() => {}); }
  }
}
async function cancelReminder(task) {
  if (task && ['scheduled', 'scheduling', 'unknown'].includes(task.notification)) await call('cancelReminder', { taskId: task.id });
}
function requestReminder(task) {
  if (!config.cloudEnv || !config.subscribeTemplateId) return Promise.reject(new Error('尚未配置云开发和订阅消息模板，当前不会发送微信提醒'));
  if (dt.timestamp(task.date, task.time) - task.remindMinutes * 60000 <= Date.now()) return Promise.reject(new Error('提醒时刻已经过去，请调整事项时间或提前量'));
  // 必须在用户点击事件中直接调用授权 API，不在它之前等待其他网络操作。
  return new Promise((resolve, reject) => wx.requestSubscribeMessage({
    tmplIds: [config.subscribeTemplateId],
    success: result => {
      if (result[config.subscribeTemplateId] !== 'accept') return reject(new Error('本次没有获得订阅授权，事项仍保存在本机'));
      const store = require('./store');
      try { store.patchTask(task.id, { notification: 'scheduling' }); } catch (error) { reject(error); return; }
      call('scheduleReminder', { templateId: config.subscribeTemplateId, taskId: task.id, title: task.title, date: task.date, time: task.time, remindMinutes: task.remindMinutes, location: task.location || '' }).then(resolve, error => {
        try { store.patchTask(task.id, { notification: error.uncertain ? 'unknown' : 'local' }); } catch (_) {}
        reject(error);
      });
    },
    fail: () => reject(new Error('订阅授权未完成，请在手机微信中重试'))
  }));
}
function persistMedia(file) {
  const fs = wx.getFileSystemManager();
  const extension = file.tempFilePath.split('.').pop().split('?')[0];
  const ext = /^[a-zA-Z0-9]{1,5}$/.test(extension) ? extension : 'jpg';
  const path = `${wx.env.USER_DATA_PATH}/media-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  return new Promise((resolve, reject) => fs.copyFile({ srcPath: file.tempFilePath, destPath: path, success: () => resolve({ path, type: file.fileType || 'image' }), fail: () => reject(new Error('附件保存失败，可能是本机存储空间不足')) }));
}
async function refreshReminders() {
  const store = require('./store');
  const tasks = store.get().tasks.filter(t => ['scheduled', 'scheduling', 'unknown'].includes(t.notification));
  if (!tasks.length || !config.cloudEnv) return;
  const statuses = await call('reminderStatus', { taskIds: tasks.map(t => t.id) });
  const map = { pending: 'scheduled', sending: 'scheduled', sent: 'sent', failed: 'failed', unknown: 'unknown', expired: 'expired', cancelled: 'local', missing: 'local' };
  statuses.forEach(result => { if (map[result.status]) store.patchTask(result.taskId, { notification: map[result.status] }); });
}
const reminderLabels = { local: '未开启消息提醒', scheduling: '排期结果待核验', scheduled: '已排入微信提醒', sent: '微信已接受发送', failed: '发送失败，请重新设置', unknown: '提醒结果待核验', expired: '提醒已过期，未发送' };
module.exports = { call, analyze, recognizeImages, cancelReminder, requestReminder, persistMedia, refreshReminders, reminderLabels, usesLocalAI, usesDirectAI, hasAI, hasOCR, aiStatus };
