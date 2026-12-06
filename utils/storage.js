// utils/storage.js
// 记账数据存取工具：统一基于 wx.setStorageSync / wx.getStorageSync
// 与项目现有账本共用同一个存储 key 和记录结构，保证数据兼容。
//
// 记录结构：
// { id, amount(分), type: 'expense'|'income', category, note, date: 'YYYY-MM-DD', createdAt, updatedAt }

var STORAGE_KEY = 'ledger_records_v1';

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
  return Array.isArray(value) ? value : [];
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

  var saved = {
    id: id,
    amount: Number(record.amount) || 0,
    type: record.type === 'income' ? 'income' : 'expense',
    category: typeof record.category === 'string' ? record.category : 'other',
    note: typeof record.note === 'string' ? record.note : '',
    date: typeof record.date === 'string' && record.date !== '' ? record.date : todayString(),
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
  var next = records.filter(function (item) {
    return item && String(item.id) !== target;
  });
  if (next.length === records.length) {
    return false;
  }
  writeAll(next);
  return true;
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

module.exports = {
  saveRecord: saveRecord,
  getRecords: getRecords,
  deleteRecord: deleteRecord,
  getMonthRecords: getMonthRecords
};
