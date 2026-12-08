// utils/budget-store.js
// 按月预算存储，金额单位为「分」。存储结构：{ 'YYYY-MM': cents }

const STORAGE_KEY = 'ledger_budget_v1';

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

function readAll() {
  const raw = wx.getStorageSync(STORAGE_KEY);
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

/**
 * 获取指定月份预算（分）。未设置返回 0。
 */
function getMonthBudget(year, month) {
  const key = monthKey(year, month);
  if (key === '') {
    return 0;
  }
  const value = Number(readAll()[key]);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * 设置指定月份预算（分）。非法参数返回 false。
 */
function setMonthBudget(year, month, cents) {
  const key = monthKey(year, month);
  const value = Number(cents);
  if (key === '' || !Number.isFinite(value) || value <= 0) {
    return false;
  }
  const all = readAll();
  all[key] = Math.round(value);
  wx.setStorageSync(STORAGE_KEY, all);
  return true;
}

/**
 * 清除指定月份预算
 */
function clearMonthBudget(year, month) {
  const key = monthKey(year, month);
  if (key === '') {
    return false;
  }
  const all = readAll();
  if (!(key in all)) {
    return false;
  }
  delete all[key];
  wx.setStorageSync(STORAGE_KEY, all);
  return true;
}

module.exports = {
  monthKey: monthKey,
  getMonthBudget: getMonthBudget,
  setMonthBudget: setMonthBudget,
  clearMonthBudget: clearMonthBudget
};
