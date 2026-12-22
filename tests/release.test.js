const assert = require('assert');
const mock = require('./mock-wx.js');
const storage = require('../utils/storage.js');

function page(name, data) {
  let definition;
  global.Component = config => { definition = config; };
  const path = require.resolve('../pages/' + name + '/' + name + '.js');
  delete require.cache[path];
  require(path);
  return {
    ...definition.methods,
    data: { ...definition.data, ...data },
    setData(patch) { Object.assign(this.data, patch); }
  };
}

async function run() {
  global.wx = mock.createMemory();
  const inputs = { amountInput: '3.50', date: '2025-01-01', bookId: 'book_default' };
  const add = page('add', { ...inputs, categories: [{ key: 'food' }], selectedCategory: 'food' });
  add.onSave();
  await Promise.resolve();
  add.onSave();
  await Promise.resolve();
  assert.strictEqual(storage.getRecords().length, 1, '返回前再次点击只记一笔');
  const transfer = page('transfer', {
    ...inputs, accounts: [{ id: 'a' }, { id: 'b' }], fromIndex: 0, toIndex: 1
  });
  transfer.onSave();
  transfer.onSave();
  assert.strictEqual(storage.getRecords().length, 2, '连续转账只新增一笔');
  const files = {};
  const sent = [];
  wx.env = { USER_DATA_PATH: '/user' };
  wx.getFileSystemManager = () => ({ writeFileSync(path, text) { files[path] = text; } });
  wx.shareFileMessage = options => sent.push(options);
  const settings = page('settings', { currentBookId: 'book_default', budgetMonth: '2025-01' });
  settings.onBackupExport();
  settings.onExportAll();
  assert.strictEqual(sent.length, 2);
  assert.strictEqual(JSON.parse(files[sent[0].filePath]).format, 'ledger-backup');
  assert.ok(files[sent[1].filePath].includes('3.50'));
  const backup = require('../utils/backup.js');
  assert.strictEqual(backup.applySnapshot({ data: { ledger_records_v1_sharded: true } }, 'replace').ok, false);
  assert.strictEqual(storage.getRecords().length, 2);
  return 7;
}

module.exports = { name: '重复提交、文件分享与空备份保护', run };
