const store = require('../../lib/store');
const navigation = require('../../lib/navigation');
const dt = require('../../lib/date');
const api = require('../../lib/api');
const { exportGrowth } = require('../../lib/export');
Page({
  onShareAppMessage: navigation.shareHome,
  data: { records: [], period: 'all', summaryText: '', busy: false, processingStage: '', query: '' },
  onLoad(options) { this.studentId = options.id; },
  onShow() { this.refresh(); },
  refresh() {
    const s = store.get(), student = s.students.find(v => v.id === this.studentId);
    if (!student) { this.setData({ missing: true }); return; }
    let records = s.records.filter(r => r.studentId === student.id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    if (this.data.period !== 'all') { const from = dt.shiftDate(dt.dateKey(), -(Number(this.data.period) - 1)); records = records.filter(r => r.date >= from && r.date <= dt.dateKey()); }
    if (this.data.query.trim()) records = records.filter(r => r.content.includes(this.data.query.trim()) || r.category.includes(this.data.query.trim()));
    const fingerprint = JSON.stringify(records);
    const changed = this.recordsFingerprint !== fingerprint;
    this.recordsFingerprint = fingerprint;
    this.setData({ student, cls: s.classes.find(c => c.id === student.classId), initial: student.name.slice(-2), records, missing: false, aiReady: api.hasAI(), summaryText: changed ? '' : this.data.summaryText, demo: s.demo });
    wx.setNavigationBarTitle({ title: `${student.name}的成长记录` });
  },
  filter(e) { this.setData({ period: e.currentTarget.dataset.period }); this.refresh(); },
  search(e) { this.setData({ query: e.detail.value }); this.refresh(); },
  record() { store.setActiveClass(this.data.student.classId); wx.setStorageSync('teacher-assistant.prefill', `今天${this.data.student.number}号`); wx.switchTab({ url: '/pages/compose/index' }); },
  preview(e) { wx.previewImage({ current: e.currentTarget.dataset.path, urls: this.data.records.find(r => r.id === e.currentTarget.dataset.id).attachments.map(a => a.path) }); },
  source(e) { const s = store.get(), r = s.records.find(v => v.id === e.currentTarget.dataset.id), source = r && s.sources.find(v => v.id === r.sourceId); wx.showModal({ title: '老师当时写下的原话', content: source && source.text || '这是一条虚构示例记录，没有额外来源。', showCancel: false }); },
  edit(e) { const record = this.data.records.find(r => r.id === e.currentTarget.dataset.id); wx.showModal({ title: '修改这条观察', editable: true, content: record.content, placeholderText: '写下具体事件', success: res => { if (res.confirm) { try { store.updateRecord(record.id, { content: res.content, category: record.category }); this.refresh(); } catch (error) { wx.showToast({ title: error.message, icon: 'none' }); } } } }); },
  remove(e) { wx.showModal({ title: '删除这条记录？', content: '只删除当前学生的这条观察，不会影响其他学生的记录。', success: res => { if (res.confirm) { store.removeRecord(e.currentTarget.dataset.id); this.refresh(); } } }); },
  summarize() { this.setData({ summaryText: store.summary(this.data.student, this.data.records), summaryMode: '按事实整理 · 请核对' }); },
  async summarizeAI() {
    if (this.data.busy || !this.data.records.length) return;
    const permission = await wx.showModal({ title: '生成AI总结草稿', content: '当前筛选范围内的观察文字将发送到云端模型，不上传照片。生成后仍需逐条核对，不能据此给学生贴标签。' });
    if (!permission.confirm || this.data.busy) return;
    const fingerprint = this.recordsFingerprint;
    this.setData({ busy: true, processingStage: 'summary' });
    try {
      const result = await api.call('summarize', { records: this.data.records.map(r => ({ id: r.id, date: r.date, category: r.category, content: r.content.split(this.data.student.name).join('该生') })) });
      if (this.recordsFingerprint !== fingerprint) throw new Error('记录范围已变化，请按当前记录重新生成小结');
      this.setData({ summaryText: result.text, summaryMode: 'AI 总结草稿 · 请核对原始记录' });
    } catch (error) { wx.showModal({ title: '生成未完成', content: error.message, showCancel: false }); }
    finally { this.setData({ busy: false, processingStage: '' }); }
  },
  editSummary(e) { this.setData({ summaryText: e.detail.value }); },
  copySummary() { wx.setClipboardData({ data: this.data.summaryText }); },
  exportPdf() {
    if (!this.data.summaryText.trim()) return wx.showToast({ title: '请先生成或填写成长小结', icon: 'none' });
    wx.showModal({ title: '导出成长录 PDF', content: '将导出当前小结及当前筛选记录关联的照片。请先核对内容，并确认其中没有不适合分享的私人观察和其他学生信息。资料在本机生成。', success: async res => {
      if (!res.confirm) return; this.setData({ busy: true }); wx.showLoading({ title: '正在排版成长录', mask: true });
      try { const path = await exportGrowth(this, this.data.student, this.data.summaryText, this.data.records); this.setData({ pdfPath: path }); await wx.openDocument({ filePath: path, fileType: 'pdf', showMenu: true }); }
      catch (error) { wx.showModal({ title: '导出未完成', content: error.message || error.errMsg || '请在真机微信中重试', showCancel: false }); }
      finally { wx.hideLoading(); this.setData({ busy: false }); }
    } });
  }
});
