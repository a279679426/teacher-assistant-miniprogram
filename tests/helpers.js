const path = require('node:path');
const clone = value => JSON.parse(JSON.stringify(value));
function mockWx() {
  const data = new Map(), files = new Map(), notices = [];
  const fs = {
    writeFileSync(file, content, encoding) { files.set(file, encoding === 'base64' ? Buffer.from(content, 'base64') : content); },
    readFileSync(file, encoding) { if (!files.has(file)) throw new Error('missing'); const value = files.get(file); if (encoding === 'base64') return Buffer.from(value).toString('base64'); if (encoding === 'utf8') return Buffer.from(value).toString(); return value; },
    unlinkSync(file) { files.delete(file); },
    readdirSync() { return [...files.keys()].map(k => k.split('/').pop()); }
  };
  global.wx = {
    env: { USER_DATA_PATH: '/mock' },
    getDeviceInfo() { return { platform: 'devtools' }; },
    getAccountInfoSync() { return { miniProgram: { envVersion: 'release' } }; },
    getStorageSync(key) { return data.has(key) ? clone(data.get(key)) : ''; },
    setStorageSync(key, value) { data.set(key, clone(value)); },
    removeStorageSync(key) { data.delete(key); },
    getFileSystemManager() { return fs; },
    setNavigationBarTitle() {}, showToast(value) { notices.push(value); }, showModal(value) { notices.push(value); },
    navigateTo(value) { notices.push(value); }, switchTab(value) { notices.push(value); }
  };
  return { data, files, notices, fs };
}
function loadPage(name) {
  let page;
  global.Page = definition => { page = definition; };
  const file = path.resolve(__dirname, `../miniprogram/pages/${name}/index.js`); delete require.cache[file]; require(file);
  const result = Object.assign({}, page, { data: clone(page.data || {}) });
  result.setData = patch => {
    for (const [key, value] of Object.entries(patch)) {
      const fields = key.replace(/\[(\d+)\]/g, '.$1').split('.'); let target = result.data;
      for (const part of fields.slice(0, -1)) target = target[part];
      target[fields[fields.length - 1]] = clone(value === undefined ? null : value);
    }
  };
  return result;
}
module.exports = { mockWx, loadPage };
