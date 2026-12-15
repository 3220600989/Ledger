// utils/storage.js
// 记账数据存取工具：按月分片存储，兼容老的单 key 数据并在写入时自动迁移。
// 与项目现有账本共用记录结构，保证数据兼容。
//
// 存储键：
//   ledger_records_v1              老的单 key 数组（迁移后删除，仅保留兼容读取）
//   ledger_records_v1_index        月份索引，如 ['2026-10','2026-11']
//   ledger_records_v1_YYYY-MM      当月记录数组
//   ledger_records_v1_sharded      迁移完成标记
//
// 记录结构：
// { id, amount(分), type: 'expense'|'income'|'transfer', category, note,
//   date: 'YYYY-MM-DD', createdAt, updatedAt,
//   bookId, accountId, fromAccountId, toAccountId, source, ruleId }

var accountStore = require('./account-store.js');

var STORAGE_KEY = 'ledger_records_v1';
var INDEX_KEY = STORAGE_KEY + '_index';
var SHARDED_FLAG = STORAGE_KEY + '_sharded';
var SHARD_PREFIX = STORAGE_KEY + '_';
var DEFAULT_BOOK_ID = 'book_default';
var DEFAULT_ACCOUNT_ID = 'account_cash_book_default';

// 最近一次写入失败的错误对象，供 UI 判断是否为空间不足
var lastWriteError = null;

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function todayString() {
  var now = new Date();
  return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
}

// 唯一 ID：时间戳 + 随机数，避免同一毫秒内连续保存发生碰撞
function generateId() {
  return 'txn_' + Date.now() + '_' + Math.floor(Math.random() * 1000000);
}

function isMonthKey(text) {
  return typeof text === 'string' && /^\d{4}-\d{2}$/.test(text);
}

function shardKey(month) {
  return SHARD_PREFIX + month;
}

// 由记录日期得到分片月份；非法日期归入 misc，保证数据不丢
function monthOf(record) {
  var date = record && typeof record.date === 'string' ? record.date : '';
  var key = date.slice(0, 7);
  return isMonthKey(key) ? key : 'misc';
}

function unique(list) {
  var seen = {};
  var result = [];
  (list || []).forEach(function (item) {
    if (!seen[item]) {
      seen[item] = true;
      result.push(item);
    }
  });
  return result;
}

// 阶段一：所有写入经过 try-catch，失败记录到 lastWriteError，不再静默抛错
function safeSet(key, value) {
  try {
    wx.setStorageSync(key, value);
    return true;
  } catch (error) {
    lastWriteError = error;
    return false;
  }
}

function safeRemove(key) {
  try {
    wx.removeStorageSync(key);
    return true;
  } catch (error) {
    lastWriteError = error;
    return false;
  }
}

function isQuotaError(error) {
  var text = '';
  if (error) {
    text = String(error.message || error.errMsg || error);
  }
  return /quota|exceed|max.?size|storage.?full|insufficient|空间不足|存储已满|超出.*限制/i.test(text);
}

function getLastWriteError() {
  return lastWriteError;
}

function getStorageUsage() {
  try {
    if (typeof wx.getStorageInfoSync !== 'function') {
      return null;
    }
    var info = wx.getStorageInfoSync() || {};
    return {
      currentSize: Number(info.currentSize) || 0,
      limitSize: Number(info.limitSize) || 0
    };
  } catch (error) {
    return null;
  }
}

// 读月份索引。若生产环境索引丢失，用 getStorageInfoSync 扫描分片兜底并自动修复。
function readIndex() {
  var value = wx.getStorageSync(INDEX_KEY);
  var result = Array.isArray(value) ? value.filter(isMonthKey) : [];
  try {
    if (typeof wx.getStorageInfoSync === 'function') {
      var keys = wx.getStorageInfoSync().keys || [];
      keys.forEach(function (key) {
        var month = key.slice(SHARD_PREFIX.length);
        if (key.indexOf(SHARD_PREFIX) === 0 && isMonthKey(month) && result.indexOf(month) < 0) {
          result.push(month);
        }
      });
    }
  } catch (error) {
    // 扫描失败不影响主流程
  }
  return result;
}

