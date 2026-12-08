// utils/account-store.js
// 账户存储：每个账本下可有多个账户（现金、银行卡、微信、支付宝）。
// 存储结构 { accounts: [{id, bookId, name, type, createdAt}] }
// 每个账本至少保留一个账户；新账本创建时自动带「现金」账户。

const STORAGE_KEY = 'ledger_accounts_v1';
const DEFAULT_ACCOUNT_ID = 'account_cash';
const DEFAULT_ACCOUNT_NAME = '现金';

function normalizeAccount(item) {
  if (!item || typeof item !== 'object') {
    return null;
  }
  const id = String(item.id || '');
  const bookId = String(item.bookId || '');
  const name = String(item.name || '').trim().slice(0, 12);
  if (id === '' || bookId === '' || name === '') {
    return null;
  }
  return {
    id: id,
    bookId: bookId,
    name: name,
    type: typeof item.type === 'string' ? item.type : 'other',
    createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now()
  };
}

function readAll() {
  const raw = wx.getStorageSync(STORAGE_KEY);
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.accounts)) {
    return { accounts: [] };
  }
  return { accounts: raw.accounts.map(normalizeAccount).filter(Boolean) };
}

function writeAll(value) {
  wx.setStorageSync(STORAGE_KEY, value);
}

function getAccounts(bookId) {
  const target = String(bookId === undefined || bookId === null ? '' : bookId);
  return readAll().accounts.filter((item) => item.bookId === target);
}

function ensureDefault(bookId) {
  const target = String(bookId === undefined || bookId === null ? '' : bookId);
  if (target === '') {
    return null;
  }
  const all = readAll();
  const existing = all.accounts.filter((item) => item.bookId === target);
  if (existing.length === 0) {
    const created = {
      id: DEFAULT_ACCOUNT_ID + '_' + target,
      bookId: target,
      name: DEFAULT_ACCOUNT_NAME,
      type: 'cash',
      createdAt: Date.now()
    };
    all.accounts.push(created);
    writeAll(all);
    return created;
  }
  return existing[0];
}

function getDefaultAccountId(bookId) {
  const account = ensureDefault(bookId);
  return account ? account.id : '';
}

function getAccount(id) {
  const target = String(id === undefined || id === null ? '' : id);
  const list = readAll().accounts;
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].id === target) {
      return list[i];
    }
  }
  return null;
}

function addAccount(bookId, name, type) {
  const target = String(bookId === undefined || bookId === null ? '' : bookId);
  const cleanName = String(name === undefined || name === null ? '' : name).trim().slice(0, 12);
  if (target === '' || cleanName === '') {
    return null;
  }
  const all = readAll();
  const same = all.accounts.filter((item) => item.bookId === target);
  for (let i = 0; i < same.length; i += 1) {
    if (same[i].name === cleanName) {
      return null;
    }
  }
  const created = {
    id: 'acct_' + Date.now() + '_' + Math.floor(Math.random() * 1000000),
    bookId: target,
    name: cleanName,
    type: typeof type === 'string' && type !== '' ? type : 'other',
    createdAt: Date.now()
  };
  all.accounts.push(created);
  writeAll(all);
  return created;
}

function renameAccount(id, name) {
  const cleanName = String(name === undefined || name === null ? '' : name).trim().slice(0, 12);
  if (cleanName === '') {
    return false;
  }
  const all = readAll();
  const target = String(id === undefined || id === null ? '' : id);
  for (let i = 0; i < all.accounts.length; i += 1) {
    if (all.accounts[i].id === target) {
      all.accounts[i].name = cleanName;
      writeAll(all);
      return true;
    }
  }
  return false;
}

function removeAccount(id) {
  const all = readAll();
  const target = String(id === undefined || id === null ? '' : id);
  const account = all.accounts.find((item) => item.id === target);
  if (!account) {
    return false;
  }
  const same = all.accounts.filter((item) => item.bookId === account.bookId);
  if (same.length <= 1) {
    return false;
  }
  all.accounts = all.accounts.filter((item) => item.id !== target);
  writeAll(all);
  return true;
}

/** 删除账本时，移除其下所有账户 */
function removeAccountsOfBook(bookId) {
  const target = String(bookId === undefined || bookId === null ? '' : bookId);
  const all = readAll();
  const next = all.accounts.filter((item) => item.bookId !== target);
  if (next.length === all.accounts.length) {
    return false;
  }
  all.accounts = next;
  writeAll(all);
  return true;
}

module.exports = {
  DEFAULT_ACCOUNT_ID: DEFAULT_ACCOUNT_ID,
  getAccounts: getAccounts,
  getDefaultAccountId: getDefaultAccountId,
  getAccount: getAccount,
  addAccount: addAccount,
  renameAccount: renameAccount,
  removeAccount: removeAccount,
  removeAccountsOfBook: removeAccountsOfBook
};
