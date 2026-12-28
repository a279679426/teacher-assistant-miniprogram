const store = require('../../lib/store');
const navigation = require('../../lib/navigation');
Page({
  onShareAppMessage: navigation.shareHome,
  data: { name: '', roster: '', classes: [] },
  onShow() { this.refresh(); },
  refresh() { const s = store.get(); this.setData({ demo: s.demo, activeClassId: s.activeClassId, classes: s.classes.map(c => Object.assign({}, c, { count: s.students.filter(v => v.classId === c.id).length })) }); },
  input(e) { this.setData({ [e.currentTarget.dataset.field]: e.detail.value }); },
  activate(e) { store.setActiveClass(e.currentTarget.dataset.id); this.refresh(); wx.showToast({ title: '已切换班级' }); },
  save() {
    const run = () => { try { store.addClass(this.data.name, this.data.roster); this.setData({ name: '', roster: '' }); this.refresh(); wx.showToast({ title: '班级已建立' }); } catch (error) { wx.showModal({ title: '请检查名单', content: error.message, showCancel: false }); } };
    if (this.data.demo) wx.showModal({ title: '开始使用自己的班级', content: '建立后将移除虚构示例班级及示例记录，保留你填写的新班级和名单。', success: res => { if (res.confirm) run(); } });
    else run();
  }
});