function getShardKeys() {
  return readIndex().map(shardKey);
}

function normalizeItem(item) {
  if (!item || typeof item !== 'object') {
    return null;
  }
  var record = Object.assign({}, item);
  if (typeof record.bookId !== 'string' || record.bookId === '') {
    record.bookId = DEFAULT_BOOK_ID;
  }
  if (typeof record.accountId !== 'string' || record.accountId === '') {
    record.accountId = DEFAULT_ACCOUNT_ID;
  }
  return record;
}

// 读取全部记录：兼容老 key（未迁移数据）+ 分片，按 id 去重，分片优先。
function readAll() {
  var map = {};
  var order = [];

  function collect(list) {
    if (!Array.isArray(list)) {
      return;
    }
    list.forEach(function (item) {
      if (!item || typeof item !== 'object' || item.deleted === true) {
        return;
      }
      var record = normalizeItem(item);
      if (!record || record.id === undefined || record.id === null) {
        return;
      }
      var id = String(record.id);
      if (!map[id]) {
        order.push(id);
      }
      map[id] = record;
    });
  }

  collect(wx.getStorageSync(STORAGE_KEY));
  readIndex().forEach(function (month) {
    collect(wx.getStorageSync(shardKey(month)));
  });

  return order.map(function (id) {
    return map[id];
  });
}

function groupByMonth(records) {
  var buckets = {};
  (records || []).forEach(function (record) {
    var month = monthOf(record);
    if (!buckets[month]) {
      buckets[month] = [];
    }
    buckets[month].push(record);
  });
  return buckets;
}

// 写入全部记录。onlyMonths 存在时只重写指定月份（增量写），否则全量重写并清理旧分片。
function writeAll(records, onlyMonths) {
  var buckets = groupByMonth(records);
  var index = readIndex();
  var full = !Array.isArray(onlyMonths);
  var months = full ? unique(index.concat(Object.keys(buckets))) : onlyMonths.slice();
  var ok = true;

  months.forEach(function (month) {
    var list = buckets[month] || [];
    if (list.length > 0) {
      if (!safeSet(shardKey(month), list)) {
        ok = false;
      }
    } else if (!safeRemove(shardKey(month))) {
      ok = false;
    }
  });

  var next = full
    ? {}
    : index.reduce(function (acc, month) {
      acc[month] = true;
      return acc;
    }, {});
  Object.keys(buckets).forEach(function (month) {
    next[month] = true;
  });
  months.forEach(function (month) {
    if (!(buckets[month] || []).length) {
      delete next[month];
    }
  });
  if (!safeSet(INDEX_KEY, Object.keys(next).sort())) {
    ok = false;
  }

  // 迁移完成或增量写稳定后清除老 key，避免同一条数据两处存放
  if (ok && wx.getStorageSync(STORAGE_KEY) !== '') {
    if (!safeRemove(STORAGE_KEY)) {
      ok = false;
    }
  }
  return ok;
}

// 启动 / 写入前确保老数据已迁移到分片；写入失败时保留老 key 以便下次重试
function ensureMigrated() {
  if (wx.getStorageSync(SHARDED_FLAG) === true) {
    return true;
  }
  var records = readAll();
  if (records.length === 0) {
    safeSet(SHARDED_FLAG, true);
    return true;
  }
  if (!writeAll(records)) {
    return false;
  }
  safeSet(SHARDED_FLAG, true);
  return true;
}

/**
 * 保存一条记录。带 id 且已存在时更新，否则新增。
 * 写入失败返回 null（原有语义），可用 getLastWriteError() 获取原因。
 */
