// 临时直连测试配置模板。正式发布前关闭，并移除已嵌入的Key。
module.exports = {
  enabled: false,
  apiUrl: 'https://apihub.agnes-ai.com/v1/chat/completions',
  model: 'agnes-3.0-flash',
  apiKey: '',
  timeoutMs: 45000
};
