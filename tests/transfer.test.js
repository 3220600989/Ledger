// tests/transfer.test.js - 账户转账与余额计算
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  global.wx = mock.createMemory();
  const transfer = require('../utils/transfer.js');
  const storage = require('../utils/storage.js');

  // 校验：合法转账
  const good = transfer.validateTransfer({
    amount: '100.50', fromAccountId: 'acc_a', toAccountId: 'acc_b', date: '2026-12-15'
  });
  assert.strictEqual(good.valid, true, '合法转账通过');
  assert.strictEqual(good.cents, 10050, '金额转分');

  // 校验：同账户、缺账户、未来日期、非法金额
  assert.strictEqual(transfer.validateTransfer({ amount: '10', fromAccountId: 'a', toAccountId: 'a', date: '2026-12-15' }).errors.account, '转出与转入账户不能相同', '同账户拒绝');
  assert.ok(transfer.validateTransfer({ amount: '10', fromAccountId: '', toAccountId: 'b', date: '2026-12-15' }).errors.account, '缺账户拒绝');
  assert.ok(transfer.validateTransfer({ amount: '10', fromAccountId: 'a', toAccountId: 'b', date: '2099-01-01' }).errors.date, '未来日期拒绝');
  assert.ok(transfer.validateTransfer({ amount: '0', fromAccountId: 'a', toAccountId: 'b', date: '2026-12-15' }).errors.amount, '零金额拒绝');
  assert.ok(transfer.validateTransfer({ amount: '1.234', fromAccountId: 'a', toAccountId: 'b', date: '2026-12-15' }).errors.amount, '三位小数拒绝');

  // 余额计算：收支 + 转账双向
  const records = [
    { type: 'income', amount: 500000, accountId: 'acc_a' },
    { type: 'expense', amount: 10000, accountId: 'acc_a' },
    { type: 'transfer', amount: 50000, fromAccountId: 'acc_a', toAccountId: 'acc_b' },
    { type: 'income', amount: 20000, accountId: 'acc_b' }
  ];
  const balances = transfer.computeBalances(records);
  assert.strictEqual(balances.acc_a, 500000 - 10000 - 50000, '转出账户扣减正确');
  assert.strictEqual(balances.acc_b, 50000 + 20000, '转入账户增加正确');
  assert.deepStrictEqual(transfer.computeBalances([]), {}, '空记录返回空对象');

  // 保存转账：只生成一条 transfer 记录
  const saved = transfer.saveTransfer({
    amount: '88.00', fromAccountId: 'acc_a', toAccountId: 'acc_b',
    date: '2026-12-15', note: '还款', bookId: 'book_default'
  });
  assert.strictEqual(saved.success, true, '转账保存成功');
  const all = storage.getRecords();
  assert.strictEqual(all.length, 1, '只生成一条记录');
  assert.strictEqual(all[0].type, 'transfer', '类型为 transfer');
  assert.strictEqual(all[0].amount, 8800, '金额以分保存');
  assert.strictEqual(all[0].fromAccountId, 'acc_a', '记录转出账户');
  assert.strictEqual(all[0].toAccountId, 'acc_b', '记录转入账户');
  assert.strictEqual(all[0].note, '还款', '备注保存');

  // 非法转账不写入
  const before = storage.getRecords().length;
  const bad = transfer.saveTransfer({ amount: '-1', fromAccountId: 'a', toAccountId: 'b', date: '2026-12-15' });
  assert.strictEqual(bad.success, false, '非法转账被拒绝');
  assert.strictEqual(storage.getRecords().length, before, '拒绝后不新增记录');

  // 转账记录被统计层排除的契约：computeBalances 计入，但纯收支汇总函数不计
  // （index.js 的 buildTrend 排除 transfer 由 views.test.js 覆盖）
  assert.strictEqual(transfer.computeBalances(storage.getRecords()).acc_a, -8800, '转账后转出账户为负');

  return 16;
}

module.exports = { name: '账户转账与余额', run: run };