function saveRecord(record) {
  if (!record || typeof record !== 'object') {
    return null;
  }
  if (!ensureMigrated()) {
    return null;
  }

  var records = readAll();
  var now = Date.now();
  var id = record.id !== undefined && record.id !== null && String(record.id) !== ''
    ? String(record.id)
    : generateId();

  var existingIndex = -1;
  for (var i = 0; i < records.length; i += 1) {
    if (records[i] && String(records[i].id) === id) {
      existingIndex = i;
      break;
    }
  }

  // source / ruleId 是记录来源元数据（周期记账写入），编辑普通字段时不应被抹掉。
  // 调用方显式传入（含空字符串）时尊重；未传入时继承已有记录的值。
  var existing = existingIndex >= 0 ? records[existingIndex] : null;

  function metaOf(key) {
    if (record[key] !== undefined && record[key] !== null) {
      return typeof record[key] === 'string' ? record[key] : '';
    }
    return existing && typeof existing[key] === 'string' ? existing[key] : '';
  }

  var type = record.type === 'income' ? 'income'
    : (record.type === 'transfer' ? 'transfer' : 'expense');

  var saved = {
    id: id,
    amount: Number(record.amount) || 0,
    type: type,
    category: typeof record.category === 'string' ? record.category : 'other',
    note: typeof record.note === 'string' ? record.note : '',
    date: typeof record.date === 'string' && record.date !== '' ? record.date : todayString(),
    bookId: typeof record.bookId === 'string' && record.bookId !== '' ? record.bookId : DEFAULT_BOOK_ID,
    accountId: typeof record.accountId === 'string' && record.accountId !== '' ? record.accountId : DEFAULT_ACCOUNT_ID,
    fromAccountId: type === 'transfer' && typeof record.fromAccountId === 'string' ? record.fromAccountId : '',
    toAccountId: type === 'transfer' && typeof record.toAccountId === 'string' ? record.toAccountId : '',
    source: metaOf('source'),
    ruleId: metaOf('ruleId'),
    createdAt: existingIndex >= 0
      ? Number(records[existingIndex].createdAt) || now
      : (Number.isFinite(Number(record.createdAt)) && Number(record.createdAt) > 0
        ? Number(record.createdAt)
        : now),
    updatedAt: now
  };

  var oldMonth = existing ? monthOf(existing) : '';
  var newMonth = monthOf(saved);

  if (existingIndex >= 0) {
    records[existingIndex] = saved;
  } else {
    records.unshift(saved);
  }

  var affected = unique([oldMonth, newMonth].filter(function (month) {
    return month !== '';
  }));
  if (!writeAll(records, affected)) {
    return null;
  }
  return saved;
}

/**
 * 获取所有记录
 * @returns {Array} 记录数组
 */
function getRecords() {
  return readAll();
}

/**
 * 删除一条记录
 * @param {String|Number} id 记录 id
 * @returns {Boolean} 是否删除成功
 */
function deleteRecord(id) {
  if (!ensureMigrated()) {
    return false;
  }
  var records = readAll();
  var target = String(id);
  for (var i = 0; i < records.length; i += 1) {
    if (records[i] && String(records[i].id) === target) {
      var month = monthOf(records[i]);
      records.splice(i, 1);
      return writeAll(records, [month]);
    }
  }
  return false;
}

/**
 * 获取指定月份的记录。month 使用自然月 1-12。
 * @param {Number} year 年份，如 2026
 * @param {Number} month 月份 1-12，如 12
 * @returns {Array} 该月记录数组
 */
function getMonthRecords(year, month) {
  var y = Number(year);
  var m = Number(month);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
    return [];
  }
  var prefix = y + '-' + pad(m) + '-';
  return readAll().filter(function (item) {
    return item && typeof item.date === 'string' && item.date.indexOf(prefix) === 0;
  });
}

/**
 * 获取指定账本的记录。bookId 为空时返回全部。
 */
