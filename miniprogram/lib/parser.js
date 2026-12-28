const dt = require('./date');
function chineseNumber(text) {
  if (/^\d+$/.test(text)) return Number(text);
  const chars = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  if (text === '十') return 10;
  if (text.includes('十')) { const s = text.split('十'); return (chars[s[0]] || 1) * 10 + (chars[s[1]] || 0); }
  return chars[text];
}
function extractDate(text, now) {
  const today = dt.dateKey(now); let date = today; let explicit = false; let warning = '';
  const absolute = text.match(/(?:(20\d{2})[年\/-])?(\d{1,2})[月\/-](\d{1,2})(?:日|号)?/);
  if (absolute) {
    date = `${absolute[1] || dt.parts(now).year}-${dt.pad(absolute[2])}-${dt.pad(absolute[3])}`;
    explicit = true;
  } else if (/大后天/.test(text)) { date = dt.shiftDate(today, 3); explicit = true;
  } else if (/后天/.test(text)) { date = dt.shiftDate(today, 2); explicit = true;
  } else if (/明天|明日/.test(text)) { date = dt.shiftDate(today, 1); explicit = true;
  } else if (/昨天|昨日/.test(text)) { date = dt.shiftDate(today, -1); explicit = true;
  } else if (/今天|今日/.test(text)) { explicit = true;
  } else {
    const w = text.match(/(下下|下|本|这)?(?:周|星期)([一二三四五六日天])/);
    if (w) {
      const day = '日一二三四五六'.indexOf(w[2] === '天' ? '日' : w[2]);
      const current = dt.parts(now).weekday || 7;
      let offset = (day || 7) - current;
      if (w[1] === '下') offset += 7;
      else if (w[1] === '下下') offset += 14;
      else if (!w[1] && offset < 0) offset += 7;
      date = dt.shiftDate(today, offset); explicit = true;
    }
  }
  if (!Number.isFinite(dt.timestamp(date, '12:00'))) { date = today; warning = '日期无法确定，请重新选择'; explicit = false; }
  return { date, explicit, warning };
}
function extractTime(text) {
  const colon = text.match(/(?:上午|下午|晚上|中午|早上|傍晚)?\s*(\d{1,2})[:：](\d{2})/);
  const cn = text.match(/(凌晨|上午|下午|晚上|中午|早上|傍晚)?\s*([零一二两三四五六七八九十\d]{1,3})[点时](?:([零一二两三四五六七八九十\d]{1,3})分?|([半]))?/);
  let hour, minute, match;
  if (colon) { match = colon; hour = Number(colon[1]); minute = Number(colon[2]); }
  else if (cn) { match = cn; hour = chineseNumber(cn[2]); minute = cn[4] ? 30 : (cn[3] ? chineseNumber(cn[3]) : 0); }
  else return { time: '09:00', explicit: false };
  const period = match[0];
  if (/下午|晚上|傍晚|中午/.test(period) && hour < 12 && !(period.includes('中午') && hour < 11)) hour += 12;
  if (/凌晨/.test(period) && hour === 12) hour = 0;
  if (!(hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59)) return { time: '09:00', explicit: false };
  return { time: `${dt.pad(hour)}:${dt.pad(minute)}`, explicit: true };
}
function mentions(text, students) {
  const nums = new Set();
  const pattern = /(?:\d{1,3}\s*(?:号)?\s*[、，,和及]\s*)*\d{1,3}\s*号/g;
  for (const match of text.match(pattern) || []) for (const n of match.match(/\d+/g) || []) nums.add(Number(n));
  return students.filter(s => nums.has(Number(s.number)) || (s.name && text.includes(s.name)));
}
function category(text) {
  if (/运动|体育|接力|跑步|比赛/.test(text)) return '体育活动';
  if (/帮助|安慰|合作|同学|队友/.test(text)) return '同伴合作';
  if (/劳动|打扫|值日|整理教室/.test(text)) return '劳动实践';
  if (/画画|绘画|美术|唱歌|音乐|舞蹈/.test(text)) return '艺术表达';
  if (/作业|学习|考试|发言|课堂|朗读/.test(text)) return '学习表现';
  return '日常观察';
}
function parse(text, students, now) {
  const base = now === undefined ? Date.now() : now;
  const tasks = [], records = [], warnings = [];
  const sentences = text.trim().split(/[。；;\n]+/).map(s => s.trim()).filter(Boolean);
  for (const sentence of sentences) {
    const found = mentions(sentence, students);
    const taskLike = /提醒|记得|开.{0,12}会|会议|例会|提交|上交|交材料|截止|通知|前交|前完成|前报|家长会/.test(sentence);
    const dates = extractDate(sentence, base);
    if (taskLike) {
      const time = extractTime(sentence);
      const warning = [dates.warning, !dates.explicit ? '未写明日期，请核对' : '', !time.explicit ? '未写明时刻，暂填09:00，请核对' : ''].filter(Boolean).join('；');
      tasks.push({ title: sentence.slice(0, 160), date: dates.date, time: time.time, kind: /截止|前|提交|上交/.test(sentence) ? 'deadline' : 'event', location: '', remindMinutes: 30, studentIds: found.map(s => s.id), warning });
    }
    if (found.length && (!taskLike || /今天|昨天|表现|作业|发言|参加|帮助|进步/.test(sentence))) {
      if (found.length === 1) {
        records.push({ content: sentence, studentIds: [found[0].id], date: dates.date, category: category(sentence), warning: '' });
        continue;
      }
      // 将有明确对象的子句与后续对象不明的子句分开，防止把某一人的表现分给全体。
      let chunks = sentence.split(/[，,]/), buffer = '', currentIds = [], currentDate = dates.date;
      for (let i = 0; i < chunks.length; i++) {
        let chunk = (buffer + chunks[i]).trim();
        const members = mentions(chunk, students);
        if (/^(?:今天|今日|昨天)?\s*\d{1,3}\s*号?(?:\s*[、，,和及]\s*\d{1,3}\s*号?)*\s*$/.test(chunk) && i < chunks.length - 1) { buffer = chunk + '，'; continue; }
        buffer = '';
        if (members.length) {
          currentIds = members.map(s => s.id); currentDate = extractDate(chunk, base).date;
          records.push({ content: chunk, studentIds: currentIds.slice(), date: currentDate, category: category(chunk), warning: '' });
        } else if (chunk && currentIds.length) {
          records.push({ content: chunk, studentIds: currentIds.length === 1 ? currentIds.slice() : [], date: currentDate, category: category(chunk), warning: currentIds.length > 1 ? '这句话对应哪些学生？请点选后保存' : '' });
        }
      }
    } else if (!taskLike) {
      records.push({ content: sentence, studentIds: [], date: dates.date, category: category(sentence), warning: '请为这条观察选择学生' });
    }
  }
  if (!tasks.length && !records.length) warnings.push('没有找到可以整理的内容，请补充文字。');
  return { tasks, records, warnings, engine: 'local', engineLabel: '本地规则整理' };
}
module.exports = { parse, extractDate, extractTime, mentions, category };
