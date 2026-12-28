const store = require('../../lib/store');
const navigation = require('../../lib/navigation');
const dt = require('../../lib/date');
const api = require('../../lib/api');
const config = require('../../config');
const REMIND = [0, 10, 30, 60, 1440];
Page({
  onShareAppMessage: navigation.shareHome,
  data: { task: null, remindLabels: ['准时提醒', '提前10分钟', '提前30分钟', '提前1小时', '提前1天'], kindLabels: ['日程', '截止任务'], busy: false },
  onLoad(options) { this.taskId = options.id || ''; this.newDate = options.date; this.refresh(); },
  onShow() { api.refreshReminders().then(() => { if (!this.dirty) this.refresh(); }).catch(() => {}); },
  refresh() {
    const s = store.get();
    const task = this.taskId ? s.tasks.find(t => t.id === this.taskId) : { title: '', date: this.newDate || dt.dateKey(), time: '09:00', location: '', remindMinutes: 30, kind: 'event', status: 'pending', notification: 'local' };
    if (!task) { this.setData({ missing: true }); return; }
    const source = s.sources.find(r => r.id === task.sourceId);
    this.setData({ task, activeReminder: ['scheduled', 'scheduling', 'unknown'].includes(task.notification), reminderLabel: api.reminderLabels[task.notification] || api.reminderLabels.local, missing: false, sourceText: source && source.text || '', remindIndex: Math.max(0, REMIND.indexOf(Number(task.remindMinutes))), kindIndex: task.kind === 'deadline' ? 1 : 0, cloudReady: !!config.cloudEnv && !!config.subscribeTemplateId });
    wx.setNavigationBarTitle({ title: this.taskId ? '事项详情' : '新建事项' });
    this.dirty = false;
  },
  input(e) { this.dirty = true; this.setData({ [`task.${e.currentTarget.dataset.field}`]: e.detail.value }); },
  kind(e) { this.dirty = true; const n = Number(e.detail.value); this.setData({ kindIndex: n, 'task.kind': n ? 'deadline' : 'event' }); },
  remind(e) { this.dirty = true; const n = Number(e.detail.value); this.setData({ remindIndex: n, 'task.remindMinutes': REMIND[n] }); },
  async save() {
    if (this.data.busy) return;
    this.setData({ busy: true });
    try {
      const old = store.get().tasks.find(t => t.id === this.taskId);
      if (old && ['scheduled', 'scheduling', 'unknown'].includes(old.notification)) { await api.cancelReminder(old); store.patchTask(old.id, { notification: 'local' }); }
      this.taskId = store.saveTask(Object.assign({}, this.data.task, { notification: 'local' })); this.refresh();
      wx.showToast({ title: '已保存到本机' });
    } catch (error) { wx.showModal({ title: '保存未完成', content: error.message, showCancel: false }); }
    finally { this.setData({ busy: false }); }
  },
  subscribe() {
    if (!this.taskId) return wx.showToast({ title: '请先保存事项，再开启提醒', icon: 'none' });
    if (this.data.busy) return;
    const saved = store.get().tasks.find(t => t.id === this.taskId);
    if (JSON.stringify(saved) !== JSON.stringify(this.data.task)) return wx.showToast({ title: '请先保存修改后的事项', icon: 'none' });
    this.setData({ busy: true });
    api.requestReminder(saved).then(job => { store.patchTask(saved.id, { notification: 'scheduled', reminderJobId: job.id }); this.refresh(); wx.showToast({ title: '已排入微信提醒' }); }).catch(error => wx.showModal({ title: error.uncertain ? '提醒结果待核验' : '提醒未完成', content: error.message, showCancel: false })).finally(() => { this.refresh(); this.setData({ busy: false }); });
  },
  async cancel() { try { await api.cancelReminder(store.get().tasks.find(t => t.id === this.taskId)); store.patchTask(this.taskId, { notification: 'local' }); this.refresh(); } catch (error) { wx.showToast({ title: error.message, icon: 'none' }); } },
  async toggleDone() {
    try { const task = store.get().tasks.find(t => t.id === this.taskId); await api.cancelReminder(task); store.patchTask(task.id, { status: task.status === 'done' ? 'pending' : 'done', notification: 'local' }); this.refresh(); } catch (error) { wx.showToast({ title: error.message, icon: 'none' }); }
  },
  remove() { wx.showModal({ title: '删除这条事项？', content: '如果已设置微信提醒，将先取消提醒。', success: async res => { if (!res.confirm) return; try { const task = store.get().tasks.find(t => t.id === this.taskId); await api.cancelReminder(task); store.patchTask(task.id, { notification: 'local' }); store.removeTask(task.id); wx.navigateBack(); } catch (error) { wx.showToast({ title: error.message, icon: 'none' }); } } }); },
  async calendar() {
    const task = this.data.task;
    try {
      store.validateTask(task);
      if (!wx.addPhoneCalendar) throw new Error('当前设备不支持直接添加日历，请在真机微信中尝试');
      await wx.addPhoneCalendar({ title: task.title, startTime: Math.floor(dt.timestamp(task.date, task.time) / 1000), endTime: String(Math.floor(dt.timestamp(task.date, task.time) / 1000) + 1800), location: task.location, description: '来自拾光教师助手。后续修改不会自动同步，请在系统日历中调整。', alarm: true, alarmOffset: Number(task.remindMinutes) * 60 });
      wx.showModal({ title: '日历已添加', content: '请在手机日历核对时间和提醒。小程序后续修改或删除不会自动同步到系统日历。', showCancel: false });
    } catch (error) { wx.showModal({ title: '日历未添加', content: error.message || error.errMsg || '请检查系统日历权限，并在真机上重试', showCancel: false }); }
  }
});
