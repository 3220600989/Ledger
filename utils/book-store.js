// utils/book-store.js
// 账本存储：多账本支持。存储结构 { books: [{id,name,createdAt}], currentBookId }
// 默认账本固定 id 为 book_default，不可删除。

const STORAGE_KEY = 'ledger_books_v1';
const DEFAULT_BOOK_ID = 'book_default';

function normalizeBook(item) {
  if (!item || typeof item !== 'object') {
    return null;
  }
  const id = String(item.id || '');
  const name = String(item.name || '').trim().slice(0, 12);
  if (id === '' || name === '') {
    return null;
  }
  return {
    id: id,
    name: name,
    createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now()
  };
}

function readAll() {
  const raw = wx.getStorageSync(STORAGE_KEY);
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.books)) {
    return { books: [], currentBookId: DEFAULT_BOOK_ID };
  }
  const books = raw.books.map(normalizeBook).filter(Boolean);
  if (books.length === 0) {
    return { books: [], currentBookId: DEFAULT_BOOK_ID };
  }
  let current = String(raw.currentBookId || DEFAULT_BOOK_ID);
  if (!books.some((item) => item.id === current)) {
    current = books[0].id;
  }
  return { books: books, currentBookId: current };
}

function writeAll(value) {
  wx.setStorageSync(STORAGE_KEY, value);
}

function ensureSeed() {
  const all = readAll();
  if (all.books.length === 0) {
    all.books = [{ id: DEFAULT_BOOK_ID, name: '默认账本', createdAt: Date.now() }];
    all.currentBookId = DEFAULT_BOOK_ID;
    writeAll(all);
  }
  return all;
}

function getBooks() {
  return ensureSeed().books.slice();
}

function getBook(id) {
  const target = String(id === undefined || id === null ? '' : id);
  const list = ensureSeed().books;
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].id === target) {
      return list[i];
    }
  }
  return null;
}

function getCurrentBookId() {
  return ensureSeed().currentBookId;
}

function setCurrentBookId(id) {
  const target = String(id === undefined || id === null ? '' : id);
  const all = ensureSeed();
  if (!all.books.some((item) => item.id === target)) {
    return false;
  }
  all.currentBookId = target;
  writeAll(all);
  return true;
}

function addBook(name) {
  const cleanName = String(name === undefined || name === null ? '' : name).trim().slice(0, 12);
  if (cleanName === '') {
    return null;
  }
  const all = ensureSeed();
  for (let i = 0; i < all.books.length; i += 1) {
    if (all.books[i].name === cleanName) {
      return null;
    }
  }
  const created = {
    id: 'book_' + Date.now() + '_' + Math.floor(Math.random() * 1000000),
    name: cleanName,
    createdAt: Date.now()
  };
  all.books.push(created);
  writeAll(all);
  return created;
}

function renameBook(id, name) {
  const cleanName = String(name === undefined || name === null ? '' : name).trim().slice(0, 12);
  if (cleanName === '') {
    return false;
  }
  const all = ensureSeed();
  const target = String(id === undefined || id === null ? '' : id);
  for (let i = 0; i < all.books.length; i += 1) {
    if (all.books[i].id === target) {
      all.books[i].name = cleanName;
      writeAll(all);
      return true;
    }
  }
  return false;
}

/**
 * 删除账本。默认账本不可删除。
 * 删除后该账本下的记录与账户由调用方迁移到默认账本。
 */
function removeBook(id) {
  const target = String(id === undefined || id === null ? '' : id);
  if (target === DEFAULT_BOOK_ID) {
    return false;
  }
  const all = ensureSeed();
  const next = all.books.filter((item) => item.id !== target);
  if (next.length === all.books.length) {
    return false;
  }
  all.books = next;
  if (all.currentBookId === target) {
    all.currentBookId = DEFAULT_BOOK_ID;
  }
  writeAll(all);
  return true;
}

module.exports = {
  DEFAULT_BOOK_ID: DEFAULT_BOOK_ID,
  getBooks: getBooks,
  getBook: getBook,
  getCurrentBookId: getCurrentBookId,
  setCurrentBookId: setCurrentBookId,
  addBook: addBook,
  renameBook: renameBook,
  removeBook: removeBook
};
