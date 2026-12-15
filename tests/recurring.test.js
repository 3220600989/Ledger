// tests/recurring.test.js - 周期记账规则与到期生成
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  global.wx = mock.createMemory();
  const recurring = require('../utils/recurring-store.js');
  const storage = require('../utils/storage.js');
  const bookStore = require('../utils/book-store.js');
  const accountStore = require('../utils/account-store.js');
  let count = 0;

  function eq(actual, expected, message) {
    assert.strictEqual(actual, expected, message);
    count += 1;
  }
  function ok(value, message) {
    assert.ok(value, message);
    count += 1;
  }

  const bookId = bookStore.DEFAULT_BOOK_ID;
  const accountId = accountStore.getDefaultAccountId(bookId);

  const rule = recurring.addRule({
    amount: 150000, type: 'expense', category: 'housing', note: '房租',
    day: 5, bookId: bookId, accountId: accountId,
    createdAt: new Date(2026, 11, 1).getTime()
  });
  ok(rule && rule.id.indexOf('rule_') === 0, '新增规则');
  eq(recurring.getRules().length, 1, '规则数 1');
  eq(recurring.addRule({ amount: 0, day: 5 }), null, '非法金额拒绝');
  eq(recurring.addRule({ amount: 100, day: 30 }), null, '非法日期拒绝');

  eq(recurring.generateDue(new Date(2026, 11, 3)), 0, '未到日期不生成');
  eq(recurring.generateDue(new Date(2026, 11, 5)), 1, '到日期生成一条');
  eq(storage.getRecords().length, 1, '生成一条记录');
  const generated = storage.getRecords()[0];
  eq(generated.source, 'recurring', '记录标记来源');
  eq(generated.ruleId, rule.id, '记录关联规则');
  eq(generated.date, '2026-12-05', '生成日期为规则日');
  ok(generated.bookId === bookId && generated.accountId === accountId, '归属正确');

  eq(recurring.generateDue(new Date(2026, 11, 20)), 0, '同月不重复生成');
  eq(recurring.generateDue(new Date(2027, 0, 6)), 1, '次月再次生成');
  eq(storage.getRecords().length, 2, '共两条记录');

  recurring.updateRule(rule.id, { enabled: false });
  eq(recurring.generateDue(new Date(2027, 1, 6)), 0, '停用后不生成');
  recurring.updateRule(rule.id, { enabled: true, day: 10 });
  eq(recurring.getRule(rule.id).day, 10, '更新日期生效');
  eq(recurring.generateDue(new Date(2027, 1, 11)), 1, '新日期生成');

  const updated = recurring.updateRule(rule.id, { day: 40 });
  eq(updated, null, '非法更新被拒');
  eq(recurring.getRule(rule.id).day, 10, '非法更新不改原值');

  eq(recurring.removeRule(rule.id), true, '删除规则');
  eq(recurring.removeRule(rule.id), false, '重复删除返回 false');
  eq(recurring.getRules().length, 0, '规则已清空');

  const book2 = bookStore.addBook('旅行');
  recurring.addRule({ amount: 1000, day: 1, bookId: book2.id });
  eq(recurring.getRules().length, 1, '新账本规则');
  eq(recurring.removeRulesOfBook(book2.id), true, '清理账本规则');
  eq(recurring.getRules().length, 0, '规则已清理');

  // 辅助函数：月份解析与推进
  eq(recurring.monthKeyOf(new Date(2026, 0, 1)), '2026-01', '月份 key 补零');
  eq(recurring.parseMonthKey('2026-12').month, 12, '解析合法月份');
  eq(recurring.parseMonthKey('bad'), null, '解析非法月份返回 null');
  const shifted = recurring.shiftMonth(2026, 12, 1);
  ok(shifted.year === 2027 && shifted.month === 1, '跨年月份推进');
  eq(recurring.diffMonths(2026, 12, 2027, 1), 1, '月份差计算');

  // 漏月补记：整月未打开，下次打开补齐所有漏掉的月份
  global.wx = mock.createMemory();
  const backupRule = recurring.addRule({
    amount: 150000, type: 'expense', category: 'housing', note: '房租',
    day: 5, bookId: bookStore.DEFAULT_BOOK_ID,
    accountId: accountStore.getDefaultAccountId(bookStore.DEFAULT_BOOK_ID),
    createdAt: new Date(2026, 7, 1).getTime()
  });
  eq(recurring.generateDue(new Date(2026, 10, 20)), 4, '漏掉 8/9/10/11 四个月全部补齐');
  const caughtUp = storage.getRecords();
  eq(caughtUp.length, 4, '生成四条补记记录');
  ok(caughtUp.some((item) => item.date === '2026-08-05'), '补记包含 8 月');
  ok(caughtUp.some((item) => item.date === '2026-11-05'), '补记包含 11 月');
  eq(recurring.getRule(backupRule.id).lastGeneratedMonth, '2026-11', '进度更新到当前月');
  eq(recurring.generateDue(new Date(2026, 10, 25)), 0, '重复打开不重复生成');

  // 当月未到规则日：补历史月，跳过当月，进度停在上个已生成月
  global.wx = mock.createMemory();
  const lateRule = recurring.addRule({
    amount: 1000, day: 20, bookId: bookStore.DEFAULT_BOOK_ID,
    accountId: accountStore.getDefaultAccountId(bookStore.DEFAULT_BOOK_ID),
    createdAt: new Date(2026, 8, 1).getTime()
  });
  eq(recurring.generateDue(new Date(2026, 10, 10)), 2, '补 9/10 月，当月未到期跳过');
  eq(recurring.getRule(lateRule.id).lastGeneratedMonth, '2026-10', '进度停在 10 月');
  eq(recurring.generateDue(new Date(2026, 10, 20)), 1, '当月到期后补上');

  // 补记上限：规则搁置多年只补最近设定的月数
  global.wx = mock.createMemory();
  recurring.addRule({
    amount: 100, day: 5, bookId: bookStore.DEFAULT_BOOK_ID,
    accountId: accountStore.getDefaultAccountId(bookStore.DEFAULT_BOOK_ID),
    createdAt: new Date(2020, 0, 1).getTime()
  });
  eq(recurring.generateDue(new Date(2026, 10, 20)), recurring.MAX_CATCHUP_MONTHS, '补记受上限约束');

  // 记录级去重：进度标记丢失但记录仍在时不重复生成
  global.wx = mock.createMemory();
  const dedupeRule = recurring.addRule({
    amount: 200, day: 5, bookId: bookStore.DEFAULT_BOOK_ID,
    accountId: accountStore.getDefaultAccountId(bookStore.DEFAULT_BOOK_ID),
    createdAt: new Date(2026, 9, 1).getTime()
  });
  eq(recurring.generateDue(new Date(2026, 10, 20)), 2, '首次补齐 10/11 两条');
  const ruleKey = 'ledger_recurring_v1';
  const storedRules = wx.getStorageSync(ruleKey);
  storedRules[0].lastGeneratedMonth = '';
  wx.setStorageSync(ruleKey, storedRules);
  eq(recurring.generateDue(new Date(2026, 10, 20)), 0, '标记丢失但记录存在不重复');
  eq(storage.getRecords().length, 2, '记录数仍为两条');

  return count;
}

module.exports = { name: '周期记账与到期生成', run: run };
