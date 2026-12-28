const store = require('../../lib/store');
const navigation = require('../../lib/navigation');
Page({
  onShareAppMessage: navigation.shareHome,
  data: { query: '', students: [], filter: 'all' },
  onShow() { this.refresh(); },
  refresh() {
    const s = store.get();
    let students = store.members(s).map(student => {
      const records = s.records.filter(r => r.studentId === student.id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
      return Object.assign({}, student, { initial: student.name.slice(-2), count: records.length, latest: records[0] && records[0].content, latestDate: records[0] && records[0].date });
    });
    const total = students.length, recorded = students.filter(v => v.count > 0).length;
    if (this.data.query) students = students.filter(s => s.name.includes(this.data.query) || String(s.number) === this.data.query.replace('号', ''));
    if (this.data.filter === 'empty') students = students.filter(s => !s.count);
    this.setData({ students, cls: store.activeClass(s), total, recorded, demo: s.demo });
  },
  search(e) { this.setData({ query: e.detail.value }); this.refresh(); },
  filter(e) { this.setData({ filter: e.currentTarget.dataset.type }); this.refresh(); },
  open(e) { wx.navigateTo({ url: `/pages/student/index?id=${e.currentTarget.dataset.id}` }); },
  classes() { wx.navigateTo({ url: '/pages/classes/index' }); }
});
