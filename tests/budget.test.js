// tests/budget.test.js - 按月预算
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  global.wx = mock.createMemory();
  const budget = require('../utils/budget-store.js');

  assert.strictEqual(budget.monthKey(2026, 12), '2026-12', '月份 key 格式');
  assert.strictEqual(budget.monthKey(2026, 13), '', '非法月份 key 为空');
  assert.strictEqual(budget.getMonthBudget(2026, 12), 0, '未设置为 0');

  assert.strictEqual(budget.setMonthBudget(2026, 12, 200000), true, '设置成功');
  assert.strictEqual(budget.getMonthBudget(2026, 12), 200000, '读取一致');
  assert.strictEqual(budget.getMonthBudget(2026, 11), 0, '其他月份不受影响');

  assert.strictEqual(budget.setMonthBudget(2026, 13, 100), false, '非法月份拒绝');
  assert.strictEqual(budget.setMonthBudget(2026, 1, -1), false, '负数拒绝');
  assert.strictEqual(budget.setMonthBudget(2026, 1, 0), false, '零拒绝');

  assert.strictEqual(budget.clearMonthBudget(2026, 12), true, '清除成功');
  assert.strictEqual(budget.clearMonthBudget(2026, 12), false, '重复清除返回 false');
  assert.strictEqual(budget.getMonthBudget(2026, 12), 0, '清除后为 0');

  return 12;
}

module.exports = { name: 'budget-store 月预算', run: run };
