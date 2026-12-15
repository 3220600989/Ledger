// tests/views.test.js - 首页视图纯函数：趋势、分类占比、金额缩写
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  global.wx = mock.createMemory();
  global.Component = function registerComponent() {};
  const views = require('../pages/index/index.js');
  const add = require('../pages/add/add.js');

  const records = [
    { date: '2026-12-01', type: 'income', amount: 350000 },
    { date: '2026-12-02', type: 'expense', amount: 3550, category: 'food' },
    { date: '2026-12-03', type: 'expense', amount: 1200, category: 'transport' },
    { date: '2026-11-15', type: 'expense', amount: 26800, category: 'shopping' }
  ];

  const trend = views.buildTrend(2026, 12, records);
  assert.strictEqual(trend.length, 6, '近 6 个月');
  assert.strictEqual(trend[5].label, '12月', '末月为当前月');
  assert.strictEqual(trend[5].income, 350000, '当前月收入汇总');
  assert.strictEqual(trend[5].expense, 4750, '当前月支出汇总');
  assert.strictEqual(trend[4].expense, 26800, '上月支出汇总');
  assert.ok(trend[5].incomeHeight >= 4 && trend[5].incomeHeight <= 150, '柱高在范围内');

  // 12 个月模式：默认 6 之外的可选项
  const trend12 = views.buildTrend(2026, 12, records, 12);
  assert.strictEqual(trend12.length, 12, '近 12 个月');
  assert.strictEqual(trend12[11].label, '12月', '末月为当前月');
  assert.strictEqual(trend12[0].label, '1月', '首月为一月');
  assert.strictEqual(trend12[11].income, 350000, '12 个月模式汇总正确');
  assert.strictEqual(views.buildTrend(2026, 12, records, 99).length, 6, '非法月数回退 6 个月');

  // 转账不计入收支统计
  const withTransfer = views.buildTrend(2026, 12, records.concat([
    { date: '2026-12-10', type: 'transfer', amount: 999999 }
  ]), 6);
  assert.strictEqual(withTransfer[5].income, 350000, '转账不虚增收入');
  assert.strictEqual(withTransfer[5].expense, 4750, '转账不虚增支出');

  const stats = views.buildCategoryStats(records);
  assert.strictEqual(stats.length, 3, '三个支出分类');
  assert.strictEqual(stats[0].amount, 26800, '按金额降序');
  const pctSum = stats.reduce((sum, item) => sum + item.pct, 0);
  assert.ok(pctSum >= 99 && pctSum <= 101, '占比合计约 100');
  assert.strictEqual(stats[0].barWidth, stats[0].pct, '条形宽度等于占比');
  assert.strictEqual(stats[0].amountText, '268.00', '金额格式化为元');

  assert.strictEqual(trend[5].incomeShort, '3.5k', '趋势中 12 月收入显示为 3.5k');
  assert.strictEqual(views.shortAmount(350000), '3.5k', '3500 元显示为 3.5k');
  assert.strictEqual(views.shortAmount(1000000), '1w', '万元显示为 w');
  assert.strictEqual(views.shortAmount(1500000), '1.5w', '过万保留一位小数');
  assert.strictEqual(views.shortAmount(100000), '1k', '千元显示为 k，去掉多余的 .0');
  assert.strictEqual(views.shortAmount(12345), '123', '千元以下显示为元');

  // 编辑保存构造的记录需带上来源元数据，避免周期记账标记丢失
  const edited = add.buildEditedRecord('txn_1', {
    amount: 4000, type: 'expense', category: 'food', note: '改', date: '2026-12-06',
    bookId: 'book_default', accountId: 'account_cash_book_default',
    source: 'recurring', ruleId: 'rule_rent'
  });
  assert.strictEqual(edited.id, 'txn_1', '编辑记录带原 ID');
  assert.strictEqual(edited.amount, 4000, '编辑记录更新金额');
  assert.strictEqual(edited.source, 'recurring', '编辑记录保留来源');
  assert.strictEqual(edited.ruleId, 'rule_rent', '编辑记录保留规则 ID');

  return 26;
}

module.exports = { name: '首页视图纯函数', run: run };
