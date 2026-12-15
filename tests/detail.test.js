// tests/detail.test.js - 账单详情数据组装
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  global.wx = mock.createMemory();
  global.Component = function registerComponent() {};

  // 准备账本与账户基础数据
  wx.setStorageSync('ledger_books_v1', {
    books: [{ id: 'book_default', name: '默认账本' }],
    currentBookId: 'book_default'
  });
  wx.setStorageSync('ledger_accounts_v1', {
    accounts: [{ id: 'acct_wechat', bookId: 'book_default', name: '微信', type: 'other', createdAt: 1 }]
  });

  const detail = require('../pages/detail/detail.js');

  // 空记录返回 null
  assert.strictEqual(detail.buildDetail(null), null, '空记录返回 null');

  // 支出记录
  const base = Date.UTC(2026, 11, 15, 3, 30);
  const expense = detail.buildDetail({
    id: 'txn_1', amount: 3550, type: 'expense', category: 'food', note: '牛肉面',
    date: '2026-12-15', bookId: 'book_default', accountId: 'acct_wechat',
    source: '', ruleId: '', createdAt: base, updatedAt: base
  });
  assert.strictEqual(expense.amountText, '-35.50', '支出金额带负号');
  assert.strictEqual(expense.isIncome, false, '标记为支出');
  assert.strictEqual(expense.typeText, '支出', '类型文案支出');
  assert.strictEqual(expense.categoryName, '餐饮', '分类名');
  assert.strictEqual(expense.bookName, '默认账本', '账本名');
  assert.strictEqual(expense.accountName, '微信', '账户名');
  assert.strictEqual(expense.sourceText, '手动记录', '手动来源');
  assert.strictEqual(expense.isRecurring, false, '非周期');
  assert.ok(expense.createdText.indexOf('2026-12-15') === 0, '创建时间格式化');

  // 收入 + 周期记录
  const income = detail.buildDetail({
    id: 'txn_2', amount: 500000, type: 'income', category: 'salary', note: '',
    date: '2026-12-01', bookId: 'book_default', accountId: 'acct_wechat',
    source: 'recurring', ruleId: 'rule_salary', createdAt: base, updatedAt: base
  });
  assert.strictEqual(income.amountText, '+5000.00', '收入金额带正号');
  assert.strictEqual(income.isIncome, true, '标记为收入');
  assert.strictEqual(income.note, '工资', '空备注回退到分类名');
  assert.strictEqual(income.sourceText, '周期记账自动生成', '周期来源文案');
  assert.strictEqual(income.isRecurring, true, '标记为周期');
  assert.strictEqual(income.ruleId, 'rule_salary', '保留规则 ID');

  // 未知账户回退显示
  const orphan = detail.buildDetail({
    id: 'txn_3', amount: 100, type: 'expense', category: 'food', note: '',
    date: '2026-12-01', bookId: 'book_default', accountId: 'acct_missing'
  });
  assert.strictEqual(orphan.accountName, '现金', '未知账户回退为现金');
  assert.strictEqual(orphan.updatedText, '', '无更新时间返回空');

  // 转账记录详情
  const transferDetail = detail.buildDetail({
    id: 'tr_1', amount: 8800, type: 'transfer', category: 'transfer', note: '还款',
    date: '2026-12-15', bookId: 'book_default', accountId: 'acct_wechat',
    fromAccountId: 'acct_wechat', toAccountId: 'acct_card',
    createdAt: base, updatedAt: base
  });
  assert.strictEqual(transferDetail.typeText, '转账', '转账类型文案');
  assert.strictEqual(transferDetail.isTransfer, true, '标记为转账');
  assert.strictEqual(transferDetail.amountText, '88.00', '转账金额不带正负号');
  assert.strictEqual(transferDetail.categoryIcon, '🔁', '转账图标');
  assert.strictEqual(transferDetail.sourceText, '账户间转账', '转账来源文案');
  assert.ok(transferDetail.accountName.indexOf('→') >= 0, '账户显示转出转入');

  // 时间格式化边界
  assert.strictEqual(detail.formatTime(0), '', '零时间戳返回空');
  assert.strictEqual(detail.formatTime(-1), '', '负时间戳返回空');

  return 26;
}

module.exports = { name: '账单详情组装', run: run };
