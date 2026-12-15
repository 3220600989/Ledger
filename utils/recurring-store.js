// utils/recurring-store.js
// 周期记账规则：每月固定日期自动生成记录。
// 规则结构 { id, amount(分), type, category, note, day(1-28), enabled, lastGeneratedMonth, bookId, accountId }

const storage = require('./storage.js');
const bookStore = require('./book-store.js');
const accountStore = require('./account-store.js');

const STORAGE_KEY = 'ledger_recurring_v1';
// 补记上限：一次最多补最近 24 个月，避免规则搁置多年后一次性生成过多记录
const MAX_CATCHUP_MONTHS = 24;

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function monthKeyOf(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1);
}

// 把 'YYYY-MM' 解析成 {year, month}，非法返回 null
function parseMonthKey(key) {
  const text = typeof key === 'string' ? key : '';
  const parts = text.split('-');
  if (parts.length !== 2) {
    return null;
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return null;
  }
  return { year: year, month: month };
}

// 月份加减：返回 {year, month}，delta 可为负
function shiftMonth(year, month, delta) {
  const total = year * 12 + (month - 1) + delta;
  return {
    year: Math.floor(total / 12),
    month: (total % 12 + 12) % 12 + 1
  };
}

// 月份差（目标月 - 基准月），单位月
function diffMonths(baseYear, baseMonth, targetYear, targetMonth) {
  return (targetYear * 12 + targetMonth - 1) - (baseYear * 12 + baseMonth - 1);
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
    createdAt: Number.isFinite(Number(source.createdAt)) && Number(source.createdAt) > 0
      ? Number(source.createdAt)
      : Date.now()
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
 * 检查到期规则并生成记录。
 * 从上次生成月的下一月（无记录时从规则创建月）逐月补到当前月，
 * 漏掉的整月会补记；每月到期日未到则当月跳过。同一规则同一月只生成一次。
 * @param {Date} now 当前时间，便于测试
 * @returns {Number} 本次生成的记录数
 */
function generateDue(now) {
  const current = now instanceof Date ? now : new Date();
  const currentMonth = parseMonthKey(monthKeyOf(current));
  const today = current.getDate();
  const rules = readAll();
  let generated = 0;

  // 记录级去重：已存在的「规则 + 月份」不再生成，防止异常情况下重复补记
  const existing = new Set();
  storage.getRecords().forEach((record) => {
    if (record && record.source === 'recurring' && record.ruleId && typeof record.date === 'string' && record.date.length >= 7) {
      existing.add(String(record.ruleId) + '|' + record.date.slice(0, 7));
    }
  });

  // 补记下限：最多补最近 MAX_CATCHUP_MONTHS 个月（含当前月）
  const lowerBound = shiftMonth(currentMonth.year, currentMonth.month, -(MAX_CATCHUP_MONTHS - 1));
  const ruleChanges = [];

  rules.forEach((rule) => {
    if (!rule.enabled) {
      return;
    }

    // 起点：上次生成月的下一月；从未生成则从规则创建月算起
    const last = parseMonthKey(rule.lastGeneratedMonth);
    let cursor;
    if (last) {
      cursor = shiftMonth(last.year, last.month, 1);
    } else {
      const created = new Date(rule.createdAt);
      cursor = { year: created.getFullYear(), month: created.getMonth() + 1 };
    }
    // 起点过早时收紧到下限，避免搁置多年一次性生成过多
    if (diffMonths(lowerBound.year, lowerBound.month, cursor.year, cursor.month) < 0) {
      cursor = lowerBound;
    }

    let latestKey = '';
    // 逐月推进到当前月，漏掉的整月在这里补上
    while (diffMonths(cursor.year, cursor.month, currentMonth.year, currentMonth.month) >= 0) {
      const isCurrent = cursor.year === currentMonth.year && cursor.month === currentMonth.month;
      if (!isCurrent || rule.day <= today) {
        const key = cursor.year + '-' + pad(cursor.month);
        const dedupeKey = String(rule.id) + '|' + key;
        if (!existing.has(dedupeKey)) {
          const record = storage.saveRecord({
            amount: rule.amount,
            type: rule.type,
            category: rule.category,
            note: rule.note || '周期记账',
            date: key + '-' + pad(rule.day),
            bookId: rule.bookId,
            accountId: rule.accountId,
            source: 'recurring',
            ruleId: rule.id
          });
          if (record) {
            generated += 1;
            existing.add(dedupeKey);
          }
        }
        latestKey = key;
      }
      cursor = shiftMonth(cursor.year, cursor.month, 1);
    }

    if (latestKey !== '' && latestKey !== rule.lastGeneratedMonth) {
      rule.lastGeneratedMonth = latestKey;
      ruleChanges.push(rule);
    }
  });

  if (ruleChanges.length > 0) {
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
  MAX_CATCHUP_MONTHS: MAX_CATCHUP_MONTHS,
  parseMonthKey: parseMonthKey,
  shiftMonth: shiftMonth,
  diffMonths: diffMonths,
  getRules: getRules,
  getRule: getRule,
  addRule: addRule,
  updateRule: updateRule,
  removeRule: removeRule,
  generateDue: generateDue,
  removeRulesOfBook: removeRulesOfBook,
  monthKeyOf: monthKeyOf
};
