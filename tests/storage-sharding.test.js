// tests/storage-sharding.test.js - 按月分片存储、老数据迁移与写入保护
const assert = require('assert');
const mock = require('./mock-wx.js');

function fresh() {
  global.wx = mock.createMemory();
  // 内存文件系统，供备份/恢复测试使用
  const files = {};
  wx.env = { USER_DATA_PATH: '/user' };
  wx.getFileSystemManager = function () {
    return {
      writeFileSync(path, text) { files[path] = text; },
      readFileSync(path) { return files[path]; }
    };
  };
  wx._files = files;
  // require 缓存会复用模块，删除后重新加载以隔离 lastWriteError 状态
  delete require.cache[require.resolve('../utils/storage.js')];
  delete require.cache[require.resolve('../utils/backup.js')];
  return require('../utils/storage.js');
}

function run() {
  // 1. 分片写入：不同月份落到不同 key，读时合并
  let storage = fresh();
  const a = storage.saveRecord({ amount: 100, type: 'expense', category: 'food', note: '一月', date: '2026-10-03' });
  const b = storage.saveRecord({ amount: 200, type: 'income', category: 'salary', note: '二月', date: '2026-11-05' });
  const c = storage.saveRecord({ amount: 300, type: 'expense', category: 'food', note: '三月', date: '2026-12-07' });
  assert.ok(a && b && c, '三条记录写入成功');
  assert.strictEqual(wx.getStorageSync('ledger_records_v1_2026-10').length, 1, '10 月分片一条');
  assert.strictEqual(wx.getStorageSync('ledger_records_v1_2026-11').length, 1, '11 月分片一条');
  assert.strictEqual(wx.getStorageSync('ledger_records_v1_2026-12').length, 1, '12 月分片一条');
  assert.deepStrictEqual(wx.getStorageSync('ledger_records_v1_index'), ['2026-10', '2026-11', '2026-12'], '索引按月份排序');
  assert.strictEqual(storage.getRecords().length, 3, '读取合并三个分片');
  assert.strictEqual(storage.getMonthRecords(2026, 11).length, 1, '按月份查询命中分片');

  // 2. 增量写：改金额只动当月分片，其他分片内容不变
  const beforeOct = JSON.stringify(wx.getStorageSync('ledger_records_v1_2026-10'));
  const beforeDec = JSON.stringify(wx.getStorageSync('ledger_records_v1_2026-12'));
  storage.saveRecord({ id: b.id, amount: 999, type: 'income', category: 'salary', note: '二月改', date: '2026-11-05' });
  assert.strictEqual(JSON.stringify(wx.getStorageSync('ledger_records_v1_2026-10')), beforeOct, '未涉及的 10 月分片未变');
  assert.strictEqual(JSON.stringify(wx.getStorageSync('ledger_records_v1_2026-12')), beforeDec, '未涉及的 12 月分片未变');
  assert.strictEqual(wx.getStorageSync('ledger_records_v1_2026-11')[0].amount, 999, '11 月分片已更新');

  // 3. 跨月改日期：旧月分片移除记录，新月分片新增
  storage.saveRecord({ id: b.id, amount: 999, type: 'income', category: 'salary', note: '改到一月', date: '2026-10-06' });
  assert.strictEqual(wx.getStorageSync('ledger_records_v1_2026-11').length, 0, '旧月分片清空');
  assert.strictEqual(wx.getStorageSync('ledger_records_v1_2026-10').length, 2, '新月分片增加');
  assert.deepStrictEqual(wx.getStorageSync('ledger_records_v1_index'), ['2026-10', '2026-12'], '索引移除空月份');
  assert.strictEqual(storage.getRecords().length, 3, '跨月修改后总数不变');

  // 4. 删除：对应分片移除记录
  storage.deleteRecord(a.id);
  assert.strictEqual(storage.getRecords().length, 2, '删除后剩两条');
  assert.strictEqual(wx.getStorageSync('ledger_records_v1_2026-10').length, 1, '删除记录从分片移除');

  // 5. 老数据迁移：单 key 数据启动后按月份拆分并删除老 key
  storage = fresh();
  const legacy = [
    { id: 'old_1', amount: 100, type: 'expense', category: 'food', note: '旧A', date: '2025-08-01', createdAt: 1, updatedAt: 1 },
    { id: 'old_2', amount: 200, type: 'expense', category: 'food', note: '旧B', date: '2025-08-20', createdAt: 2, updatedAt: 2 },
    { id: 'old_3', amount: 300, type: 'income', category: 'salary', note: '旧C', date: '2025-09-02', createdAt: 3, updatedAt: 3 }
  ];
  wx.setStorageSync('ledger_records_v1', legacy);
  assert.strictEqual(storage.getRecords().length, 3, '迁移前可读老数据');
  const migrated = storage.migrateIfNeeded();
  assert.strictEqual(migrated, true, '迁移执行成功');
  assert.strictEqual(wx.getStorageSync('ledger_records_v1'), '', '迁移后老 key 删除');
  assert.strictEqual(wx.getStorageSync('ledger_records_v1_2025-08').length, 2, '8 月分片两条');
  assert.strictEqual(wx.getStorageSync('ledger_records_v1_2025-09').length, 1, '9 月分片一条');
  assert.strictEqual(storage.getRecords().length, 3, '迁移后记录数不变');
  assert.strictEqual(storage.migrateIfNeeded(), true, '重复迁移幂等');

  // 6. 迁移前备份留底：静默备份不弹预览，文件含老数据
  storage = fresh();
  wx.setStorageSync('ledger_records_v1', [legacy[0]]);
  let opened = false;
  wx.openDocument = () => { opened = true; };
  const backup = require('../utils/backup.js');
  const silent = backup.silentBackup();
  assert.strictEqual(silent.success, true, '静默备份成功');
  assert.strictEqual(opened, false, '静默备份不弹文档预览');
  const fs = wx.getFileSystemManager();
  const text = fs.readFileSync(silent.path, 'utf8');
  assert.ok(text.indexOf('old_1') >= 0, '备份内容包含老记录');

  // 7. 写入失败保护：setStorageSync 抛错时 saveRecord 返回 null 且记录错误
  storage = fresh();
  const originalSet = wx.setStorageSync;
  wx.setStorageSync = function (key, value) {
    if (String(key).indexOf('ledger_records_v1_') === 0) {
      const err = new Error('setStorageSync:fail quota exceeded');
      throw err;
    }
    return originalSet.call(wx, key, value);
  };
  const failed = storage.saveRecord({ amount: 100, type: 'expense', category: 'food', note: '写不进', date: '2026-12-01' });
  assert.strictEqual(failed, null, '写入失败返回 null');
  assert.strictEqual(storage.getRecords().length, 0, '写入失败不产生记录');
  assert.strictEqual(storage.isQuotaError(storage.getLastWriteError()), true, '识别为空间不足');
  wx.setStorageSync = originalSet;

  // 8. 备份包含分片与索引，恢复后可还原
  storage = fresh();
  storage.saveRecord({ amount: 100, type: 'expense', category: 'food', note: '备份A', date: '2026-12-01' });
  storage.saveRecord({ amount: 200, type: 'expense', category: 'food', note: '备份B', date: '2026-11-01' });
  const backup2 = require('../utils/backup.js');
  const snapshot = backup2.buildSnapshot(new Date());
  assert.ok(snapshot.data.ledger_records_v1_index, '备份包含月份索引');
  assert.ok(snapshot.data.ledger_records_v1_2026_12 === undefined, '下划线月份键格式正确');
  assert.ok(snapshot.data['ledger_records_v1_2026-12'], '备份包含 12 月分片');
  const parsed = backup2.parseBackup(backup2.serialize(snapshot));
  assert.strictEqual(parsed.ok, true, '分片备份可解析');
  // 清空本机后恢复
  wx.clearStorageSync();
  const applied = backup2.applySnapshot(parsed.snapshot, 'replace');
  assert.strictEqual(applied.ok, true, '恢复成功');
  assert.strictEqual(storage.getRecords().length, 2, '恢复后两条记录都在');

  const original = storage.getRecords();
  const set = wx.setStorageSync;
  wx.setStorageSync = (key, value) => {
    if (key === 'ledger_records_v1_2027-01') throw new Error('quota exceeded');
    set(key, value);
  };
  assert.strictEqual(storage.saveRecord({ ...original[0], date: '2027-01-01' }), null);
  assert.deepStrictEqual(storage.getRecords(), original, '跨月写入失败还原旧月份');
  const invalid = { data: { ledger_records_v1_index: ['2026-12'] } };
  assert.strictEqual(backup2.applySnapshot(invalid, 'replace').ok, false);
  assert.deepStrictEqual(storage.getRecords(), original, '缺分片时拒绝清空');
  const extra = { ...original[0], id: 'more', date: '2027-01-01' };
  const incoming = { data: { 'ledger_records_v1_2027-01': [extra] } };
  assert.strictEqual(backup2.applySnapshot(incoming, 'replace').ok, false);
  assert.deepStrictEqual(storage.getRecords(), original, '覆盖恢复写入失败回滚');
  wx.setStorageSync = set;
  storage.deleteRecord(original[0].id);
  backup2.applySnapshot(snapshot, 'merge');
  backup2.applySnapshot(snapshot, 'merge');
  assert.strictEqual(storage.getRecords().length, 2, '重复合并不重复记账');
  backup2.applySnapshot({ data: { ledger_records_v1: [extra] } }, 'replace');
  assert.deepStrictEqual(storage.getRecords(), [extra], '旧格式覆盖时清理本机分片');

  return 41;
}

module.exports = { name: '分片存储与迁移', run: run };
