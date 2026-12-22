// tests/backup.test.js - 本地备份与恢复的纯逻辑
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  global.wx = mock.createMemory();
  const backup = require('../utils/backup.js');

  // 初始：无任何数据时快照的 data 为空
  const empty = backup.buildSnapshot(new Date(2026, 11, 15, 10, 30));
  assert.strictEqual(empty.format, 'ledger-backup', '格式标识正确');
  assert.strictEqual(empty.version, 1, '版本号为 1');
  assert.deepStrictEqual(empty.data, {}, '无数据时 data 为空');

  // 写入各类数据后，快照应完整覆盖白名单键
  const records = [{ id: 'txn_1', amount: 3550, type: 'expense', date: '2026-12-15' }];
  const books = { books: [{ id: 'book_default', name: '默认账本' }], currentBookId: 'book_default' };
  wx.setStorageSync('ledger_records_v1', records);
  wx.setStorageSync('ledger_books_v1', books);
  wx.setStorageSync('ledger_budget_v1', { 'book_default|2026-12': 200000 });
  wx.setStorageSync('unknown_key', 'should-not-backup');

  const snapshot = backup.buildSnapshot(new Date(2026, 11, 15, 10, 30));
  assert.deepStrictEqual(snapshot.data.ledger_records_v1, records, '备份包含记录');
  assert.deepStrictEqual(snapshot.data.ledger_books_v1, books, '备份包含账本');
  assert.strictEqual(snapshot.data.ledger_budget_v1['book_default|2026-12'], 200000, '备份包含预算');
  assert.strictEqual(snapshot.data.unknown_key, undefined, '不备份未知键');
  assert.strictEqual(Object.keys(snapshot.data).length, 3, '只备份实际存在的白名单键');

  // 序列化 → 解析往返
  const text = backup.serialize(snapshot);
  assert.strictEqual(typeof text, 'string', '序列化为字符串');
  const parsed = backup.parseBackup(text);
  assert.strictEqual(parsed.ok, true, '自身备份可解析');
  assert.deepStrictEqual(parsed.snapshot.data.ledger_records_v1, records, '往返后记录一致');

  // 损坏输入
  assert.strictEqual(backup.parseBackup('').ok, false, '空文本拒绝');
  assert.strictEqual(backup.parseBackup('not json').ok, false, '非 JSON 拒绝');
  assert.strictEqual(backup.parseBackup('{"format":"other"}').ok, false, '非本应用备份拒绝');
  assert.strictEqual(backup.parseBackup(JSON.stringify({ format: 'ledger-backup', version: 99, data: {} })).ok, false, '版本不兼容拒绝');
  assert.strictEqual(backup.parseBackup(JSON.stringify({ format: 'ledger-backup', version: 1, data: [] })).ok, false, '数组 data 拒绝');
  assert.strictEqual(backup.parseBackup(JSON.stringify({ format: 'ledger-backup', version: 1, data: { unknown: 1 } })).ok, true, '未知键被忽略但仍可解析');

  // parse 只保留白名单键
  const withUnknown = backup.parseBackup(JSON.stringify({
    format: 'ledger-backup', version: 1, data: { ledger_records_v1: records, evil: 'x' }
  }));
  assert.deepStrictEqual(Object.keys(withUnknown.snapshot.data), ['ledger_records_v1'], '解析后仅白名单键');

  // 覆盖恢复：先清空再写入
  wx.setStorageSync('ledger_records_v1', []);
  const replaced = backup.applySnapshot(snapshot, 'replace');
  assert.strictEqual(replaced.ok, true, '覆盖模式成功');
  assert.deepStrictEqual(wx.getStorageSync('ledger_records_v1'), records, '覆盖后记录恢复');
  assert.strictEqual(wx.getStorageSync('ledger_budget_v1')['book_default|2026-12'], 200000, '覆盖后预算恢复');

  // 合并模式：已有键不被覆盖，缺失键补齐
  wx.setStorageSync('ledger_records_v1', [{ id: 'local', amount: 100 }]);
  wx.setStorageSync('ledger_books_v1', '');
  const merged = backup.applySnapshot(snapshot, 'merge');
  assert.strictEqual(merged.ok, true, '合并模式成功');
  assert.deepStrictEqual(wx.getStorageSync('ledger_records_v1'), [{ id: 'local', amount: 100 }, ...records], '保留本机记录并补齐缺失记录');
  assert.deepStrictEqual(wx.getStorageSync('ledger_books_v1'), books, '缺失账本被补齐');

  // 损坏的记录数组不写入，已有的合法数据不被破坏
  const safeRecords = [{ id: 'keep', amount: 900 }];
  wx.setStorageSync('ledger_records_v1', safeRecords);
  const badRecords = { format: 'ledger-backup', version: 1, data: { ledger_records_v1: 'not-array' } };
  backup.applySnapshot(badRecords, 'replace');
  assert.deepStrictEqual(wx.getStorageSync('ledger_records_v1'), safeRecords, '非数组记录不写入，原数据保留');

  // 时间戳格式
  assert.strictEqual(backup.stamp(new Date(2026, 0, 2, 3, 4)), '20260102-0304', '时间戳补零正确');

  return 26;
}

module.exports = { name: '备份与恢复', run: run };
