// tests/book-account.test.js - 账本/账户存储与老数据迁移
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  global.wx = mock.createMemory();
  const bookStore = require('../utils/book-store.js');
  const accountStore = require('../utils/account-store.js');
  const storage = require('../utils/storage.js');

  const books = bookStore.getBooks();
  assert.strictEqual(books.length, 1, '默认账本存在');
  assert.strictEqual(books[0].id, bookStore.DEFAULT_BOOK_ID, '默认账本 ID');
  assert.strictEqual(bookStore.getCurrentBookId(), bookStore.DEFAULT_BOOK_ID, '当前账本为默认');

  const newBook = bookStore.addBook('旅行');
  assert.ok(newBook && newBook.id.indexOf('book_') === 0, '新增账本');
  assert.strictEqual(bookStore.addBook('旅行'), null, '重名账本拒绝');
  assert.strictEqual(bookStore.addBook('   '), null, '空名账本拒绝');
  assert.strictEqual(bookStore.getBooks().length, 2, '账本数增加');

  const defaultAccount = accountStore.getDefaultAccountId(newBook.id);
  assert.ok(defaultAccount, '新账本自动有账户');
  assert.strictEqual(accountStore.getAccounts(newBook.id).length, 1, '默认账户只有一个');
  accountStore.getDefaultAccountId(bookStore.DEFAULT_BOOK_ID);
  assert.strictEqual(accountStore.getAccounts(bookStore.DEFAULT_BOOK_ID).length, 1, '默认账本懒创建账户');

  const newAccount = accountStore.addAccount(newBook.id, '银行卡', 'bank');
  assert.ok(newAccount, '新增账户');
  assert.strictEqual(accountStore.addAccount(newBook.id, '银行卡'), null, '重名账户拒绝');
  assert.strictEqual(accountStore.getAccounts(newBook.id).length, 2, '账户数增加');

  assert.strictEqual(bookStore.setCurrentBookId(newBook.id), true, '切换账本成功');
  assert.strictEqual(bookStore.setCurrentBookId('not_exist'), false, '切换不存在的账本失败');
  assert.strictEqual(bookStore.getCurrentBookId(), newBook.id, '当前账本更新');

  const rec = storage.saveRecord({
    amount: 1000, type: 'expense', category: 'food', note: '旅行午饭',
    date: '2026-12-06', bookId: newBook.id, accountId: newAccount.id
  });
  assert.strictEqual(storage.getBookRecords(newBook.id).length, 1, '按账本过滤记录');
  assert.strictEqual(storage.getBookRecords(bookStore.DEFAULT_BOOK_ID).length, 0, '其他账本无记录');

  const moved = storage.moveRecordsToBook(newBook.id, bookStore.DEFAULT_BOOK_ID, 'account_cash_book_default');
  assert.strictEqual(moved, 1, '迁移一条记录');
  assert.strictEqual(storage.getBookRecords(newBook.id).length, 0, '原账本记录已迁出');
  const migrated = storage.getRecords().find((item) => item.id === rec.id);
  assert.strictEqual(migrated.accountId, 'account_cash_book_default', '账户同步迁移');

  const defaultAccountId = accountStore.getDefaultAccountId(bookStore.DEFAULT_BOOK_ID);
  assert.strictEqual(accountStore.removeAccount(defaultAccountId), false, '最后一个账户不可删除');

  assert.strictEqual(bookStore.renameBook(newBook.id, '出差'), true, '账本改名');
  assert.strictEqual(accountStore.renameAccount(newAccount.id, '信用卡'), true, '账户改名');
  assert.strictEqual(bookStore.removeBook(bookStore.DEFAULT_BOOK_ID), false, '默认账本不可删除');
  assert.strictEqual(accountStore.removeAccountsOfBook(newBook.id), true, '清理账本下账户');
  assert.strictEqual(bookStore.removeBook(newBook.id), true, '删除非默认账本');
  assert.strictEqual(accountStore.getAccounts(newBook.id).length, 0, '账本账户已清理');
  assert.strictEqual(bookStore.setCurrentBookId(newBook.id), false, '已删账本不可切换');

  // 老数据迁移：无 bookId/accountId 的记录读取时补默认值
  wx.setStorageSync('ledger_records_v1', [
    { id: 'old-1', amount: 500, type: 'expense', category: 'food', note: '旧', date: '2026-12-01', createdAt: 1 }
  ]);
  const old = storage.getRecords()[0];
  assert.strictEqual(old.bookId, 'book_default', '老记录补默认账本');
  assert.strictEqual(old.accountId, 'account_cash_book_default', '老记录补默认账户');
  assert.strictEqual(old.images, undefined, '老记录不再补图片字段');

  // 删除账户时显式迁移记录（治本：不再产生孤儿）
  global.wx = mock.createMemory();
  const bookId = bookStore.DEFAULT_BOOK_ID;
  const cashId = accountStore.getDefaultAccountId(bookId);
  const bank = accountStore.addAccount(bookId, '银行卡', 'bank');
  const r1 = storage.saveRecord({ amount: 100, type: 'expense', bookId: bookId, accountId: bank.id });
  const r2 = storage.saveRecord({ amount: 200, type: 'expense', bookId: bookId, accountId: bank.id });
  const r3 = storage.saveRecord({ amount: 300, type: 'expense', bookId: bookId, accountId: cashId });
  assert.strictEqual(storage.moveRecordsToAccount(bank.id, cashId), 2, '迁移两条银行卡记录');
  assert.strictEqual(storage.moveRecordsToAccount(bank.id, cashId), 0, '重复迁移返回 0');
  const afterMove = storage.getRecords();
  assert.strictEqual(afterMove.find((item) => item.id === r1.id).accountId, cashId, '记录一已改账户');
  assert.strictEqual(afterMove.find((item) => item.id === r2.id).accountId, cashId, '记录二已改账户');
  assert.strictEqual(afterMove.find((item) => item.id === r3.id).accountId, cashId, '其他账户记录不变');
  assert.strictEqual(accountStore.removeAccount(bank.id), true, '账户删除成功');
  assert.strictEqual(accountStore.getAccount(bank.id), null, '账户定义已移除');

  // 启动时修复历史孤儿记录（治本：清理已产生的脏数据）
  const orphanId = 'acct_deleted_orphan';
  const r4 = storage.saveRecord({ amount: 400, type: 'expense', bookId: bookId, accountId: orphanId });
  assert.strictEqual(storage.getRecords().find((item) => item.id === r4.id).accountId, orphanId, '孤儿记录写入时保留原账户ID');
  assert.strictEqual(storage.repairOrphanAccounts(), 1, '修复一条孤儿记录');
  assert.strictEqual(storage.getRecords().find((item) => item.id === r4.id).accountId, cashId, '孤儿记录改到默认账户');
  assert.strictEqual(storage.repairOrphanAccounts(), 0, '重复修复返回 0');

  // 账户跨账本归属不一致也视为孤儿
  const otherBook = bookStore.addBook('修复测试账本');
  const otherCashId = accountStore.getDefaultAccountId(otherBook.id);
  const r5 = storage.saveRecord({ amount: 500, type: 'expense', bookId: otherBook.id, accountId: cashId });
  assert.strictEqual(storage.repairOrphanAccounts(), 1, '修复一条跨账本错配记录');
  assert.strictEqual(storage.getRecords().find((item) => item.id === r5.id).accountId, otherCashId, '错配记录改到本账本默认账户');

  return 36;
}

module.exports = { name: '账本账户与数据迁移', run: run };
