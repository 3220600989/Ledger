// utils/backup.js
// 本地备份与恢复：把所有 ledger_* 存储键打包成带版本号的 JSON 文件。
// 取消云同步后本地存储是唯一数据源，本模块提供导出/导入兜底能力。
// 记录改为按月分片后，本模块同时备份索引、迁移标记与所有分片键。

const storage = require('./storage.js');

const STORAGE_KEYS = [
  'ledger_records_v1',
  'ledger_books_v1',
  'ledger_accounts_v1',
  'ledger_categories_v1',
  'ledger_budget_v1',
  'ledger_recurring_v1'
];

const FORMAT = 'ledger-backup';
const VERSION = 1;

const RECORDS_KEY = 'ledger_records_v1';
const INDEX_KEY = 'ledger_records_v1_index';
const SHARDED_FLAG = 'ledger_records_v1_sharded';
const SHARD_PREFIX = 'ledger_records_v1_';

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function stamp(date) {
  const d = date instanceof Date ? date : new Date();
  return String(d.getFullYear())
    + pad(d.getMonth() + 1) + pad(d.getDate())
    + '-' + pad(d.getHours()) + pad(d.getMinutes());
}

// 分片键：ledger_records_v1_YYYY-MM
function isShardKey(key) {
  if (typeof key !== 'string' || key.indexOf(SHARD_PREFIX) !== 0) {
    return false;
  }
  return /^\d{4}-\d{2}$/.test(key.slice(SHARD_PREFIX.length));
}

// 记录类键（值为记录数组），恢复时做数组校验
function isRecordArrayKey(key) {
  return key === RECORDS_KEY || isShardKey(key);
}

// 备份允许的所有键：固定白名单 + 索引 + 迁移标记 + 分片
function isBackupKey(key) {
  return STORAGE_KEYS.indexOf(key) >= 0
    || key === INDEX_KEY
    || key === SHARDED_FLAG
    || isShardKey(key);
}

function allBackupKeys() {
  const keys = STORAGE_KEYS.slice();
  [INDEX_KEY, SHARDED_FLAG].forEach(function (key) {
    if (keys.indexOf(key) < 0) {
      keys.push(key);
    }
  });
  storage.getShardKeys().forEach(function (key) {
    if (keys.indexOf(key) < 0) {
      keys.push(key);
    }
  });
  return keys;
}

/**
 * 收集当前所有 ledger 存储数据，生成备份对象（纯函数，便于测试）
 * @param {Date} now
 */
function buildSnapshot(now) {
  const data = {};
  allBackupKeys().forEach(function (key) {
    const value = wx.getStorageSync(key);
    // 只备份实际写过的值，空串视为未设置
    if (value !== '' && value !== undefined && value !== null) {
      data[key] = value;
    }
  });
  return {
    format: FORMAT,
    version: VERSION,
    exportedAt: (now instanceof Date ? now : new Date()).getTime(),
    app: 'ledger',
    data: data
  };
}

function serialize(snapshot) {
  return JSON.stringify(snapshot);
}

/**
 * 解析并校验备份文本。返回 { ok, snapshot|error }
 */
function parseBackup(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    return { ok: false, error: '备份文件为空' };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: '文件格式错误，不是有效的 JSON' };
  }
  if (!parsed || typeof parsed !== 'object' || parsed.format !== FORMAT) {
    return { ok: false, error: '不是记账本的备份文件' };
  }
  if (Number(parsed.version) !== VERSION) {
    return { ok: false, error: '备份版本不兼容（当前支持 v' + VERSION + '）' };
  }
  if (!parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) {
    return { ok: false, error: '备份数据损坏' };
  }
  // 只接受白名单键，忽略未知字段
  const data = {};
  STORAGE_KEYS.forEach(function (key) {
    if (Object.prototype.hasOwnProperty.call(parsed.data, key)) {
      data[key] = parsed.data[key];
    }
  });
  // 分片、索引、迁移标记：新版本备份才有
  Object.keys(parsed.data).forEach(function (key) {
    if (isBackupKey(key) && STORAGE_KEYS.indexOf(key) < 0) {
      data[key] = parsed.data[key];
    }
  });
  return {
    ok: true,
    snapshot: {
      format: FORMAT,
      version: VERSION,
      exportedAt: Number(parsed.exportedAt) || Date.now(),
      app: 'ledger',
      data: data
    }
  };
}

function isValidRecords(value) {
  return Array.isArray(value);
}

/**
 * 覆盖恢复前，清理本地已有的记录分片，避免与备份分片叠加。
 * 仅当备份确实包含分片或索引时才清理，兼容老格式备份。
 */
