// utils/budget-store.js
// 按「账本 + 月份」隔离的预算存储，金额单位为「分」。
// 新结构：{ 'book_default|2026-12': cents }
// 兼容旧结构 { '2026-12': cents }：读取时一次性迁移到默认账本。

const STORAGE_KEY = 'ledger_budget_v1';
const DEFAULT_BOOK_ID = 'book_default';
const LEGACY_MONTH_RE = /^\d{4}-\d{2}$/;

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function monthKey(year, month) {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
    return '';
  }
  return y + '-' + pad(m);
}

function bookIdOf(bookId) {
  const id = String(bookId === undefined || bookId === null ? '' : bookId).trim();
  return id === '' ? DEFAULT_BOOK_ID : id;
}

function entryKey(bookId, key) {
  return bookIdOf(bookId) + '|' + key;
}

/**
 * 读取全部预算。顺带把历史遗留的纯月份键迁移到默认账本，
 * 迁移只发生一次（写回后不再出现旧键）。
 */
function readAll() {
  const raw = wx.getStorageSync(STORAGE_KEY);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const next = {};
  let changed = false;
  Object.keys(raw).forEach(function (key) {
    const value = Number(raw[key]);
    if (!Number.isFinite(value) || value <= 0) {
      changed = true;
      return;
    }
    if (LEGACY_MONTH_RE.test(key)) {
      const migrated = entryKey(DEFAULT_BOOK_ID, key);
      if (!(migrated in raw)) {
        next[migrated] = value;
      }
      changed = true;
      return;
    }
    next[key] = value;
  });
  if (changed) {
    wx.setStorageSync(STORAGE_KEY, next);
  }
  return next;
}

/**
 * 获取指定账本、月份的预算（分）。未设置返回 0。
 * bookId 省略时按默认账本处理。
 */
function getMonthBudget(year, month, bookId) {
  const key = monthKey(year, month);
  if (key === '') {
    return 0;
  }
  const value = Number(readAll()[entryKey(bookId, key)]);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * 设置指定账本、月份的预算（分）。非法参数返回 false。
 */
function setMonthBudget(year, month, cents, bookId) {
  const key = monthKey(year, month);
  const value = Number(cents);
  if (key === '' || !Number.isFinite(value) || value <= 0) {
    return false;
  }
  const all = readAll();
  all[entryKey(bookId, key)] = Math.round(value);
  wx.setStorageSync(STORAGE_KEY, all);
  return true;
}

/**
 * 清除指定账本、月份的预算
 */
function clearMonthBudget(year, month, bookId) {
  const key = monthKey(year, month);
  if (key === '') {
    return false;
  }
  const all = readAll();
  const target = entryKey(bookId, key);
  if (!(target in all)) {
    return false;
  }
  delete all[target];
  wx.setStorageSync(STORAGE_KEY, all);
  return true;
}

/**
 * 删除账本时清除其下全部预算，返回清除的条数。
 */
function clearBookBudgets(bookId) {
  const prefix = bookIdOf(bookId) + '|';
  const all = readAll();
  let count = 0;
  Object.keys(all).forEach(function (key) {
    if (key.indexOf(prefix) === 0) {
      delete all[key];
      count += 1;
    }
  });
  if (count > 0) {
    wx.setStorageSync(STORAGE_KEY, all);
  }
  return count;
}

module.exports = {
  DEFAULT_BOOK_ID: DEFAULT_BOOK_ID,
  monthKey: monthKey,
  getMonthBudget: getMonthBudget,
  setMonthBudget: setMonthBudget,
  clearMonthBudget: clearMonthBudget,
  clearBookBudgets: clearBookBudgets
};
