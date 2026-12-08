// settings.js - 月度预算、账本/账户管理与分类管理入口
const store = require('../../utils/ledger-store.js');
const budgetStore = require('../../utils/budget-store.js');
const categoryStore = require('../../utils/category-store.js');
const validation = require('../../utils/validation.js');
const bookStore = require('../../utils/book-store.js');
const accountStore = require('../../utils/account-store.js');
const storage = require('../../utils/storage.js');
const exportUtil = require('../../utils/export.js');
const recurringStore = require('../../utils/recurring-store.js');
const cloudSync = require('../../utils/cloud-sync.js');

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function currentMonthKey() {
  const now = new Date();
  return now.getFullYear() + '-' + pad(now.getMonth() + 1);
}

function splitMonth(key) {
  const parts = String(key || '').split('-');
  return {
    year: Number(parts[0]),
    month: Number(parts[1])
  };
}

Component({
  properties: {
    month: { type: String, value: '' },
    tab: { type: String, value: '' }
  },

  data: {
    budgetMonth: '',
    budgetInput: '',
    savedText: '',
    categoriesCount: 0,
    errorText: '',
    books: [],
    currentBookId: '',
    editingBookId: '',
    bookInput: '',
    accounts: [],
    editingAccountId: '',
    accountInput: '',
    syncAvailable: false,
    syncStatus: '',
    syncing: false,
    lastSyncText: ''
  },

  lifetimes: {
    attached() {
      const key = this.data.month || currentMonthKey();
      this.setData({
        budgetMonth: key,
        categoriesCount: categoryStore.getCategories('expense').length + categoryStore.getCategories('income').length
      });
      this.refreshBudget();
      this.refreshBooks();
      this.refreshSync();
    }
  },

  methods: {
    refreshSync() {
      const state = cloudSync.status();
      const meta = wx.getStorageSync(cloudSync.LAST_SYNC_KEY);
      const last = meta && Number(meta.lastSyncAt) ? new Date(Number(meta.lastSyncAt)) : null;
      this.setData({
        syncAvailable: state.available,
        syncStatus: state.available ? '云同步已就绪' : state.reason,
        lastSyncText: last
          ? '上次同步：' + (last.getMonth() + 1) + '月' + last.getDate() + '日 ' + pad(last.getHours()) + ':' + pad(last.getMinutes())
          : '尚未同步过'
      });
    },

    onSyncTap() {
      if (!this.data.syncAvailable || this.data.syncing) {
        return;
      }
      this.setData({ syncing: true });
      cloudSync.syncAll().then((res) => {
        this.setData({ syncing: false });
        if (!res.success) {
          wx.showToast({ title: res.error || '同步失败', icon: 'none' });
          return;
        }
        this.refreshSync();
        wx.showToast({ title: '同步完成', icon: 'success' });
      });
    },

    refreshBudget() {
      const parts = splitMonth(this.data.budgetMonth);
      const cents = budgetStore.getMonthBudget(parts.year, parts.month);
      this.setData({
        budgetInput: cents > 0 ? store.formatAmount(cents) : '',
        savedText: cents > 0 ? '当前预算：¥' + store.formatAmount(cents) : '当前月份尚未设置预算',
        errorText: ''
      });
    },

    onMonthChange(e) {
      this.setData({ budgetMonth: e.detail.value });
      this.refreshBudget();
    },

    onBudgetInput(e) {
      this.setData({ budgetInput: e.detail.value, errorText: '' });
    },

    onSaveBudget() {
      const text = String(this.data.budgetInput || '').trim();
      if (!/^\d+(\.\d{1,2})?$/.test(text)) {
        this.setData({ errorText: '请输入有效金额，最多两位小数' });
        return;
      }
      const cents = Math.round(Number(text) * 100);
      if (cents <= 0 || cents > validation.MAX_AMOUNT_CENTS) {
        this.setData({ errorText: '金额需在 0.01 到 9999999.99 之间' });
        return;
      }
      const parts = splitMonth(this.data.budgetMonth);
      if (!budgetStore.setMonthBudget(parts.year, parts.month, cents)) {
        this.setData({ errorText: '保存失败，请检查月份' });
        return;
      }
      this.refreshBudget();
      wx.showToast({ title: '预算已保存', icon: 'success' });
    },

    onClearBudget() {
      const parts = splitMonth(this.data.budgetMonth);
      budgetStore.clearMonthBudget(parts.year, parts.month);
      this.refreshBudget();
      wx.showToast({ title: '已清除预算', icon: 'none' });
    },

    onCategoryManageTap() {
      wx.navigateTo({ url: '/pages/category/category' });
    },

    onRecurringTap() {
      wx.navigateTo({ url: '/pages/recurring/recurring' });
    },

    onExportAll() {
      this.doExport('all');
    },

    onExportMonth() {
      this.doExport('month');
    },

    doExport(scope) {
      const parts = splitMonth(this.data.budgetMonth);
      const result = exportUtil.exportCsv({
        scope: scope,
        year: parts.year,
        month: parts.month,
        bookId: this.data.currentBookId,
        open: true
      });
      if (!result.success) {
        wx.showToast({ title: result.error || '导出失败', icon: 'none' });
        return;
      }
      wx.showToast({ title: '已生成 CSV 文件', icon: 'success' });
    },

    // ---------- 账本管理 ----------
    refreshBooks() {
      const books = bookStore.getBooks();
      const currentBookId = bookStore.getCurrentBookId();
      const accounts = accountStore.getAccounts(currentBookId);
      this.setData({
        books: books,
        currentBookId: currentBookId,
        accounts: accounts,
        editingBookId: '',
        bookInput: '',
        editingAccountId: '',
        accountInput: ''
      });
    },

    onBookInput(e) {
      this.setData({ bookInput: e.detail.value });
    },

    onAddBook() {
      const created = bookStore.addBook(this.data.bookInput);
      if (!created) {
        wx.showToast({ title: '请输入新账本名称', icon: 'none' });
        return;
      }
      accountStore.getDefaultAccountId(created.id);
      this.refreshBooks();
      wx.showToast({ title: '账本已创建', icon: 'success' });
    },

    onBookTap(e) {
      const id = e.currentTarget.dataset.id;
      if (!id || id === this.data.currentBookId) {
        return;
      }
      bookStore.setCurrentBookId(id);
      this.refreshBooks();
      wx.showToast({ title: '已切换账本', icon: 'none' });
    },

    onEditBook(e) {
      const id = e.currentTarget.dataset.id;
      const book = bookStore.getBook(id);
      if (!book) {
        return;
      }
      this.setData({ editingBookId: id, bookInput: book.name });
    },

    onSaveBookName() {
      const name = this.data.bookInput;
      if (!bookStore.renameBook(this.data.editingBookId, name)) {
        wx.showToast({ title: '名称无效', icon: 'none' });
        return;
      }
      this.refreshBooks();
      wx.showToast({ title: '已重命名', icon: 'success' });
    },

    onDeleteBook(e) {
      const id = e.currentTarget.dataset.id;
      if (!id || id === bookStore.DEFAULT_BOOK_ID) {
        wx.showToast({ title: '默认账本不可删除', icon: 'none' });
        return;
      }
      const book = bookStore.getBook(id);
      const count = storage.getBookRecords(id).length;
      wx.showModal({
        title: '删除账本',
        content: '删除「' + (book ? book.name : '') + '」吗？其中 ' + count + ' 笔记录将转移到默认账本。',
        confirmText: '删除',
        confirmColor: '#E5484D',
        success: (res) => {
          if (!res.confirm) {
            return;
          }
          const defaultAccountId = accountStore.getDefaultAccountId(bookStore.DEFAULT_BOOK_ID);
          storage.moveRecordsToBook(id, bookStore.DEFAULT_BOOK_ID, defaultAccountId);
          accountStore.removeAccountsOfBook(id);
          recurringStore.removeRulesOfBook(id);
          bookStore.removeBook(id);
          this.refreshBooks();
          wx.showToast({ title: '账本已删除', icon: 'none' });
        }
      });
    },

    // ---------- 账户管理 ----------
    onAccountInput(e) {
      this.setData({ accountInput: e.detail.value });
    },

    onAddAccount() {
      const created = accountStore.addAccount(this.data.currentBookId, this.data.accountInput, 'other');
      if (!created) {
        wx.showToast({ title: '请输入新账户名称', icon: 'none' });
        return;
      }
      this.refreshBooks();
      wx.showToast({ title: '账户已创建', icon: 'success' });
    },

    onEditAccount(e) {
      const id = e.currentTarget.dataset.id;
      const account = accountStore.getAccount(id);
      if (!account) {
        return;
      }
      this.setData({ editingAccountId: id, accountInput: account.name });
    },

    onSaveAccountName() {
      if (!accountStore.renameAccount(this.data.editingAccountId, this.data.accountInput)) {
        wx.showToast({ title: '名称无效', icon: 'none' });
        return;
      }
      this.refreshBooks();
      wx.showToast({ title: '已重命名', icon: 'success' });
    },

    onDeleteAccount(e) {
      const id = e.currentTarget.dataset.id;
      wx.showModal({
        title: '删除账户',
        content: '删除这个账户吗？其下记录将保留，但会显示为现金账户。',
        confirmText: '删除',
        confirmColor: '#E5484D',
        success: (res) => {
          if (!res.confirm) {
            return;
          }
          if (!accountStore.removeAccount(id)) {
            wx.showToast({ title: '至少保留一个账户', icon: 'none' });
            return;
          }
          this.refreshBooks();
          wx.showToast({ title: '账户已删除', icon: 'none' });
        }
      });
    }
  }
});
