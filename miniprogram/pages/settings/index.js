const store = require('../../lib/store');
const config = require('../../config');
const backup = require('../../lib/backup');
const navigation = require('../../lib/navigation');
Page({
  onShareAppMessage: navigation.shareHome,
  data: { busy: false },
  onShow() { this.refresh(); },
  refresh() { const s = store.get(); this.setData({ cls: store.activeClass(s), classCount: s.classes.length, studentCount: s.students.length, recordCount: s.records.length, demo: s.demo, hints: s.settings.observationHints, cloudReady: !!config.cloudEnv, reminderReady: !!config.subscribeTemplateId, version: config.version }); },
  classes() { wx.navigateTo({ url: '/pages/classes/index' }); },
  toggleHints(e) { store.setSetting('observationHints', e.detail.value); this.refresh(); },
  exportBackup() {
    try {
      const path = backup.exportBackup();
      if (wx.shareFileMessage) wx.shareFileMessage({ filePath: path, fileName: '教师助手完整备份.json', fail: error => { if (!(error.errMsg || '').includes('cancel')) wx.showModal({ title: '备份文件已在本机生成', content: '当前设备无法分享文件，请在真机微信中重试。', showCancel: false }); } });
      else wx.showModal({ title: '备份文件已生成', content: '请在支持文件分享的真机微信中导出。', showCancel: false });
    } catch (error) { wx.showModal({ title: '备份未完成', content: error.message, showCancel: false }); }
  },
  async importBackup() {
    try {
      const result = await wx.chooseMessageFile({ count: 1, type: 'file', extension: ['json'] });
      if (result.tempFiles[0].size > 40 * 1024 * 1024) throw new Error('备份文件过大');
      const bundle = JSON.parse(wx.getFileSystemManager().readFileSync(result.tempFiles[0].path, 'utf8'));
      const s = backup.validateBackup(bundle);
      wx.showModal({ title: '恢复备份并替换本机资料？', content: `备份包含${s.classes.length}个班级、${s.students.length}位学生、${s.records.length}条记录。现有资料将被替换，旧微信提醒先取消，恢复后的事项需重新授权提醒。建议先导出当前备份。`, success: async res => {
        if (!res.confirm) return; this.setData({ busy: true });
        try { await backup.restoreBackup(bundle); this.refresh(); wx.showToast({ title: '备份已恢复' }); }
        catch (error) { wx.showModal({ title: '恢复未完成', content: error.message, showCancel: false }); }
        finally { this.setData({ busy: false }); }
      } });
    } catch (error) { if (!(error.errMsg || '').includes('cancel')) wx.showModal({ title: '无法读取备份', content: error.message || '请选择教师助手导出的JSON文件', showCancel: false }); }
  },
  privacy() { wx.showModal({ title: '资料与隐私', content: '当前版本默认保存在本机，不会自动上传或分享学生资料。点击AI整理并确认后，本次文字会经后端发送至模型服务，照片不会随文字上传。请取得必要授权，避免记录无关的敏感信息。照片备份包含原始资料，请妥善保管。清除本机数据不会自动删除已导出的文件、分享副本或系统日历事件。', showCancel: false }); },
  aboutReminders() { wx.showModal({ title: '关于提醒', content: '本地版本不会在关闭小程序后自动发消息。可以在事项详情尝试添加手机日历；接通云开发和订阅模板后，可逐条授权微信提醒。消息是否展示还受权限、模板额度和客户端设置影响，平台接受发送不等于已阅读。', showCancel: false }); },
  reset() { wx.showModal({ title: '清空本机工作资料？', content: '班级、学生、任务及观察记录将删除，无法在应用内撤销。请先导出备份。已排入云端的提醒会先取消。', confirmText: '清空资料', confirmColor: '#b36351', success: async res => {
    if (!res.confirm) return; this.setData({ busy: true });
    try { await backup.cancelAll(); const fs = wx.getFileSystemManager(); store.reset(); wx.removeStorageSync('teacher-assistant.draft.v1'); wx.removeStorageSync('teacher-assistant.prefill'); const files = fs.readdirSync(wx.env.USER_DATA_PATH); files.filter(name => /^(media-|restored-)/.test(name)).forEach(name => { try { fs.unlinkSync(`${wx.env.USER_DATA_PATH}/${name}`); } catch (_) {} }); this.refresh(); wx.showToast({ title: '本机资料已清空' }); }
    catch (error) { wx.showModal({ title: '清空未完成', content: error.message, showCancel: false }); }
    finally { this.setData({ busy: false }); }
  } }); }
});
