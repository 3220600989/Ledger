// add.js - 新增 / 编辑记录页（字段校验 + 自定义分类）
const store = require('../../utils/ledger-store.js');
const storage = require('../../utils/storage.js');
const categoryStore = require('../../utils/category-store.js');
const validation = require('../../utils/validation.js');
const bookStore = require('../../utils/book-store.js');
const accountStore = require('../../utils/account-store.js');
const imageStore = require('../../utils/image-store.js');

const ledgerStore = store.createLedgerStore({ storageKey: 'ledger_records_v1' });

function firstKey(list) {
  return list.length > 0 ? list[0].key : '';
}

function findInList(list, key) {
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].key === key) {
      return true;
    }
  }
  return false;
}

Component({
  // 页面路径参数：/pages/add/add?id=xxx 时进入编辑模式
  properties: {
    id: {
      type: String,
      value: ''
    }
  },

  data: {
    pageTitle: '记一笔',
    saveText: '保存记录',
    editingId: '',
    type: 'expense',
    categories: [],
    selectedCategory: '',
    amountInput: '',
    note: '',
    date: '',
    today: '',
    bookId: '',
    bookName: '',
    accounts: [],
    accountNames: [],
    accountIndex: 0,
    accountId: '',
    accountName: '',
    images: [],
    submitting: false,
    errors: {
      amount: '',
      category: '',
      date: ''
    }
  },

  lifetimes: {
    attached() {
      const today = store.todayString();
      const id = this.data.id;
      const categories = categoryStore.getCategories('expense');
      const bookId = bookStore.getCurrentBookId();
      const book = bookStore.getBook(bookId);
      const accounts = accountStore.getAccounts(bookId);
      const defaultAccountId = accountStore.getDefaultAccountId(bookId);

      if (!id) {
        this.setData({
          date: today,
          today: today,
          categories: categories,
          selectedCategory: firstKey(categories),
          bookId: bookId,
          bookName: book ? book.name : '默认账本',
          accounts: accounts,
          accountNames: accounts.map((item) => item.name),
          accountIndex: this.accountIndex(accounts, defaultAccountId),
          accountId: defaultAccountId,
          accountName: this.accountLabel(accounts, defaultAccountId),
          images: []
        });
        return;
      }

      const all = storage.getRecords();
      let target = null;
      for (let i = 0; i < all.length; i += 1) {
        if (String(all[i].id) === String(id)) {
          target = all[i];
          break;
        }
      }

      if (!target) {
        wx.showToast({ title: '记录不存在', icon: 'none' });
        this.setData({
          date: today,
          today: today,
          categories: categories,
          selectedCategory: firstKey(categories)
        });
        return;
      }

      const type = target.type === 'income' ? 'income' : 'expense';
      const list = categoryStore.getCategories(type);
      const selected = findInList(list, target.category)
        ? target.category
        : firstKey(list);

      const targetBookId = String(target.bookId || bookId);
      const targetBook = bookStore.getBook(targetBookId) || book;
      const targetAccounts = accountStore.getAccounts(targetBookId);
      const targetAccountId = String(target.accountId || accountStore.getDefaultAccountId(targetBookId));

      this.setData({
        editingId: String(target.id),
        pageTitle: '编辑记录',
        saveText: '保存修改',
        type: type,
        today: today,
        categories: list,
        selectedCategory: selected,
        amountInput: store.formatAmount(target.amount),
        note: target.note || '',
        date: target.date || today,
        bookId: targetBookId,
        bookName: targetBook ? targetBook.name : '默认账本',
        accounts: targetAccounts,
        accountNames: targetAccounts.map((item) => item.name),
        accountIndex: this.accountIndex(targetAccounts, targetAccountId),
        accountId: targetAccountId,
        accountName: this.accountLabel(targetAccounts, targetAccountId),
        images: Array.isArray(target.images) ? target.images.slice() : []
      });
    }
  },

  methods: {
    accountIndex(accounts, id) {
      for (let i = 0; i < accounts.length; i += 1) {
        if (accounts[i].id === id) {
          return i;
        }
      }
      return 0;
    },

    accountLabel(accounts, id) {
      for (let i = 0; i < accounts.length; i += 1) {
        if (accounts[i].id === id) {
          return accounts[i].name;
        }
      }
      return accounts.length > 0 ? accounts[0].name : '现金';
    },

    onChooseImage() {
      const remain = 9 - this.data.images.length;
      if (remain <= 0) {
        wx.showToast({ title: '最多 9 张图片', icon: 'none' });
        return;
      }
      wx.chooseMedia({
        count: remain,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        success: (res) => {
          const temps = (res.tempFiles || []).map((item) => item.tempFilePath).filter(Boolean);
          const saved = imageStore.saveImages(temps);
          if (saved.length === 0) {
            wx.showToast({ title: '图片保存失败', icon: 'none' });
            return;
          }
          this.setData({ images: this.data.images.concat(saved) });
        },
        fail: () => {}
      });
    },

    onRemoveImage(e) {
      const index = Number(e.currentTarget.dataset.index);
      const images = this.data.images.slice();
      if (index < 0 || index >= images.length) {
        return;
      }
      const removed = images.splice(index, 1);
      imageStore.removeImages(removed);
      this.setData({ images: images });
    },

    onPreviewImage(e) {
      const index = Number(e.currentTarget.dataset.index);
      wx.previewImage({ current: this.data.images[index], urls: this.data.images });
    },

    onAccountChange(e) {
      const index = Number(e.detail.value);
      const account = this.data.accounts[index];
      if (!account) {
        return;
      }
      this.setData({
        accountId: account.id,
        accountName: account.name,
        accountIndex: index
      });
    },

    onTypeChange(e) {
      const type = e.currentTarget.dataset.type;
      const list = categoryStore.getCategories(type);
      this.setData({
        type: type,
        categories: list,
        selectedCategory: firstKey(list),
        errors: {
          amount: this.data.errors.amount,
          category: '',
          date: this.data.errors.date
        }
      });
    },

    onCategoryTap(e) {
      this.setData({
        selectedCategory: e.currentTarget.dataset.key,
        'errors.category': ''
      });
    },

    onAmountInput(e) {
      this.setData({
        amountInput: e.detail.value,
        'errors.amount': ''
      });
    },

    onNoteInput(e) {
      this.setData({
        note: e.detail.value
      });
    },

    onDateChange(e) {
      this.setData({
        date: e.detail.value,
        'errors.date': ''
      });
    },

    onSave() {
      if (this.data.submitting) {
        return;
      }

      const result = validation.validateRecordForm({
        amount: this.data.amountInput,
        date: this.data.date,
        category: this.data.selectedCategory
      }, this.data.categories);

      if (!result.valid) {
        this.setData({ errors: result.errors });
        const messages = [
          result.errors.amount,
          result.errors.category,
          result.errors.date
        ].filter(Boolean);
        wx.showToast({ title: messages[0] || '请检查填写内容', icon: 'none' });
        return;
      }

      const payload = {
        amount: result.cents,
        type: this.data.type,
        category: this.data.selectedCategory,
        note: this.data.note,
        date: this.data.date,
        bookId: this.data.bookId,
        accountId: this.data.accountId,
        images: this.data.images || []
      };

      this.setData({ submitting: true });

      const finish = (success, message) => {
        this.setData({ submitting: false });
        wx.showToast({
          title: success ? message : '保存失败',
          icon: success ? 'success' : 'none',
          duration: 800,
          success: () => {
            if (success) {
              setTimeout(() => {
                wx.navigateBack();
              }, 800);
            }
          }
        });
      };

      if (this.data.editingId) {
        const record = {
          id: this.data.editingId,
          amount: payload.amount,
          type: payload.type,
          category: payload.category,
          note: payload.note,
          date: payload.date,
          bookId: payload.bookId,
          accountId: payload.accountId,
          images: payload.images
        };
        const saved = storage.saveRecord(record);
        finish(Boolean(saved), '已更新');
        return;
      }

      ledgerStore.create(payload).then((result2) => {
        finish(!result2.error, result2.error ? '保存失败' : '已记账');
      });
    }
  }
});
