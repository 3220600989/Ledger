// 记账数据层：在 storage.js 的底层存取能力之上，补充分类常量、格式化与示例数据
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

// 生成示例数据：本月若干条，便于首次打开时有内容可看
function createSeedRecords() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = Math.min(now.getDate(), 28);
  const pad = (n) => (n < 10 ? '0' + n : String(n));
  const dateA = year + '-' + pad(month) + '-' + pad(day);
  const prevDay = day > 1 ? day - 1 : 1;
  const dateB = year + '-' + pad(month) + '-' + pad(prevDay);
  const base = Date.now();

  return [
    { id: 'seed-1', amount: 350000, type: 'income', category: 'salary', note: '本月工资', date: dateA, createdAt: base, updatedAt: base },
    { id: 'seed-2', amount: 3550, type: 'expense', category: 'food', note: '午饭 · 牛肉面', date: dateA, createdAt: base - 1000, updatedAt: base - 1000 },
    { id: 'seed-3', amount: 1200, type: 'expense', category: 'transport', note: '地铁通勤', date: dateA, createdAt: base - 2000, updatedAt: base - 2000 },
    { id: 'seed-4', amount: 26800, type: 'expense', category: 'shopping', note: '日用采购', date: dateB, createdAt: base - 3000, updatedAt: base - 3000 },
    { id: 'seed-5', amount: 1800, type: 'expense', category: 'food', note: '早餐', date: dateB, createdAt: base - 4000, updatedAt: base - 4000 }
  ];
}

function createLedgerStore(options) {
  function readRaw() {
    const stored = storage.getRecords();
    if (!Array.isArray(stored) || stored.length === 0) {
      const seeded = createSeedRecords();
      seeded.forEach((record) => storage.saveRecord(record));
      return storage.getRecords();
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
          accountId: row.accountId,
          images: row.images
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
    accountId: typeof payload.accountId === 'string' && payload.accountId !== '' ? payload.accountId : 'account_cash_book_default',
    images: Array.isArray(payload.images) ? payload.images.slice() : []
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
    accountId: typeof item.accountId === 'string' && item.accountId !== '' ? item.accountId : 'account_cash_book_default',
    images: Array.isArray(item.images) ? item.images.slice() : []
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
