// utils/backup.js
// 本地备份与恢复：把所有 ledger_* 存储键打包成带版本号的 JSON 文件。
// 取消云同步后本地存储是唯一数据源，本模块提供导出/导入兜底能力。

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

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function stamp(date) {
  const d = date instanceof Date ? date : new Date();
  return String(d.getFullYear())
    + pad(d.getMonth() + 1) + pad(d.getDate())
    + '-' + pad(d.getHours()) + pad(d.getMinutes());
}

/**
 * 收集当前所有 ledger 存储数据，生成备份对象（纯函数，便于测试）
 * @param {Date} now
 */
function buildSnapshot(now) {
  const data = {};
  STORAGE_KEYS.forEach(function (key) {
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
 * 应用备份。mode='replace' 清空后写入；mode='merge' 仅补齐当前缺失的键。
 * 返回写入的键数量。
 */
function applySnapshot(snapshot, mode) {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.data) {
    return { ok: false, error: '备份数据无效' };
  }
  const keys = Object.keys(snapshot.data);
  // merge 模式只写入本地尚不存在的键，避免覆盖现有数据
  const targetKeys = mode === 'merge'
    ? keys.filter(function (key) {
      const current = wx.getStorageSync(key);
      return current === '' || current === undefined || current === null;
    })
    : keys;
  targetKeys.forEach(function (key) {
    const value = snapshot.data[key];
    // 记录数组做基础校验，损坏数据不写入
    if (key === 'ledger_records_v1' && !isValidRecords(value)) {
      return;
    }
    wx.setStorageSync(key, value);
  });
  return { ok: true, count: targetKeys.length, keys: targetKeys };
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
  importBackup: importBackup
};
