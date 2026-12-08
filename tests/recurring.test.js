// tests/recurring.test.js - 周期记账规则与到期生成
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  global.wx = mock.createMemory();
  const recurring = require('../utils/recurring-store.js');
  const storage = require('../utils/storage.js');
  const bookStore = require('../utils/book-store.js');
  const accountStore = require('../utils/account-store.js');

  const bookId = bookStore.DEFAULT_BOOK_ID;
  const accountId = accountStore.getDefaultAccountId(bookId);

  const rule = recurring.addRule({
    amount: 150000, type: 'expense', category: 'housing', note: '房租',
    day: 5, bookId: bookId, accountId: accountId
  });
  assert.ok(rule && rule.id.indexOf('rule_') === 0, '新增规则');
  assert.strictEqual(recurring.getRules().length, 1, '规则数 1');
  assert.strictEqual(recurring.addRule({ amount: 0, day: 5 }), null, '非法金额拒绝');
  assert.strictEqual(recurring.addRule({ amount: 100, day: 30 }), null, '非法日期拒绝');

  assert.strictEqual(recurring.generateDue(new Date(2026, 11, 3)), 0, '未到日期不生成');
  assert.strictEqual(recurring.generateDue(new Date(2026, 11, 5)), 1, '到日期生成一条');
  assert.strictEqual(storage.getRecords().length, 1, '生成一条记录');
  const generated = storage.getRecords()[0];
  assert.strictEqual(generated.source, 'recurring', '记录标记来源');
  assert.strictEqual(generated.ruleId, rule.id, '记录关联规则');
  assert.strictEqual(generated.date, '2026-12-05', '生成日期为规则日');
  assert.ok(generated.bookId === bookId && generated.accountId === accountId, '归属正确');

  assert.strictEqual(recurring.generateDue(new Date(2026, 11, 20)), 0, '同月不重复生成');
  assert.strictEqual(recurring.generateDue(new Date(2027, 0, 6)), 1, '次月再次生成');
  assert.strictEqual(storage.getRecords().length, 2, '共两条记录');

  recurring.updateRule(rule.id, { enabled: false });
  assert.strictEqual(recurring.generateDue(new Date(2027, 1, 6)), 0, '停用后不生成');
  recurring.updateRule(rule.id, { enabled: true, day: 10 });
  assert.strictEqual(recurring.getRule(rule.id).day, 10, '更新日期生效');
  assert.strictEqual(recurring.generateDue(new Date(2027, 1, 11)), 1, '新日期生成');

  const updated = recurring.updateRule(rule.id, { day: 40 });
  assert.strictEqual(updated, null, '非法更新被拒');
  assert.strictEqual(recurring.getRule(rule.id).day, 10, '非法更新不改原值');

  assert.strictEqual(recurring.removeRule(rule.id), true, '删除规则');
  assert.strictEqual(recurring.removeRule(rule.id), false, '重复删除返回 false');
  assert.strictEqual(recurring.getRules().length, 0, '规则已清空');

  const book2 = bookStore.addBook('旅行');
  recurring.addRule({ amount: 1000, day: 1, bookId: book2.id });
  assert.strictEqual(recurring.getRules().length, 1, '新账本规则');
  assert.strictEqual(recurring.removeRulesOfBook(book2.id), true, '清理账本规则');
  assert.strictEqual(recurring.getRules().length, 0, '规则已清理');

  return 25;
}

module.exports = { name: '周期记账与到期生成', run: run };
