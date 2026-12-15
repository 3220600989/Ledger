// tests/reset.test.js - 首次无示例数据 + 重置全部数据
const assert = require('assert');
const mock = require('./mock-wx.js');

const MODULES = [
  '../utils/storage.js',
  '../utils/backup.js',
  '../utils/book-store.js',
  '../utils/account-store.js',
  '../utils/ledger-store.js',
  '../utils/category-store.js',
  '../utils/budget-store.js',
  '../utils/recurring-store.js'
];

function fresh() {
  global.wx = mock.createMemory();
  const files = {};
  wx.env = { USER_DATA_PATH: '/user' };
  wx.getFileSystemManager = function () {
    return {
      writeFileSync(path, text) { files[path] = text; },
      readFileSync(path) { return files[path]; }
    };
  };
  wx._files = files;
  wx.getStorageInfoSync = function () {
    return { keys: Object.keys(wx._data) };
  };
  MODULES.forEach((m) => { delete require.cache[require.resolve(m)]; });
  return {
    storage: require('../utils/storage.js'),
    backup: require('../utils/backup.js'),
    ledger: require('../utils/ledger-store.js'),
    book: require('../utils/book-store.js'),
    account: require('../utils/account-store.js'),
    category: require('../utils/category-store.js'),
    files: files
  };
}

async function run() {
  // 1. 空账本时 list() 不再写入示例记录
  let ctx = fresh();
  const store = ctx.ledger.createLedgerStore();
  const first = await store.list();
  assert.strictEqual(first.data.length, 0, '首次打开返回空数组');
  assert.strictEqual(ctx.storage.getRecords().length, 0, '首次打开不再写入示例记录');
  const idx = wx.getStorageSync('ledger_records_v1_index');
  assert.strictEqual(idx === '' ? 0 : idx.length, 0, '未产生任何记录分片索引');

  // 2. 用户真实记一笔后正常读取
  const saved = await store.create({ amount: 1234, type: 'expense', category: 'food', note: '真实一笔' });
  assert.ok(saved.data, '真实记录写入成功');
  const afterOne = await store.list();
  assert.strictEqual(afterOne.data.length, 1, '只读取到用户真实记录');

  // 3. 重置：先写入多类数据
  ctx = fresh();
  ctx.storage.saveRecord({ amount: 500, type: 'expense', category: 'food', note: 'a', date: '2026-11-01' });
  ctx.storage.saveRecord({ amount: 600, type: 'income', category: 'salary', note: 'b', date: '2026-12-01' });
  const extraBook = ctx.book.addBook('旅行');
  assert.ok(extraBook, '新增账本成功');
  ctx.category.addCategory('expense', '宠物');
  assert.ok(wx.getStorageSync('ledger_books_v1'), '重置前存在账本数据');
  assert.strictEqual(ctx.storage.getRecords().length, 2, '重置前两条记录');

  const result = ctx.backup.resetAllData();
  assert.strictEqual(result.ok, true, '重置成功');
  assert.ok(result.removedKeys > 0, '确实删除了数据键');
  assert.ok(result.backupPath && result.backupPath.indexOf('ledger-backup-before') >= 0, '重置前生成留底备份');

  // 4. 重置后：账目清空，默认账本/账户/分类重建
  assert.strictEqual(ctx.storage.getRecords().length, 0, '记录全部清空');
  assert.deepStrictEqual(ctx.book.getBooks().map((b) => b.id), ['book_default'], '只剩默认账本');
  assert.strictEqual(ctx.account.getDefaultAccountId('book_default'), 'account_cash_book_default', '默认现金账户重建');
  assert.ok(ctx.category.getCategories('expense').some((c) => c.key === 'food'), '默认分类恢复');
  assert.ok(!ctx.category.getCategories('expense').some((c) => c.name === '宠物'), '自定义分类已清除');

  // 5. 留底备份文件内容可解析，含重置前数据
  const backupText = ctx.files[result.backupPath];
  assert.ok(backupText, '备份文件已写入内存文件系统');
  const snapshot = JSON.parse(backupText);
  assert.strictEqual(snapshot.format, 'ledger-backup', '留底备份格式正确');
  assert.ok(Object.keys(snapshot.data).length > 0, '留底备份含重置前数据');

  // 6. 重置后立即可用：可继续记账
  const after = await ctx.ledger.createLedgerStore().create({ amount: 888, type: 'expense', category: 'food', note: '重置后' });
  assert.ok(after.data, '重置后仍可正常记账');

  // 7. backup=false 时不生成备份文件
  ctx = fresh();
  ctx.storage.saveRecord({ amount: 100, type: 'expense', category: 'food', note: 'x', date: '2026-12-02' });
  const noBackup = ctx.backup.resetAllData({ backup: false });
  assert.strictEqual(noBackup.ok, true, '跳过备份时重置仍成功');
  assert.strictEqual(noBackup.backupPath, '', '未生成备份路径');
  assert.strictEqual(Object.keys(ctx.files).length, 0, '未写入任何备份文件');

  return 23;
}

module.exports = { name: '空账本与重置全部数据', run: run };
