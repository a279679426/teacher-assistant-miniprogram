const core = require('./shared/ai-core');
const model = require('./model');
module.exports = {
  analyze: (payload, env, provider = model) => core.analyze(payload, env, provider),
  summarize: (payload, env, provider = model) => core.summarize(payload, env, provider)
};
