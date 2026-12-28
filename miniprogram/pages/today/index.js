const store = require('../../lib/store');
const dt = require('../../lib/date');
const api = require('../../lib/api');
const navigation = require('../../lib/navigation');
Page({
  onShareAppMessage: navigation.shareHome,
  data: { selectedDate: '', tasks: [], week: [], hints: [], classes: [] },
  onShow() { this.refresh(); api.refreshReminders().then(() => this.refresh()).catch(() => {}); },
  refresh() {
    try {
      const s = store.get(), cls = store.activeClass(s), date = this.data.selectedDate || dt.dateKey();
      const all = s.tasks.filter(t => t.classId === s.activeClassId);
      const tasks = all.filter(t => t.date === date).sort((a, b) => a.time.localeCompare(b.time)).map(t => Object.assign({}, t, { done: t.status === 'done', typeLabel: t.kind === 'deadline' ? '截止任务' : '日程', reminderLabel: api.reminderLabels[t.notification] || api.reminderLabels.local }));
      const hints = store.members(s).map(student => {
        const last = s.records.filter(r => r.studentId === student.id).map(r => r.date).sort().pop();
        return Object.assign({}, student, { initial: student.name.slice(-2), last: last || '', days: last ? Math.floor((dt.timestamp(dt.dateKey(), '12:00') - dt.timestamp(last, '12:00')) / dt.DAY) : 999 });
      }).sort((a, b) => b.days - a.days).slice(0, 3);
      const p = dt.parts();
      this.setData({ demo: s.demo, cls, classes: s.classes, classIndex: Math.max(0, s.classes.findIndex(c => c.id === s.activeClassId)), selectedDate: date, today: dt.dateKey(), dateLabel: `${p.month}月${p.day}日 · 星期${'日一二三四五六'[p.weekday]}`, week: dt.week(dt.timestamp(date, '12:00')).map(day => Object.assign({}, day, { today: day.key === dt.dateKey() })), tasks, pending: all.filter(t => t.status !== 'done').length, recordCount: s.records.filter(r => r.classId === s.activeClassId && r.date === dt.dateKey()).length, hints, showHints: s.settings.observationHints, overdue: all.filter(t => t.date < dt.dateKey() && t.status !== 'done').length });
    } catch (error) { wx.showModal({ title: '资料读取失败', content: error.message, showCancel: false }); }
  },
  pickDate(e) { this.setData({ selectedDate: e.currentTarget.dataset.date }); this.refresh(); },
  changeDate(e) { this.setData({ selectedDate: e.detail.value }); this.refresh(); },
  changeWeek(e) { this.setData({ selectedDate: dt.shiftDate(this.data.selectedDate, Number(e.currentTarget.dataset.days)) }); this.refresh(); },
  backToday() { this.setData({ selectedDate: dt.dateKey() }); this.refresh(); },
  pickClass(e) { store.setActiveClass(this.data.classes[Number(e.detail.value)].id); this.refresh(); },
  compose() { wx.switchTab({ url: '/pages/compose/index' }); },
  newTask() { wx.navigateTo({ url: `/pages/task/index?date=${this.data.selectedDate}` }); },
  openTask(e) { wx.navigateTo({ url: `/pages/task/index?id=${e.currentTarget.dataset.id}` }); },
  openStudent(e) { wx.navigateTo({ url: `/pages/student/index?id=${e.currentTarget.dataset.id}` }); },
  classes() { wx.navigateTo({ url: '/pages/classes/index' }); },
  async toggleTask(e) {
    const task = store.get().tasks.find(t => t.id === e.currentTarget.dataset.id);
    if (!task) return;
    try { await api.cancelReminder(task); store.patchTask(task.id, { status: task.status === 'done' ? 'pending' : 'done', notification: 'local' }); this.refresh(); }
    catch (error) { wx.showToast({ title: error.message, icon: 'none' }); }
  },
  showOverdue() {
    const s = store.get(), task = s.tasks.filter(t => t.classId === s.activeClassId && t.date < dt.dateKey() && t.status !== 'done').sort((a, b) => a.date.localeCompare(b.date))[0];
    if (task) wx.navigateTo({ url: `/pages/task/index?id=${task.id}` });
  }
});
