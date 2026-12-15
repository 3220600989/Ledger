// 记账数据层：在 storage.js 的底层存取能力之上，补充分类常量与格式化
// 记录结构：{ id, amount(分), type: 'expense'|'income', category(key), note, date: 'YYYY-MM-DD', createdAt, updatedAt }

const storage = require('./storage.js');

// 分类常量：key 存入记录，name/icon 用于展示，改文案不影响历史数据
const CATEGORIES = {
  expense: [
    { key: 'food', name: '餐饮', icon: '🍜' },
    { key: 'transport', name: '交通', icon: '🚌' },
    { key: 'shopping', name: '购物', icon: '🛍️' },
    { key: 'housing', name: '居住', icon: '🏠' },
    { key: 'entertain', name: '娱乐', icon: '🎮' },
    { key: 'other', name: '其他', icon: '📦' }
  ],
  income: [
    { key: 'salary', name: '工资', icon: '💰' },
    { key: 'bonus', name: '奖金', icon: '🎁' },
    { key: 'invest', name: '理财', icon: '📈' },
    { key: 'other_in', name: '其他', icon: '📦' }
  ]
};

function findCategory(type, key) {
  const list = CATEGORIES[type] || [];
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].key === key) {
      return list[i];
    }
  }
  return { key: key, name: '未分类', icon: '📝' };
}

// 分 → 元字符串，例如 3550 -> '35.50'
function formatAmount(cents) {
  const value = Number(cents) || 0;
  return (value / 100).toFixed(2);
}

function createLedgerStore(options) {
  function readRaw() {
    const stored = storage.getRecords();
    // 无数据时返回空账本，不再写入示例记录：
    // 每位用户都应从干净的空账本开始，避免把写死的假数据误当成自己的账目。
    if (!Array.isArray(stored) || stored.length === 0) {
      return [];
    }
    return stored.filter(isValidRecord).map(normalizeRecord);
  }

  return {
    list() {
      return safely(() => {
        const records = readRaw().sort((a, b) => {
          if (a.date === b.date) {
            return b.createdAt - a.createdAt;
          }
          return a.date > b.date ? -1 : 1;
        });
        return { data: records, error: null };
      });
    },

    create(payload) {
      return safely(() => {
        const row = toCreateRow(payload);
        if (!row) {
          return { data: null, error: { code: 'INVALID_PAYLOAD', message: '请填写有效金额并选择分类' } };
        }
        const now = Date.now();
        const record = {
          id: 'txn_' + String(now) + '_' + String(Math.floor(Math.random() * 1000000)),
          amount: row.amount,
          type: row.type,
          category: row.category,
          note: row.note,
          date: row.date,
          createdAt: now,
          updatedAt: now,
          bookId: row.bookId,
          accountId: row.accountId
        };
        const saved = storage.saveRecord(record);
        return { data: saved, error: null };
      });
    }
  };
}

function toCreateRow(payload) {
  if (!payload || typeof payload !== 'object') {
    return null;
  }
  const amount = Number(payload.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }
  const type = payload.type === 'income' ? 'income' : 'expense';
  const category = typeof payload.category === 'string' ? payload.category : '';
  if (category === '') {
    return null;
  }
  return {
    amount: Math.round(amount),
    type: type,
    category: category,
    note: typeof payload.note === 'string' ? payload.note.trim() : '',
    date: typeof payload.date === 'string' && payload.date !== '' ? payload.date : todayString(),
    bookId: typeof payload.bookId === 'string' && payload.bookId !== '' ? payload.bookId : 'book_default',
    accountId: typeof payload.accountId === 'string' && payload.accountId !== '' ? payload.accountId : 'account_cash_book_default'
  };
}

function todayString() {
  const now = new Date();
  const pad = (n) => (n < 10 ? '0' + n : String(n));
  return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
}

function isValidRecord(item) {
  return item !== null
    && typeof item === 'object'
    && (typeof item.id === 'string' || typeof item.id === 'number')
    && Number.isFinite(Number(item.amount))
    && (item.type === 'expense' || item.type === 'income')
    && typeof item.category === 'string'
    && typeof item.note === 'string'
    && typeof item.date === 'string'
    && Number.isFinite(Number(item.createdAt));
}

function normalizeRecord(item) {
  return {
    id: String(item.id),
    amount: Number(item.amount),
    type: item.type,
    category: item.category,
    note: item.note,
    date: item.date,
    createdAt: Number(item.createdAt),
    updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : Number(item.createdAt),
    bookId: typeof item.bookId === 'string' && item.bookId !== '' ? item.bookId : 'book_default',
    accountId: typeof item.accountId === 'string' && item.accountId !== '' ? item.accountId : 'account_cash_book_default'
  };
}

function safely(executor) {
  return Promise.resolve()
    .then(executor)
    .catch((error) => ({
      data: null,
      error: { code: 'CLIENT_EXCEPTION', message: error && error.message ? error.message : '' }
    }));
}

module.exports = {
  createLedgerStore,
  CATEGORIES,
  findCategory,
  formatAmount,
  todayString
};
