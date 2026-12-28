// 云环境优先；临时直连测试配置由 npm run ai:test:on/off 管理。
module.exports = {
  cloudEnv: '',
  cloudFunction: 'teacherAssistant',
  testAI: require('./config.ai-test'),
  // 本机后端地址仅微信开发者工具使用；手机测试使用上方testAI或云环境。
  localApiUrl: 'http://127.0.0.1:8867',
  // 与云函数 SUBSCRIBE_TEMPLATE_ID 保持一致；默认不开启订阅提醒。
  subscribeTemplateId: '',
  version: '0.1.1'
};
