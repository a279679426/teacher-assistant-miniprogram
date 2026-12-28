const cloud = require('wx-server-sdk');
const crypto = require('node:crypto');
const domain = require('./domain');
const model = require('./model');
const ai = require('./ai');
const ocr = require('./ocr');
const config = require('./runtime-config').readConfig(process.env);
const dt = require('./shared/date');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database(), cmd = db.command;
const jobs = 'teacher_reminders', uploads = 'teacher_uploads', limits = 'teacher_limits';
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
async function getDocument(ref) {
  try { const result = await ref.get(); return result.data || null; }
  catch (error) { if (/not exist|not found|不存在/i.test(error.message || error.errMsg || '')) return null; throw error; }
}
async function rateLimit(openid, scope = 'model') {
  const now = Date.now(), day = dt.dateKey(now), key = hash(`${openid}:${day}:${scope}`);
  await db.runTransaction(async transaction => {
    const ref = transaction.collection(limits).doc(key), entry = await getDocument(ref);
    if (entry && (entry.count >= 100 || now - entry.lastAt < 2000)) throw new Error('本次整理过于频繁或已达今日试用上限，请稍后再试');
    await ref.set({ data: { _openid: openid, day, count: (entry && entry.count || 0) + 1, lastAt: now } });
  });
}
async function createUpload(openid, payload) {
  if (!config.OCR_API_URL || !config.OCR_API_TOKEN) throw new Error('PaddleOCR尚未配置，请先粘贴通知文字');
  const count = Number(payload.count); if (!Number.isInteger(count) || count !== 1) throw new Error('图片数量无效');
  const ticket = crypto.randomBytes(18).toString('hex'), prefix = `analysis/${hash(openid).slice(0, 24)}/${ticket}`;
  const paths = Array.from({ length: count }, (_, i) => `${prefix}-${i}.jpg`);
  await db.collection(uploads).doc(ticket).set({ data: { _openid: openid, paths, expiresAt: Date.now() + 10 * 60000, used: false } });
  return { ticket, paths };
}
async function recognize(openid, payload) {
  const fileIds = payload.fileIds;
  if (!Array.isArray(fileIds) || fileIds.length !== 1) throw new Error('每次请选择一张通知截图');
  let authorizedFiles = [];
  try {
    const ticket = domain.text(payload.ticket, 50, '图片上传凭证');
    await db.runTransaction(async transaction => {
      const ref = transaction.collection(uploads).doc(ticket), entry = await getDocument(ref);
      if (!entry || entry._openid !== openid || entry.used || entry.expiresAt < Date.now() || fileIds.length !== entry.paths.length) throw new Error('图片凭证无效或已过期，请重新识别');
      fileIds.forEach((id, i) => { if (typeof id !== 'string' || !id.startsWith('cloud://') || id.slice(id.indexOf('/', 8) + 1) !== entry.paths[i]) throw new Error('不能读取其他工作空间的图片'); });
      await ref.update({ data: { used: true } });
    });
    authorizedFiles = fileIds;
    await rateLimit(openid, 'ocr');
    let total = 0; const texts = [];
    for (const fileID of fileIds) {
      const result = await cloud.downloadFile({ fileID }), buffer = result.fileContent;
      if (!Buffer.isBuffer(buffer)) throw new Error('截图下载失败');
      total += buffer.length;
      if (buffer.length > 3 * 1024 * 1024 || total > 8 * 1024 * 1024) throw new Error('图片过大，请使用单张3MB以内、总计8MB以内的截图');
      const isPng = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), isJpeg = buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
      if (!isPng && !isJpeg) throw new Error('截图识别当前支持PNG或JPEG图片');
      const recognized = await ocr.recognize(buffer, config);
      if (recognized.text.trim()) texts.push(recognized.text.trim());
    }
    const text = texts.join('\n\n');
    if (!text) throw new Error('没有识别到文字，请换一张清晰截图');
    if (text.length > 4000) throw new Error('识别文字超过4000字，请裁切截图分次识别');
    return { text, engine: 'PaddleOCR' };
  } finally { if (authorizedFiles.length) await cloud.deleteFile({ fileList: authorizedFiles }).catch(() => {}); }
}
async function analyze(openid, payload) {
  await rateLimit(openid);
  return ai.analyze(payload, config, model);
}
async function summarize(openid, payload) {
  await rateLimit(openid);
  return ai.summarize(payload, config, model);
}
async function scheduleReminder(openid, payload) {
  if (!config.SUBSCRIBE_TEMPLATE_ID) throw new Error('云端订阅模板尚未配置');
  if (payload.templateId !== config.SUBSCRIBE_TEMPLATE_ID) throw new Error('前端与云端订阅模板不一致，请检查配置');
  const task = domain.reminder(payload, Date.now()), id = hash(`${openid}:${task.taskId}`);
  domain.buildMessage(Object.assign({ _openid: openid }, task), config);
  await db.runTransaction(async transaction => {
    const target = transaction.collection(jobs).doc(id), old = await getDocument(target);
    if (old && old.status === 'sending') throw new Error('该提醒正在发送中，请稍后查看结果');
    if (old && old.status === 'pending') throw new Error('该事项已有待发送提醒，请先取消旧提醒再设置');
    await target.set({ data: Object.assign({}, task, { _openid: openid, status: 'pending', createdAt: Date.now(), updatedAt: Date.now() }) });
  });
  return { id, dueAt: task.dueAt, status: 'pending' };
}
async function cancelReminder(openid, payload) {
  const taskId = domain.text(payload.taskId, 100, '事项标识'), id = hash(`${openid}:${taskId}`);
  return db.runTransaction(async transaction => {
    const ref = transaction.collection(jobs).doc(id), job = await getDocument(ref);
    if (!job) return { status: 'missing' };
    if (job._openid !== openid) throw new Error('无权操作该提醒');
    if (job.status === 'sending') throw new Error('该提醒正在发送中，暂时无法确认撤回，请稍后再试');
    if (job.status === 'pending') await ref.update({ data: { status: 'cancelled', updatedAt: Date.now() } });
    return { status: job.status === 'pending' ? 'cancelled' : job.status };
  });
}
async function reminderStatus(openid, payload) {
  const ids = Array.isArray(payload.taskIds) ? payload.taskIds.slice(0, 100) : [];
  const result = [];
  for (const taskId of ids) {
    const job = await getDocument(db.collection(jobs).doc(hash(`${openid}:${domain.text(taskId, 100, '事项标识')}`)));
    if (job && job._openid === openid) result.push({ taskId, status: job.status, errorCode: job.errorCode || '' });
    else result.push({ taskId, status: 'missing' });
  }
  return result;
}
async function dispatch() {
  if (!config.SUBSCRIBE_TEMPLATE_ID) return { processed: 0, configured: false };
  const now = Date.now();
  // 发送中进程若中断，结果未知，不盲目重发以免重复消耗授权、重复打扰。
  await db.collection(jobs).where({ status: 'sending', sendingAt: cmd.lt(now - 10 * 60000) }).update({ data: { status: 'unknown', updatedAt: now } });
  const list = await db.collection(jobs).where({ status: 'pending', dueAt: cmd.lte(now) }).limit(50).get();
  let processed = 0;
  for (const candidate of list.data) {
    const job = await db.runTransaction(async transaction => {
      const ref = transaction.collection(jobs).doc(candidate._id), current = await getDocument(ref);
      if (!domain.canClaim(current, Date.now())) return null;
      if (current.dueAt < Date.now() - 30 * 60000) { await ref.update({ data: { status: 'expired', updatedAt: Date.now() } }); return null; }
      await ref.update({ data: { status: 'sending', sendingAt: Date.now(), updatedAt: Date.now() } }); return current;
    });
    if (!job) continue;
    let outcome;
    try { const result = await cloud.openapi.subscribeMessage.send(domain.buildMessage(job, config)); if (result.errCode && result.errCode !== 0) throw result; outcome = { status: 'sent', sentAt: Date.now() }; }
    catch (error) { const code = error.errCode || error.errcode; outcome = { status: code ? 'failed' : 'unknown', errorCode: code ? String(code) : 'NETWORK_UNKNOWN' }; }
    // 外部发送与数据库不能形成一个原子事务。写回失败保留 sending，之后转 unknown，不重发。
    try { await db.collection(jobs).doc(candidate._id).update({ data: Object.assign(outcome, { updatedAt: Date.now() }) }); } catch (_) { console.error('reminder_status_write_failed', candidate._id); }
    processed++;
  }
  return { processed };
}
exports.main = async event => {
  try {
    const context = cloud.getWXContext(), openid = context.OPENID;
    if (event.Type === 'Timer' && !openid && event.TriggerName === 'teacher-reminder-minute') return { ok: true, data: await dispatch() };
    if (!openid) throw new Error('需要通过小程序登录身份调用');
    const payload = event.payload || {}, actions = { aiStatus: async () => ({ configured: !!config.AI_API_KEY, model: config.AI_MODEL || '' }), createUpload, recognize, analyze, summarize, scheduleReminder, cancelReminder, reminderStatus };
    if (!Object.prototype.hasOwnProperty.call(actions, event.action)) throw new Error('不支持的操作');
    return { ok: true, data: await actions[event.action](openid, payload) };
  } catch (error) {
    const message = error.message || '';
    // 不向客户端回传堆栈、服务商响应或密钥；非业务错误使用统一提示。
    return { ok: false, message: /[\u4e00-\u9fff]/.test(message) && message.length < 200 ? message : '云端服务暂时不可用，请检查部署、集合及配置后重试' };
  }
};
