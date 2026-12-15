// tests/budget.test.js - 按账本 + 月份隔离的预算
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  global.wx = mock.createMemory();
  const budget = require('../utils/budget-store.js');
  const KEY = 'ledger_budget_v1';
  let count = 0;

  function eq(actual, expected, message) {
    assert.strictEqual(actual, expected, message);
    count += 1;
  }

  // 基本月份 key 与非法参数
  eq(budget.monthKey(2026, 12), '2026-12', '月份 key 格式');
  eq(budget.monthKey(2026, 13), '', '非法月份 key 为空');
  eq(budget.getMonthBudget(2026, 12), 0, '未设置为 0');

  eq(budget.setMonthBudget(2026, 12, 200000), true, '默认账本设置成功');
  eq(budget.getMonthBudget(2026, 12), 200000, '默认账本读取一致');
  eq(budget.getMonthBudget(2026, 11), 0, '其他月份不受影响');

  eq(budget.setMonthBudget(2026, 13, 100), false, '非法月份拒绝');
  eq(budget.setMonthBudget(2026, 1, -1), false, '负数拒绝');
  eq(budget.setMonthBudget(2026, 1, 0), false, '零拒绝');

  eq(budget.clearMonthBudget(2026, 12), true, '清除成功');
  eq(budget.clearMonthBudget(2026, 12), false, '重复清除返回 false');
  eq(budget.getMonthBudget(2026, 12), 0, '清除后为 0');

  // 账本隔离：同一月份不同账本互不影响
  eq(budget.setMonthBudget(2026, 12, 100000, 'book_travel'), true, '旅行账本设置成功');
  eq(budget.getMonthBudget(2026, 12, 'book_travel'), 100000, '旅行账本读取一致');
  eq(budget.getMonthBudget(2026, 12, 'book_default'), 0, '默认账本不受旅行账本影响');
  eq(budget.getMonthBudget(2026, 12), 0, '省略账本按默认账本读取');

  eq(budget.setMonthBudget(2026, 12, 50000), true, '默认账本独立设置成功');
  eq(budget.getMonthBudget(2026, 12, 'book_travel'), 100000, '旅行账本不受默认账本影响');
  eq(budget.getMonthBudget(2026, 12, 'book_default'), 50000, '默认账本读取一致');

  eq(budget.clearMonthBudget(2026, 12, 'book_travel'), true, '清除旅行账本预算成功');
  eq(budget.getMonthBudget(2026, 12, 'book_travel'), 0, '旅行账本清除后为 0');
  eq(budget.getMonthBudget(2026, 12, 'book_default'), 50000, '清除旅行账本不影响默认账本');

  // 删除账本时按账本批量清理
  eq(budget.setMonthBudget(2026, 11, 8888, 'book_travel'), true, '旅行账本另一月份设置成功');
  eq(budget.clearBookBudgets('book_travel'), 1, '清除旅行账本全部预算返回条数');
  eq(budget.getMonthBudget(2026, 11, 'book_travel'), 0, '旅行账本另一月份已清除');
  eq(budget.getMonthBudget(2026, 12, 'book_default'), 50000, '批量清除不影响默认账本');

  // 历史遗留数据迁移：纯月份键归属默认账本
  global.wx = mock.createMemory();
  wx.setStorageSync(KEY, { '2026-10': 7777 });
  eq(budget.getMonthBudget(2026, 10), 7777, '遗留键迁移后默认账本可读');
  eq(budget.getMonthBudget(2026, 10, 'book_default'), 7777, '遗留键显式默认账本可读');
  const migrated = wx.getStorageSync(KEY);
  eq(migrated['2026-10'], undefined, '遗留键已移除');
  eq(migrated['book_default|2026-10'], 7777, '遗留键迁移到复合键');

  // 迁移时新值优先，避免覆盖用户已设置的账本预算
  global.wx = mock.createMemory();
  wx.setStorageSync(KEY, { '2026-09': 1111, 'book_default|2026-09': 2222 });
  eq(budget.getMonthBudget(2026, 9), 2222, '迁移时新键优先于遗留键');
  const resolved = wx.getStorageSync(KEY);
  eq(resolved['2026-09'], undefined, '冲突的遗留键被清除');
  eq(resolved['book_default|2026-09'], 2222, '新键保留原值');

  return count;
}

module.exports = { name: 'budget-store 按账本月预算', run: run };
