// utils/recurring-store.js
// 周期记账规则：每月固定日期自动生成记录。
// 规则结构 { id, amount(分), type, category, note, day(1-28), enabled, lastGeneratedMonth, bookId, accountId }

const storage = require('./storage.js');
const bookStore = require('./book-store.js');
const accountStore = require('./account-store.js');

const STORAGE_KEY = 'ledger_recurring_v1';

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function monthKeyOf(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1);
}

function normalizeRule(item) {
  if (!item || typeof item !== 'object') {
    return null;
  }
  const id = String(item.id || '');
  const amount = Number(item.amount);
  const day = Number(item.day);
  if (id === '' || !Number.isFinite(amount) || amount <= 0 || !Number.isFinite(day) || day < 1 || day > 28) {
    return null;
  }
  return {
    id: id,
    amount: Math.round(amount),
    type: item.type === 'income' ? 'income' : 'expense',
    category: typeof item.category === 'string' && item.category !== '' ? item.category : 'other',
    note: typeof item.note === 'string' ? item.note.slice(0, 60) : '',
    day: Math.round(day),
    enabled: item.enabled !== false,
    lastGeneratedMonth: typeof item.lastGeneratedMonth === 'string' ? item.lastGeneratedMonth : '',
    bookId: typeof item.bookId === 'string' && item.bookId !== '' ? item.bookId : bookStore.DEFAULT_BOOK_ID,
    accountId: typeof item.accountId === 'string' && item.accountId !== '' ? item.accountId : '',
    createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now()
  };
}

function readAll() {
  const raw = wx.getStorageSync(STORAGE_KEY);
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.map(normalizeRule).filter(Boolean);
}

function writeAll(rules) {
  wx.setStorageSync(STORAGE_KEY, rules);
}

function getRules() {
  return readAll();
}

function getRule(id) {
  const target = String(id === undefined || id === null ? '' : id);
  const list = readAll();
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].id === target) {
      return list[i];
    }
  }
  return null;
}

/**
 * 新增规则。bookId 为空时使用当前账本；accountId 为空时取该账本默认账户。
 */
function addRule(payload) {
  const source = payload || {};
  const amount = Number(source.amount);
  const day = Number(source.day);
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(day) || day < 1 || day > 28) {
    return null;
  }
  const bookId = typeof source.bookId === 'string' && source.bookId !== ''
    ? source.bookId
    : bookStore.getCurrentBookId();
  const accountId = typeof source.accountId === 'string' && source.accountId !== ''
    ? source.accountId
    : accountStore.getDefaultAccountId(bookId);
  const created = {
    id: 'rule_' + Date.now() + '_' + Math.floor(Math.random() * 1000000),
    amount: Math.round(amount),
    type: source.type === 'income' ? 'income' : 'expense',
    category: typeof source.category === 'string' && source.category !== '' ? source.category : 'other',
    note: typeof source.note === 'string' ? source.note.slice(0, 60) : '',
    day: Math.round(day),
    enabled: source.enabled !== false,
    lastGeneratedMonth: '',
    bookId: bookId,
    accountId: accountId,
    createdAt: Date.now()
  };
  const rules = readAll();
  rules.push(created);
  writeAll(rules);
  return created;
}

function updateRule(id, patch) {
  const target = String(id === undefined || id === null ? '' : id);
  const rules = readAll();
  for (let i = 0; i < rules.length; i += 1) {
    if (rules[i].id === target) {
      const next = Object.assign({}, rules[i], patch || {});
      const normalized = normalizeRule(Object.assign({ id: target }, next));
      if (!normalized) {
        return null;
      }
      normalized.lastGeneratedMonth = rules[i].lastGeneratedMonth;
      rules[i] = normalized;
      writeAll(rules);
      return normalized;
    }
  }
  return null;
}

function removeRule(id) {
  const target = String(id === undefined || id === null ? '' : id);
  const rules = readAll();
  const next = rules.filter((item) => item.id !== target);
  if (next.length === rules.length) {
    return false;
  }
  writeAll(next);
  return true;
}

/**
 * 检查到期规则并生成记录。同一规则同一月只生成一次。
 * @param {Date} now 当前时间，便于测试
 * @returns {Number} 本次生成的记录数
 */
function generateDue(now) {
  const current = now instanceof Date ? now : new Date();
  const key = monthKeyOf(current);
  const today = current.getDate();
  const rules = readAll();
  let generated = 0;

  rules.forEach((rule) => {
    if (!rule.enabled || rule.lastGeneratedMonth === key || rule.day > today) {
      return;
    }
    const record = storage.saveRecord({
      amount: rule.amount,
      type: rule.type,
      category: rule.category,
      note: rule.note || '周期记账',
      date: current.getFullYear() + '-' + pad(current.getMonth() + 1) + '-' + pad(rule.day),
      bookId: rule.bookId,
      accountId: rule.accountId,
      source: 'recurring',
      ruleId: rule.id
    });
    if (record) {
      rule.lastGeneratedMonth = key;
      generated += 1;
    }
  });

  if (generated > 0) {
    writeAll(rules);
  }
  return generated;
}

/**
 * 删除账本时清理其下规则
 */
function removeRulesOfBook(bookId) {
  const target = String(bookId === undefined || bookId === null ? '' : bookId);
  const rules = readAll();
  const next = rules.filter((item) => item.bookId !== target);
  if (next.length === rules.length) {
    return false;
  }
  writeAll(next);
  return true;
}

module.exports = {
  getRules: getRules,
  getRule: getRule,
  addRule: addRule,
  updateRule: updateRule,
  removeRule: removeRule,
  generateDue: generateDue,
  removeRulesOfBook: removeRulesOfBook,
  monthKeyOf: monthKeyOf
};