function clearLocalShards(snapshot) {
  const data = snapshot.data || {};
  const hasShardedData = Object.keys(data).some(function (key) {
    return isShardKey(key) || key === INDEX_KEY;
  });
  if (!hasShardedData) {
    return;
  }
  storage.getShardKeys().forEach(function (key) {
    wx.removeStorageSync(key);
  });
  wx.removeStorageSync(RECORDS_KEY);
  wx.removeStorageSync(INDEX_KEY);
  wx.removeStorageSync(SHARDED_FLAG);
}

/**
 * 应用备份。mode='replace' 清空后写入；mode='merge' 仅补齐当前缺失的键。
 * 返回写入的键数量。
 */
function applySnapshot(snapshot, mode) {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.data) {
    return { ok: false, error: '备份数据无效' };
  }
  const keys = Object.keys(snapshot.data).filter(isBackupKey);
  // merge 模式只写入本地尚不存在的键，避免覆盖现有数据
  const targetKeys = mode === 'merge'
    ? keys.filter(function (key) {
      const current = wx.getStorageSync(key);
      return current === '' || current === undefined || current === null;
    })
    : keys;
  if (mode === 'replace') {
    clearLocalShards(snapshot);
  }
  let written = 0;
  targetKeys.forEach(function (key) {
    const value = snapshot.data[key];
    // 记录数组做基础校验，损坏数据不写入
    if (isRecordArrayKey(key) && !isValidRecords(value)) {
      return;
    }
    wx.setStorageSync(key, value);
    written += 1;
  });
  return { ok: true, count: written, keys: targetKeys };
}

/**
 * 导出备份：写文件并打开系统预览（可在微信中转发保存）
 */
function exportBackup() {
  try {
    const now = new Date();
    const snapshot = buildSnapshot(now);
    const text = serialize(snapshot);
    const fs = wx.getFileSystemManager();
    const path = wx.env.USER_DATA_PATH + '/ledger-backup-' + stamp(now) + '.json';
    fs.writeFileSync(path, text, 'utf8');
    if (typeof wx.openDocument === 'function') {
      wx.openDocument({
        filePath: path,
        fileType: 'json',
        showMenu: true,
        fail: function () {}
      });
    }
    return { success: true, path: path, bytes: text.length };
  } catch (error) {
    return { success: false, error: error && error.message ? error.message : '备份失败' };
  }
}

/**
 * 静默备份：只写文件不弹预览，供迁移前自动留底使用
 */
function silentBackup() {
  try {
    const now = new Date();
    const text = serialize(buildSnapshot(now));
    const fs = wx.getFileSystemManager();
    const path = wx.env.USER_DATA_PATH + '/ledger-backup-before-migration-' + stamp(now) + '.json';
    fs.writeFileSync(path, text, 'utf8');
    return { success: true, path: path };
  } catch (error) {
    return { success: false, error: error && error.message ? error.message : '备份失败' };
  }
}

/**
 * 导入备份：从聊天文件选择 JSON，校验后按 mode 应用
 * @param {String} mode 'replace' | 'merge'
 * @param {Function} callback (result) => void
 */
function importBackup(mode, callback) {
  const done = typeof callback === 'function' ? callback : function () {};
  if (typeof wx.chooseMessageFile !== 'function') {
    done({ success: false, error: '当前环境不支持选择文件' });
    return;
  }
  wx.chooseMessageFile({
    count: 1,
    type: 'file',
    extension: ['json'],
    success: function (res) {
      const file = res.tempFiles && res.tempFiles[0];
      if (!file) {
        done({ success: false, error: '未选择文件' });
        return;
      }
      try {
        const text = wx.getFileSystemManager().readFileSync(file.path, 'utf8');
        const parsed = parseBackup(text);
        if (!parsed.ok) {
          done({ success: false, error: parsed.error });
          return;
        }
        const applied = applySnapshot(parsed.snapshot, mode);
        done({
          success: applied.ok,
          count: applied.count,
          error: applied.error || ''
        });
      } catch (error) {
        done({
          success: false,
          error: error && error.message ? error.message : '读取备份文件失败'
        });
      }
    },
    fail: function () {
      done({ success: false, error: '已取消' });
    }
  });
}

module.exports = {
  STORAGE_KEYS: STORAGE_KEYS,
  FORMAT: FORMAT,
  VERSION: VERSION,
  buildSnapshot: buildSnapshot,
  serialize: serialize,
  parseBackup: parseBackup,
  applySnapshot: applySnapshot,
  stamp: stamp,
  exportBackup: exportBackup,
  silentBackup: silentBackup,
  importBackup: importBackup,
  isShardKey: isShardKey,
  isBackupKey: isBackupKey
};
