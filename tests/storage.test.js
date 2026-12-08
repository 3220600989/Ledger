// tests/storage.test.js - storage.js 四个函数
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  global.wx = mock.createMemory();
  const storage = require('../utils/storage.js');

  assert.deepStrictEqual(storage.getRecords(), [], '初始无记录');

  const first = storage.saveRecord({
    amount: 3550, type: 'expense', category: 'food', note: '午饭', date: '2026-12-06'
  });
  assert.ok(first.id && first.id.indexOf('txn_') === 0, '自动生成 ID');
  assert.strictEqual(first.amount, 3550, '金额以分保存');
  assert.strictEqual(storage.getRecords().length, 1, '保存后有一条');

  const second = storage.saveRecord({
    amount: 1200, type: 'income', category: 'salary', note: '工资', date: '2026-11-01'
  });
  assert.notStrictEqual(second.id, first.id, '两次保存 ID 不同');

  const updated = storage.saveRecord({
    id: first.id, amount: 4000, type: 'expense', category: 'food', note: '改', date: '2026-12-06'
  });
  assert.strictEqual(updated.amount, 4000, '同 ID 更新金额');
  assert.strictEqual(updated.createdAt, first.createdAt, '更新保留 createdAt');
  assert.strictEqual(storage.getRecords().length, 2, '更新不新增');

  assert.strictEqual(storage.getMonthRecords(2026, 12).length, 1, '12 月一条');
  assert.strictEqual(storage.getMonthRecords(2026, 11).length, 1, '11 月一条');
  assert.strictEqual(storage.getMonthRecords(2026, 13).length, 0, '非法月份返回空');
  assert.strictEqual(storage.getMonthRecords('x', 1).length, 0, '非法年份返回空');

  assert.strictEqual(storage.deleteRecord(first.id), true, '删除存在记录返回 true');
  assert.strictEqual(storage.deleteRecord(first.id), false, '重复删除返回 false');
  assert.strictEqual(storage.getRecords().length, 1, '删除后剩一条');

  return 16;
}

module.exports = { name: 'storage.js 四个函数', run: run };
