const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { mockWx, loadPage } = require('./helpers');
const store = require('../miniprogram/lib/store');
const navigation = require('../miniprogram/lib/navigation');
const appConfig = require('../miniprogram/app.json');

function loadApp() {
  let app;
  global.App = definition => { app = definition; };
  const file = require.resolve('../miniprogram/app');
  delete require.cache[file]; require(file);
  return app;
}

beforeEach(() => { mockWx(); });

test('首次打开默认进入今天首页，初始化保留已有工作资料', () => {
  store.init(); store.addClass('入口测试班', '1 测试学生');
  const before = store.get();
  const app = loadApp(); app.onLaunch();
  assert.equal(appConfig.entryPagePath, navigation.HOME_PAGE);
  const home = loadPage(appConfig.entryPagePath.split('/')[1]);
  home.refresh();
  assert.equal(home.data.cls.name, '入口测试班');
  assert.deepEqual(store.get(), before);
});

test('不存在的外部入口回到首页，丢弃旧页面参数且不改动本机资料', () => {
  store.init(); const before = store.get(), destinations = [];
  wx.switchTab = options => destinations.push(options.url);
  loadApp().onPageNotFound({ path: 'pages/old/index', query: { id: 'private-student' }, isEntryPage: true });
  assert.deepEqual(destinations, [navigation.HOME_URL]);
  assert.deepEqual(store.get(), before);
});

test('兼容pages/index/index入口，正常首页不重复跳转', () => {
  const destinations = [];
  wx.switchTab = options => destinations.push(options.url);
  const app = loadApp();
  app.onPageNotFound({ path: '/pages/index/index', query: {}, isEntryPage: true });
  app.onPageNotFound({ path: navigation.HOME_URL });
  assert.deepEqual(destinations, [navigation.HOME_URL]);
});

test('切换首页失败时只向同一首页重新启动', () => {
  let relaunched;
  wx.switchTab = options => options.fail({ errMsg: 'switchTab:fail' });
  wx.reLaunch = options => { relaunched = options.url; };
  navigation.goHome();
  assert.equal(relaunched, navigation.HOME_URL);
});

test('每个页面分享均使用首页和静态封面，不带学生信息及本机ID', () => {
  for (const route of appConfig.pages) {
    const page = loadPage(route.split('/')[1]);
    page.data = { student: { id: 'local-student', name: '不应分享的姓名' }, summaryText: '私有成长记录', text: '私有通知' };
    const card = page.onShareAppMessage({ from: 'menu' });
    assert.deepEqual(card, { title: 'AI提醒与成长记录', path: navigation.HOME_URL, imageUrl: '/assets/share.png' }, route);
  }
});