function getBookRecords(bookId) {
  var target = String(bookId === undefined || bookId === null ? '' : bookId);
  if (target === '') {
    return readAll();
  }
  return readAll().filter(function (item) {
    return item && String(item.bookId) === target;
  });
}

/**
 * 把某账本下的记录迁移到另一个账本（删除账本时用）。
 * @returns {Number} 迁移的记录数
 */
function moveRecordsToBook(fromBookId, toBookId, toAccountId) {
  var from = String(fromBookId === undefined || fromBookId === null ? '' : fromBookId);
  var to = String(toBookId === undefined || toBookId === null ? '' : toBookId);
  if (from === '' || to === '' || from === to || !ensureMigrated()) {
    return 0;
  }
  var records = readAll();
  var moved = 0;
  records.forEach(function (item) {
    if (item && String(item.bookId) === from) {
      item.bookId = to;
      if (typeof toAccountId === 'string' && toAccountId !== '') {
        item.accountId = toAccountId;
      }
      moved += 1;
    }
  });
  if (moved > 0 && !writeAll(records)) {
    return 0;
  }
  return moved;
}

/**
 * 把某账户下的记录迁移到另一个账户（删除账户时用）。
 * @returns {Number} 迁移的记录数
 */
function moveRecordsToAccount(fromAccountId, toAccountId) {
  var from = String(fromAccountId === undefined || fromAccountId === null ? '' : fromAccountId);
  var to = String(toAccountId === undefined || toAccountId === null ? '' : toAccountId);
  if (from === '' || to === '' || from === to || !ensureMigrated()) {
    return 0;
  }
  var records = readAll();
  var moved = 0;
  records.forEach(function (item) {
    if (item && String(item.accountId) === from) {
      item.accountId = to;
      moved += 1;
    }
  });
  if (moved > 0 && !writeAll(records)) {
    return 0;
  }
  return moved;
}

/**
 * 修复孤儿记录：accountId 指向已不存在账户的记录，改为所属账本的默认账户。
 * 同时修正账户归属与记录 bookId 不一致的情况。启动时调用一次，写回结果。
 * @returns {Number} 修复的记录数
 */
function repairOrphanAccounts() {
  if (!ensureMigrated()) {
    return 0;
  }
  var records = readAll();
  if (records.length === 0) {
    return 0;
  }
  var fixed = 0;
  records.forEach(function (item) {
    if (!item) {
      return;
    }
    var account = accountStore.getAccount(item.accountId);
    var bookId = typeof item.bookId === 'string' && item.bookId !== '' ? item.bookId : DEFAULT_BOOK_ID;
    // 账户不存在，或账户属于别的账本，都视为孤儿
    if (account && account.bookId === bookId) {
      return;
    }
    var fallback = accountStore.getDefaultAccountId(bookId);
    if (fallback && fallback !== item.accountId) {
      item.accountId = fallback;
      fixed += 1;
    }
  });
  if (fixed > 0 && !writeAll(records)) {
    return 0;
  }
  return fixed;
}

module.exports = {
  STORAGE_KEY: STORAGE_KEY,
  INDEX_KEY: INDEX_KEY,
  SHARD_PREFIX: SHARD_PREFIX,
  SHARDED_FLAG: SHARDED_FLAG,
  saveRecord: saveRecord,
  getRecords: getRecords,
  deleteRecord: deleteRecord,
  getMonthRecords: getMonthRecords,
  getBookRecords: getBookRecords,
  moveRecordsToBook: moveRecordsToBook,
  moveRecordsToAccount: moveRecordsToAccount,
  repairOrphanAccounts: repairOrphanAccounts,
  migrateIfNeeded: ensureMigrated,
  getShardKeys: getShardKeys,
  getLastWriteError: getLastWriteError,
  isQuotaError: isQuotaError,
  getStorageUsage: getStorageUsage
};
