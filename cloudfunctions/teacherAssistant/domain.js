const dt = require('./shared/date');
const { text, parseJson, roster, validateDraft } = require('./shared/ai-core');
function fail(message) { throw new Error(message); }
function reminder(payload, now) {
  const taskId = text(payload.taskId, 100, '事项标识'), title = text(payload.title, 160, '事项标题');
  const minutes = Number(payload.remindMinutes);
  if (![0, 10, 30, 60, 1440].includes(minutes)) fail('提前提醒时间无效');
  const eventAt = dt.timestamp(payload.date, payload.time), dueAt = eventAt - minutes * 60000;
  if (!Number.isFinite(dueAt) || dueAt <= now || dueAt > now + 366 * dt.DAY) fail('提醒时间须在未来一年内');
  return { taskId, title, date: payload.date, time: payload.time, dueAt, remindMinutes: minutes, location: typeof payload.location === 'string' ? payload.location.slice(0, 100) : '' };
}
function canClaim(job, now) { return !!job && job.status === 'pending' && job.dueAt <= now; }
function buildMessage(job, env) {
  const fields = [env.SUBSCRIBE_TITLE_FIELD || 'thing1', env.SUBSCRIBE_TIME_FIELD || 'time2', env.SUBSCRIBE_LOCATION_FIELD || 'thing3'];
  if (!/^thing\d+$/.test(fields[0]) || !/^time\d+$/.test(fields[1]) || !/^thing\d+$/.test(fields[2]) || new Set(fields).size !== 3) fail('订阅模板字段映射无效');
  const short = value => Array.from(value).slice(0, 20).join('');
  return { touser: job._openid, templateId: env.SUBSCRIBE_TEMPLATE_ID, page: 'pages/today/index', miniprogramState: ['developer', 'trial', 'formal'].includes(env.MINIPROGRAM_STATE) ? env.MINIPROGRAM_STATE : 'developer', lang: 'zh_CN', data: { [fields[0]]: { value: short(job.title) }, [fields[1]]: { value: `${job.date} ${job.time}` }, [fields[2]]: { value: short(job.location || '请查看事项详情') } } };
}
module.exports = { text, parseJson, roster, validateDraft, reminder, canClaim, buildMessage };
