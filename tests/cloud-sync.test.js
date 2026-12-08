// tests/cloud-sync.test.js - 云同步：未配置降级、拉取合并、冲突处理
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  global.wx = mock.createMemory();
  const cloudSync = require('../utils/cloud-sync.js');
  const config = require('../utils/cloud-config.js');
  const storage = require('../utils/storage.js');

  // 未配置云环境时降级
  assert.strictEqual(config.isConfigured(), false, '默认未配置云环境');
  const state = cloudSync.status();
  assert.strictEqual(state.available, false, '未配置时不可用');
  assert.ok(state.reason.indexOf('未配置') >= 0, '降级原因明确');

  // 删除为软删除：数据仍在，读取时隐藏
  const rec = storage.saveRecord({
    amount: 3550, type: 'expense', category: 'food', note: '午饭', date: '2026-12-06'
  });
  assert.strictEqual(storage.deleteRecord(rec.id), true, '删除成功');
  assert.strictEqual(storage.getRecords().length, 0, '普通读取不含已删除');
  assert.strictEqual(storage.getRecordsForSync().length, 1, '同步读取含已删除');
  assert.strictEqual(storage.getRecordsForSync()[0].deleted, true, '带删除标记');
  assert.strictEqual(storage.deleteRecord(rec.id), false, '重复删除返回 false');

  // 重新保存同 id 恢复记录
  const revived = storage.saveRecord({
    id: rec.id, amount: 4000, type: 'expense', category: 'food', note: '恢复', date: '2026-12-06'
  });
  assert.strictEqual(revived.deleted, false, '保存清除删除标记');
  assert.strictEqual(storage.getRecords().length, 1, '记录恢复可见');

  // 云端合并：updatedAt 大者胜出
  const local = storage.getRecordsForSync();
  const newer = Object.assign({}, local[0], { amount: 9999, note: '云端较新', updatedAt: local[0].updatedAt + 10000 });
  const older = Object.assign({}, local[0], { amount: 1111, note: '云端较旧', updatedAt: local[0].updatedAt - 10000 });
  cloudSync.writeLocalCollection('records', [newer, older]);
  const merged = storage.getRecords()[0];
  assert.strictEqual(merged.note, '云端较新', '较新版本胜出');
  assert.strictEqual(merged.amount, 9999, '金额取较新版本');

  // 未配置时 syncAll 返回失败而非抛异常
  return cloudSync.syncAll().then((res) => {
    assert.strictEqual(res.success, false, '未配置时同步失败');
    assert.ok(res.error, '返回错误信息');
    return 10;
  });
}

module.exports = { name: '云同步与软删除', run: run };
