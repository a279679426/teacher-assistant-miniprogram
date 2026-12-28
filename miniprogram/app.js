const config = require('./config');
const store = require('./lib/store');
const navigation = require('./lib/navigation');
App({
  onLaunch() {
    if (config.cloudEnv && wx.cloud) {
      wx.cloud.init({ env: config.cloudEnv, traceUser: false });
    }
    store.init();
  },
  onPageNotFound: navigation.recoverMissingPage,
  globalData: { config }
});
