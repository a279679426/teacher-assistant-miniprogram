const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const dt = require('../miniprogram/lib/date');
const parser = require('../miniprogram/lib/parser');
const store = require('../miniprogram/lib/store');
const backup = require('../miniprogram/lib/backup');
const { mockWx } = require('./helpers');
const NOW = dt.timestamp('2026-10-21', '23:30');
beforeEach(() => { mockWx(); store.init(); });
test('北京时间跨日、闰日和非法日期不会依赖运行机器时区', () => {
  assert.equal(dt.dateKey(Date.UTC(2026, 9, 21, 17)), '2026-10-22');
  assert.equal(dt.timeKey(NOW), '23:30'); assert.equal(dt.shiftDate('2026-12-31', 1), '2027-01-01');
  assert.ok(Number.isNaN(dt.timestamp('2026-02-29', '10:00'))); assert.ok(Number.isFinite(dt.timestamp('2028-02-29', '10:00')));
  assert.ok(Number.isNaN(dt.timestamp('2026-10-21', '24:10')));
});
test('相对日期和中文时刻', () => {
  assert.equal(parser.extractDate('下周五交材料', NOW).date, '2026-10-30');
  assert.equal(parser.extractDate('本周五开会', NOW).date, '2026-10-23');
  assert.equal(parser.extractDate('明天交材料', NOW).date, '2026-10-22');
  assert.equal(parser.extractTime('下午三点半开会').time, '15:30');
  assert.equal(parser.extractTime('晚上8:15开会').time, '20:15');
});
test('原始多人示例中的模糊发言次数不能分给三位学生', () => {
  const result = parser.parse('今天5号，10号，11号作业优秀，今天表现好，有发言2次。', store.members(store.get()), NOW);
  assert.equal(result.records[0].studentIds.length, 3);
  assert.equal(result.records.find(r => r.content.includes('发言')).studentIds.length, 0);
  assert.match(result.records.find(r => r.content.includes('发言')).warning, /哪些学生/);
});
test('混合输入拆分事项和明确学生观察', () => {
  const result = parser.parse('明天下午三点开班主任会，带本周考勤表。今天5号、10号、11号作业优秀。11号主动发言两次。', store.members(store.get()), NOW);
  assert.equal(result.tasks.length, 1); assert.equal(result.tasks[0].time, '15:00'); assert.equal(result.tasks[0].date, '2026-10-22');
  assert.equal(result.records.length, 2); assert.equal(result.records[0].studentIds.length, 3); assert.deepEqual(result.records[1].studentIds, ['demo_s11']);
});
test('无时间的任务有显式核对警示；未知学生不错误匹配', () => {
  const members = store.members(store.get()), notice = parser.parse('周五前提交资料', members, NOW);
  assert.match(notice.tasks[0].warning, /时刻/);
  const unknown = parser.parse('今天99号参加运动会', members, NOW);
  assert.equal(unknown.records[0].studentIds.length, 0);
});
test('名单导入支持表格两列，并拒绝重复学号', () => {
  assert.deepEqual(store.importStudents('1\t林小禾\n5 陈星野'), [{ number: 1, name: '林小禾' }, { number: 5, name: '陈星野' }]);
  assert.throws(() => store.importStudents('1 张一\n1 李二'), /重复/);
});
test('整批校验失败不会部分写入任务或其他学生记录', () => {
  const before = store.get();
  assert.throws(() => store.saveBatch({ tasks: [{ title: '会议', date: '2026-10-22', time: '15:00', remindMinutes: 30 }], records: [{ content: '表现好', studentIds: [], date: '2026-10-21' }] }, '来源', []), /选择学生/);
  assert.deepEqual(store.get(), before);
});
test('保存来源、批量学生归档和撤销；拒绝跨班归档', () => {
  const draft = parser.parse('今天5号、10号作业优秀', store.members(store.get()), NOW);
  const result = store.saveBatch(draft, '老师原话', []), s = store.get();
  assert.equal(result.recordCount, 2); assert.equal(s.sources.find(v => v.id === result.sourceId).text, '老师原话');
  assert.equal(s.records.filter(v => v.sourceId === result.sourceId).length, 2);
  store.undoBatch(result.sourceId); assert.equal(store.get().sources.length, 0);
  draft.records[0].studentIds = ['other_class_student']; assert.throws(() => store.saveBatch(draft, '', []), /当前班级/);
});
test('建立真实班级移除示例；不同班级可拥有相同学号', () => {
  const first = store.addClass('一班', '1 小林'), second = store.addClass('二班', '1 小陈');
  const s = store.get(); assert.equal(s.demo, false); assert.equal(s.classes.length, 2); assert.equal(s.records.length, 0);
  assert.equal(s.activeClassId, second); store.setActiveClass(first); assert.equal(store.members(store.get())[0].name, '小林');
});
test('备份包含照片，恢复后使用新路径并重置微信提醒状态', async () => {
  const mock = mockWx(); store.init(); mock.files.set('/mock/photo.jpg', Buffer.from('mock-photo'));
  store.mutate(s => { s.records[0].attachments = [{ path: '/mock/photo.jpg', type: 'image' }]; });
  const file = backup.exportBackup(), bundle = JSON.parse(mock.fs.readFileSync(file, 'utf8'));
  assert.equal(bundle.media['/mock/photo.jpg'].base64, Buffer.from('mock-photo').toString('base64'));
  await backup.restoreBackup(bundle); const attachment = store.get().records[0].attachments[0];
  assert.notEqual(attachment.path, '/mock/photo.jpg'); assert.equal(mock.fs.readFileSync(attachment.path).toString(), 'mock-photo');
  bundle.workspace.students[0].classId = 'foreign'; assert.throws(() => backup.validateBackup(bundle), /名单/);
});
test('总结只包含已保存事实，空记录不编造', () => {
  const s = store.get(), student = s.students[0], records = s.records.filter(r => r.studentId === student.id);
  const result = store.summary(student, records); assert.match(result, /整理图书角/); assert.doesNotMatch(result, /发言两次/);
  assert.match(store.summary(student, []), /没有观察记录/);
});
test('照片可逐条取消关联，删除最后一条记录后不再导出闲置来源', () => {
  const draft = parser.parse('今天5号作业优秀。10号发言两次。', store.members(store.get()), NOW);
  draft.records[0].includePhotos = false;
  const batch = store.saveBatch(draft, '老师原话', [{ path: '/mock/photo.jpg', type: 'image' }]);
  const records = store.get().records.filter(r => r.sourceId === batch.sourceId);
  assert.equal(records.find(r => r.studentId === 'demo_s5').attachments.length, 0);
  assert.equal(records.find(r => r.studentId === 'demo_s10').attachments.length, 1);
  records.forEach(r => store.removeRecord(r.id));
  assert.equal(store.get().sources.some(s => s.id === batch.sourceId), false);
});
