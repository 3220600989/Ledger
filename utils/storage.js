// utils/storage.js
// 记账数据存取工具：统一基于 wx.setStorageSync / wx.getStorageSync
// 与项目现有账本共用同一个存储 key 和记录结构，保证数据兼容。
//
// 记录结构：
// { id, amount(分), type: 'expense'|'income', category, note, date: 'YYYY-MM-DD', createdAt, updatedAt,
//   bookId, accountId, source, ruleId }
// 老数据迁移：读取时缺失的 bookId / accountId 补默认值；历史软删除记录继续隐藏，写回时自动清除。

var accountStore = require('./account-store.js');

var STORAGE_KEY = 'ledger_records_v1';
var DEFAULT_BOOK_ID = 'book_default';
var DEFAULT_ACCOUNT_ID = 'account_cash_book_default';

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

function readAll() {
  var value = wx.getStorageSync(STORAGE_KEY);
  if (!Array.isArray(value)) {
    return [];
  }
  var result = [];
  value.forEach(function (item) {
    if (!item || typeof item !== 'object') {
      return;
    }
    if (item.deleted === true) {
      return;
    }
    var record = Object.assign({}, item);
    if (typeof record.bookId !== 'string' || record.bookId === '') {
      record.bookId = DEFAULT_BOOK_ID;
    }
    if (typeof record.accountId !== 'string' || record.accountId === '') {
      record.accountId = DEFAULT_ACCOUNT_ID;
    }
    result.push(record);
  });
  return result;
}

function writeAll(records) {
  wx.setStorageSync(STORAGE_KEY, records);
}

/**
 * 保存一条记录。带 id 且已存在时更新，否则新增。
 * @param {Object} record 记录对象
 * @returns {Object|null} 保存后的完整记录
 */
function saveRecord(record) {
  if (!record || typeof record !== 'object') {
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

  if (existingIndex >= 0) {
    records[existingIndex] = saved;
  } else {
    records.unshift(saved);
  }
  writeAll(records);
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
  var records = readAll();
  var target = String(id);
  for (var i = 0; i < records.length; i += 1) {
    if (records[i] && String(records[i].id) === target) {
      records.splice(i, 1);
      writeAll(records);
      return true;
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
  if (from === '' || to === '' || from === to) {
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
  if (moved > 0) {
    writeAll(records);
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
  if (from === '' || to === '' || from === to) {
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
  if (moved > 0) {
    writeAll(records);
  }
  return moved;
}

/**
 * 修复孤儿记录：accountId 指向已不存在账户的记录，改为所属账本的默认账户。
 * 同时修正账户归属与记录 bookId 不一致的情况。启动时调用一次，写回结果。
 * @returns {Number} 修复的记录数
 */
function repairOrphanAccounts() {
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
  if (fixed > 0) {
    writeAll(records);
  }
  return fixed;
}

module.exports = {
  saveRecord: saveRecord,
  getRecords: getRecords,
  deleteRecord: deleteRecord,
  getMonthRecords: getMonthRecords,
  getBookRecords: getBookRecords,
  moveRecordsToBook: moveRecordsToBook,
  moveRecordsToAccount: moveRecordsToAccount,
  repairOrphanAccounts: repairOrphanAccounts
};
