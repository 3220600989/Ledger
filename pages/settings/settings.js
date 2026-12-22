// settings.js - 月度预算、账本/账户管理与分类管理入口
const store = require('../../utils/ledger-store.js');
const budgetStore = require('../../utils/budget-store.js');
const categoryStore = require('../../utils/category-store.js');
const validation = require('../../utils/validation.js');
const bookStore = require('../../utils/book-store.js');
const accountStore = require('../../utils/account-store.js');
const storage = require('../../utils/storage.js');
const exportUtil = require('../../utils/export.js');
const backupUtil = require('../../utils/backup.js');
const transfer = require('../../utils/transfer.js');
const recurringStore = require('../../utils/recurring-store.js');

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

function shareExport(result) {
  if (!result.success) {
    wx.showToast({ title: result.error || '导出失败', icon: 'none' });
    return;
  }
  if (typeof wx.shareFileMessage !== 'function') {
    wx.showModal({ title: '无法分享文件', content: '请在支持文件分享的手机微信中重试。', showCancel: false });
    return;
  }
  wx.shareFileMessage({
    filePath: result.path,
    fileName: result.path.split('/').pop(),
    fail(error) {
      if (!/cancel/i.test(error.errMsg || '')) {
        wx.showToast({ title: '文件未发送，请重试', icon: 'none' });
      }
    }
  });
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
    storageText: '正在读取…',
    storageWarn: false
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
      this.refreshStorage();
    }
  },

  methods: {
    refreshStorage() {
      const usage = storage.getStorageUsage();
      if (!usage || !usage.limitSize) {
        this.setData({ storageText: '当前环境不支持查看占用空间', storageWarn: false });
        return;
      }
      const usedMb = (usage.currentSize / 1024).toFixed(2);
      const limitMb = (usage.limitSize / 1024).toFixed(0);
      const ratio = usage.currentSize / usage.limitSize;
      this.setData({
        storageText: '已用 ' + usedMb + ' MB / ' + limitMb + ' MB',
        storageWarn: ratio >= 0.7
      });
    },

    refreshBudget() {
      const parts = splitMonth(this.data.budgetMonth);
      const bookId = bookStore.getCurrentBookId();
      const book = bookStore.getBook(bookId);
      const bookLabel = book ? '「' + book.name + '」' : '当前账本';
      const cents = budgetStore.getMonthBudget(parts.year, parts.month, bookId);
      this.setData({
        budgetInput: cents > 0 ? store.formatAmount(cents) : '',
        savedText: bookLabel + (cents > 0 ? ' 预算：¥' + store.formatAmount(cents) : ' 尚未设置预算'),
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
      if (!budgetStore.setMonthBudget(parts.year, parts.month, cents, bookStore.getCurrentBookId())) {
        this.setData({ errorText: '保存失败，请检查月份' });
        return;
      }
      this.refreshBudget();
      wx.showToast({ title: '预算已保存', icon: 'success' });
    },

    onClearBudget() {
      const parts = splitMonth(this.data.budgetMonth);
      budgetStore.clearMonthBudget(parts.year, parts.month, bookStore.getCurrentBookId());
      this.refreshBudget();
      wx.showToast({ title: '已清除预算', icon: 'none' });
    },

    onCategoryManageTap() {
      wx.navigateTo({ url: '/pages/category/category' });
    },

    onRecurringTap() {
      wx.navigateTo({ url: '/pages/recurring/recurring' });
    },

    onBackupExport() {
      shareExport(backupUtil.exportBackup());
    },

    refreshAfterRestore() {
      this.refreshBudget();
      this.refreshBooks();
      this.refreshStorage();
      this.setData({
        categoriesCount: categoryStore.getCategories('expense').length + categoryStore.getCategories('income').length
      });
    },

    onBackupImportReplace() {
      this.doImportBackup('replace');
    },

    onBackupImportMerge() {
      this.doImportBackup('merge');
    },

    onResetData() {
      const self = this;
      wx.showModal({
        title: '重置全部数据',
        content: '将清空本机所有账目、账本、账户、分类、预算和周期规则，恢复为全新空账本。此操作不可撤销，清空前会自动导出一份备份留底。确定要重置吗？',
        confirmText: '确认重置',
        confirmColor: '#E5484D',
        success: (res) => {
          if (!res.confirm) {
            return;
          }
          const result = backupUtil.resetAllData();
          if (!result.ok) {
            wx.showToast({ title: result.error || '重置失败', icon: 'none' });
            return;
          }
          self.refreshAfterRestore();
          wx.showToast({ title: result.backupPath ? '已重置并留存备份' : '已重置', icon: 'success' });
        }
      });
    },

    doImportBackup(mode) {
      const self = this;
      wx.showModal({
        title: mode === 'replace' ? '覆盖恢复' : '合并恢复',
        content: mode === 'replace'
          ? '将用备份文件完全替换当前所有数据，现有记录会被清除。确定继续吗？'
          : '按记录编号补齐账目。账本、账户等设置仅在本机整类缺失时导入。确定继续吗？',
        confirmText: '选择文件',
        confirmColor: '#7C9B83',
        success: (modalRes) => {
          if (!modalRes.confirm) {
            return;
          }
          backupUtil.importBackup(mode, (result) => {
            if (!result.success) {
              if (result.error !== '已取消') {
                wx.showToast({ title: result.error || '恢复失败', icon: 'none' });
              }
              return;
            }
            self.refreshAfterRestore();
            wx.showToast({
              title: '已恢复 ' + result.count + ' 项数据',
              icon: 'success'
            });
          });
        }
      });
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
        bookId: this.data.currentBookId
      });
      shareExport(result);
    },

    // ---------- 账本管理 ----------
    refreshBooks() {
      const books = bookStore.getBooks();
      const currentBookId = bookStore.getCurrentBookId();
      const accounts = accountStore.getAccounts(currentBookId);
      const balances = transfer.computeBalances(storage.getRecords());
      const withBalance = accounts.map((item) => {
        const cents = balances[item.id] || 0;
        return Object.assign({}, item, {
          balanceText: store.formatAmount(cents),
          balanceNegative: cents < 0
        });
      });
      this.setData({
        books: books,
        currentBookId: currentBookId,
        accounts: withBalance,
        editingBookId: '',
        bookInput: '',
        editingAccountId: '',
        accountInput: ''
      });
    },

    onTransferTap() {
      wx.navigateTo({ url: '/pages/transfer/transfer' });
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
      this.refreshBudget();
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
          budgetStore.clearBookBudgets(id);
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
      const account = accountStore.getAccount(id);
      if (!account) {
        return;
      }
      const others = accountStore.getAccounts(account.bookId).filter((item) => item.id !== id);
      if (others.length === 0) {
        wx.showToast({ title: '至少保留一个账户', icon: 'none' });
        return;
      }
      const defaultId = accountStore.getDefaultAccountId(account.bookId);
      const target = others.find((item) => item.id === defaultId) || others[0];
      const count = storage.getRecords().filter((item) => item && String(item.accountId) === id).length;
      wx.showModal({
        title: '删除账户',
        content: '删除「' + account.name + '」吗？其下 ' + count + ' 笔记录将转移到「' + target.name + '」账户。',
        confirmText: '删除',
        confirmColor: '#E5484D',
        success: (res) => {
          if (!res.confirm) {
            return;
          }
          storage.moveRecordsToAccount(id, target.id);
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
