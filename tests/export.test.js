// tests/export.test.js - CSV 导出
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  global.wx = mock.createMemory();
  const storage = require('../utils/storage.js');
  const bookStore = require('../utils/book-store.js');
  const accountStore = require('../utils/account-store.js');
  const exportUtil = require('../utils/export.js');

  storage.saveRecord({
    amount: 3550, type: 'expense', category: 'food', note: '午饭, 牛肉面',
    date: '2026-12-06', bookId: 'book_default', accountId: 'account_cash_book_default'
  });
  storage.saveRecord({
    amount: 350000, type: 'income', category: 'salary', note: '工资',
    date: '2026-11-01', bookId: 'book_default', accountId: 'account_cash_book_default'
  });
  const account = accountStore.addAccount('book_default', '微信', 'wechat');
  storage.saveRecord({
    amount: 1200, type: 'expense', category: 'transport', note: '地铁',
    date: '2026-12-07', bookId: 'book_default', accountId: account.id
  });

  const all = exportUtil.buildCsv({ scope: 'all' });
  assert.ok(all.charCodeAt(0) === 0xFEFF, '带 UTF-8 BOM');
  assert.ok(all.indexOf('日期,类型,分类,备注,金额(元),账本,账户,凭证数') >= 0, '表头正确');
  assert.ok(all.indexOf('"午饭, 牛肉面"') >= 0, '含逗号的备注被转义');
  assert.ok(all.indexOf('-35.50') >= 0, '支出金额为负');
  assert.ok(all.indexOf('3500.00') >= 0, '收入金额为正');
  assert.ok(all.indexOf('微信') >= 0, '账户名正确');
  assert.ok(all.indexOf('默认账本') >= 0, '账本名正确');

  const month = exportUtil.buildCsv({ scope: 'month', year: 2026, month: 12 });
  assert.strictEqual(month.indexOf('3500.00'), -1, '按月导出排除其他月份');
  assert.ok(month.indexOf('-35.50') >= 0, '按月导出包含当月');

  assert.strictEqual(exportUtil.monthKey(2026, 12), '2026-12', '月份 key');
  assert.strictEqual(exportUtil.monthKey(2026, 13), '', '非法月份');

  const newBook = bookStore.addBook('旅行');
  const byBook = exportUtil.buildCsv({ bookId: newBook.id });
  assert.strictEqual(byBook.split('\r\n').length, 1, '空账本导出仅表头');

  return 13;
}

module.exports = { name: 'CSV 数据导出', run: run };
