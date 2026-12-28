const VIEWS = {
  upload: { title: '正在上传通知截图', detail: '上传完成后，开始识别图片中的文字。', label: '上传截图', kind: 'scan' },
  recognize: { title: '正在识别截图文字', detail: '提取后会回到输入框，方便你核对和修改。', label: '识别文字', kind: 'scan' },
  cleanup: { title: '正在清理临时截图', detail: '本次识别即将结束，请稍候。', label: '清理临时文件', kind: 'scan' },
  analyze: { title: '正在整理通知和观察', detail: '整理成日程与学生记录，完成后请核对。', label: '等待 AI 返回草稿', kind: 'write' },
  summary: { title: '正在整理成长小结', detail: '根据已有观察生成草稿，完成后请核对。', label: '等待 AI 返回小结', kind: 'write' }
};
Component({
  properties: { stage: { type: String, value: 'analyze' } },
  data: { title: '', detail: '', label: '', kind: 'write', elapsed: 0, slow: false },
  observers: { stage() { this.refreshView(); } },
  lifetimes: {
    attached() { this.startedAt = Date.now(); this.refreshView(); this.resumeClock(); },
    detached() { this.pauseClock(); }
  },
  pageLifetimes: { hide() { this.pauseClock(); }, show() { if (this.startedAt) this.resumeClock(); } },
  methods: {
    refreshView() { this.setData(VIEWS[this.properties.stage] || VIEWS.analyze); },
    tick() { const elapsed = Math.max(0, Math.floor((Date.now() - this.startedAt) / 1000)); this.setData({ elapsed, slow: elapsed >= 10 }); },
    resumeClock() { this.pauseClock(); this.tick(); this.clock = setInterval(() => this.tick(), 1000); },
    pauseClock() { if (this.clock) { clearInterval(this.clock); this.clock = null; } }
  }
});
