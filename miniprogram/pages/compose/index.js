const store = require('../../lib/store');
const api = require('../../lib/api');
const dt = require('../../lib/date');
const navigation = require('../../lib/navigation');
const DRAFT_KEY = 'teacher-assistant.draft.v1';
Page({
  onShareAppMessage: navigation.shareHome,
  data: { text: '', attachments: [], draft: null, busy: false, processingStage: '', aiConnected: false, aiLabel: '正在检查AI连接', categories: store.CATEGORIES, saved: null },
  onLoad() { const draft = wx.getStorageSync(DRAFT_KEY); if (draft) this.setData({ text: draft.text || '', attachments: draft.attachments || [], draftClassId: draft.classId || '' }); },
  onShow() {
    const s = store.get(), cls = store.activeClass(s);
    if (this.data.classId && this.data.classId !== s.activeClassId || this.data.draftClassId && this.data.draftClassId !== s.activeClassId) { this.setData({ draft: null, text: '', attachments: [], saved: null, draftClassId: '' }); wx.removeStorageSync(DRAFT_KEY); }
    this.setData({ cls, classId: s.activeClassId, students: store.members(s), demo: s.demo, aiReady: api.hasAI() });
    api.aiStatus().then(status => this.setData({ aiConnected: !!status.configured, aiLabel: status.configured ? `${status.model} · ${status.mode === 'direct-test' ? '直连测试' : '按语义整理'}` : 'AI尚未配置，请检查模型配置' })).catch(() => this.setData({ aiConnected: false, aiLabel: 'AI未连接，请检查服务配置' }));
    const prefill = wx.getStorageSync('teacher-assistant.prefill');
    if (prefill) { wx.removeStorageSync('teacher-assistant.prefill'); this.setData({ text: prefill, draft: null, saved: null }); this.cache(); }
  },
  cache() { wx.setStorageSync(DRAFT_KEY, { text: this.data.text, attachments: this.data.attachments, classId: this.data.classId }); },
  input(e) { if (this.data.busy) return; this.setData({ text: e.detail.value, draft: null, saved: null }); this.cache(); },
  example(e) {
    if (this.data.busy) return;
    const examples = { notice: '明天下午三点在二楼会议室开班主任会，记得带本周考勤表。', students: '今天5号、10号、11号作业优秀。11号主动发言两次。', mixed: '下周五下午四点前提交运动会报名表。今天10号参加接力比赛，坚持跑完全程。' };
    this.setData({ text: examples[e.currentTarget.dataset.type], draft: null, saved: null }); this.cache();
  },
  async chooseMedia() {
    if (this.data.busy) return;
    if (this.data.attachments.length >= 6) return wx.showToast({ title: '每次最多添加6张照片', icon: 'none' });
    try {
      const result = await wx.chooseMedia({ count: 6 - this.data.attachments.length, mediaType: ['image'], sourceType: ['album', 'camera'], sizeType: ['compressed'] });
      const added = [];
      for (const file of result.tempFiles) {
        if (file.size > 10 * 1024 * 1024) throw new Error('请使用10MB以内的照片');
        added.push(await api.persistMedia(file));
      }
      this.setData({ attachments: this.data.attachments.concat(added), draft: null }); this.cache();
    } catch (error) { if (!(error.errMsg || '').includes('cancel')) wx.showToast({ title: error.message || '照片添加失败', icon: 'none' }); }
  },
  async recognizeScreenshot() {
    if (this.data.busy) return;
    if (!api.hasOCR()) return wx.showModal({ title: '截图识别尚未连接', content: '手机端还需部署PaddleOCR服务。现在可以用手机自带的识图提字，复制文字到输入框后进行AI整理。', showCancel: false });
    const permission = await wx.showModal({ title: '识别通知截图', content: api.usesLocalAI() ? '所选截图发送至本机PaddleOCR识别，文字回到输入框供你核对。' : '所选截图会上传至你配置的PaddleOCR服务，识别后尝试删除临时云文件。识别文字先回到输入框供你核对。' });
    if (!permission.confirm || this.data.busy) return;
    const classId = this.data.classId, original = this.data.text;
    this.setData({ busy: true });
    try {
      const result = await wx.chooseMedia({ count: 1, mediaType: ['image'], sourceType: ['album', 'camera'], sizeType: ['compressed'] });
      const file = result.tempFiles[0];
      if (file.size > 3 * 1024 * 1024) throw new Error('请使用3MB以内的PNG或JPEG通知截图');
      this.setData({ processingStage: 'upload', draft: null, saved: null });
      const recognized = await api.recognizeImages([{ path: file.tempFilePath }], stage => this.setData({ processingStage: stage }));
      if (store.get().activeClassId !== classId) throw new Error('班级已切换，请在当前班级重新识别');
      if (this.data.text !== original) throw new Error('输入内容已变化，请重新识别截图');
      const text = [original.trim(), recognized.text.trim()].filter(Boolean).join('\n\n');
      if (text.length > 4000) throw new Error('合并文字超过4000字，请先保存当前内容，再分次识别');
      this.setData({ text, draft: null, saved: null }); this.cache();
      wx.showToast({ title: '已提取文字，请核对日期和学号', icon: 'none' });
    } catch (error) { if (!(error.errMsg || '').includes('cancel')) wx.showModal({ title: '截图识别未完成', content: error.message || '请稍后重试', showCancel: false }); }
    finally { this.setData({ busy: false, processingStage: '' }); }
  },
  removePhoto(e) { if (this.data.busy) return; this.setData({ attachments: this.data.attachments.filter((_, i) => i !== Number(e.currentTarget.dataset.index)), draft: null }); this.cache(); },
  preview(e) { wx.previewImage({ current: e.currentTarget.dataset.path, urls: this.data.attachments.map(a => a.path) }); },
  async analyze() {
    if (this.data.busy) return;
    if (!this.data.cls) return wx.navigateTo({ url: '/pages/classes/index' });
    if (!this.data.text.trim() && !this.data.attachments.length) return wx.showToast({ title: '先写一句话，或识别通知截图', icon: 'none' });
    if (!this.data.text.trim()) return wx.showModal({ title: '给照片补一句话', content: '请补充学生的表现；如果是通知截图，先点击“识别通知截图”提取文字。', showCancel: false });
    const run = async () => {
      const classId = this.data.classId;
      this.setData({ busy: true, saved: null, draft: null, processingStage: 'analyze' });
      try {
        const result = await api.analyze(this.data.text, this.data.students, this.data.attachments);
        if (store.get().activeClassId !== classId) throw new Error('班级已切换，请在当前班级重新整理');
        this.setData({ draft: this.decorate(result), aiConnected: true, aiLabel: result.engineLabel });
      } catch (error) { wx.showModal({ title: '本次整理未完成', content: error.message, showCancel: false }); }
      finally { this.setData({ busy: false, processingStage: '' }); }
    };
    const permission = await wx.showModal({ title: '使用AI语义整理', content: '本次文字（姓名将尽量替换为学号）会发送至所配置的模型服务处理。请确认内容与授权，核对识别文字中的日期和学号。' });
    if (!permission.confirm || this.data.busy) return;
    await run();
  },
  decorate(draft) {
    draft.records = draft.records.map(r => Object.assign({}, r, { choices: this.data.students.map(s => Object.assign({}, s, { selected: r.studentIds.includes(s.id) })), categoryIndex: Math.max(0, store.CATEGORIES.indexOf(r.category)) }));
    return draft;
  },
  editTask(e) { this.setData({ [`draft.tasks[${e.currentTarget.dataset.index}].${e.currentTarget.dataset.field}`]: e.detail.value }); },
  editRecord(e) { this.setData({ [`draft.records[${e.currentTarget.dataset.index}].content`]: e.detail.value }); },
  recordDate(e) { this.setData({ [`draft.records[${e.currentTarget.dataset.index}].date`]: e.detail.value }); },
  recordCategory(e) { const n = Number(e.detail.value), i = e.currentTarget.dataset.index; this.setData({ [`draft.records[${i}].category`]: store.CATEGORIES[n], [`draft.records[${i}].categoryIndex`]: n }); },
  recordPhotos(e) { this.setData({ [`draft.records[${e.currentTarget.dataset.index}].includePhotos`]: e.detail.value }); },
  selectStudent(e) {
    const i = Number(e.currentTarget.dataset.index), id = e.currentTarget.dataset.id, draft = this.data.draft, record = draft.records[i];
    record.studentIds = record.studentIds.includes(id) ? record.studentIds.filter(v => v !== id) : record.studentIds.concat(id);
    this.setData({ draft: this.decorate(draft) });
  },
  removeItem(e) { const draft = this.data.draft; draft[e.currentTarget.dataset.type].splice(Number(e.currentTarget.dataset.index), 1); this.setData({ draft }); },
  save() {
    try {
      if (store.get().activeClassId !== this.data.classId) throw new Error('班级已切换，请重新整理');
      const result = store.saveBatch(this.data.draft, this.data.text, this.data.attachments);
      this.setData({ saved: result, draft: null, text: '', attachments: [] }); wx.removeStorageSync(DRAFT_KEY);
      wx.showToast({ title: '已保存到本机', icon: 'success' });
    } catch (error) { wx.showModal({ title: '请再核对一下', content: error.message, showCancel: false }); }
  },
  async undo() {
    try {
      const sourceId = this.data.saved.sourceId;
      for (const task of store.get().tasks.filter(t => t.sourceId === sourceId && ['scheduled', 'scheduling', 'unknown'].includes(t.notification))) { await api.cancelReminder(task); store.patchTask(task.id, { notification: 'local' }); }
      store.undoBatch(sourceId); this.setData({ saved: null }); wx.showToast({ title: '已撤销本次保存', icon: 'none' });
    } catch (error) { wx.showModal({ title: '撤销未完成', content: error.message, showCancel: false }); }
  },
  openTask(e) { wx.navigateTo({ url: `/pages/task/index?id=${e.currentTarget.dataset.id}` }); },
  classes() { wx.navigateTo({ url: '/pages/classes/index' }); }
});
