const HOME_PAGE = 'pages/today/index';
const HOME_URL = `/${HOME_PAGE}`;

function goHome() {
  wx.switchTab({
    url: HOME_URL,
    fail() { wx.reLaunch({ url: HOME_URL }); }
  });
}

function recoverMissingPage(options) {
  const path = String(options && options.path || '').replace(/^\/+/, '').split('?')[0];
  if (path !== HOME_PAGE) goHome();
}

function shareHome() {
  // 分享固定入口及静态封面，避免带出本机学生资料或页面截图。
  return { title: 'AI提醒与成长记录', path: HOME_URL, imageUrl: '/assets/share.png' };
}

module.exports = { HOME_PAGE, HOME_URL, goHome, recoverMissingPage, shareHome };
