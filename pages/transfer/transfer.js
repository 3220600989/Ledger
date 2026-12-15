// transfer.js - 账户间转账
const store = require('../../utils/ledger-store.js');
const bookStore = require('../../utils/book-store.js');
const accountStore = require('../../utils/account-store.js');
const transfer = require('../../utils/transfer.js');

Component({
  data: {
    accounts: [],
    accountNames: [],
    fromIndex: 0,
    toIndex: 0,
    fromName: '',
    toName: '',
    amountInput: '',
    note: '',
    date: '',
    today: '',
    bookId: '',
    errors: {},
    submitting: false
  },

  lifetimes: {
    attached() {
      const now = new Date();
      const pad = (n) => (n < 10 ? '0' + n : String(n));
      const today = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
      const bookId = bookStore.getCurrentBookId();
      const accounts = accountStore.getAccounts(bookId);
      const names = accounts.map((item) => item.name);
      const toIndex = accounts.length > 1 ? 1 : 0;
      this.setData({
        accounts: accounts,
        accountNames: names,
        fromIndex: 0,
        toIndex: toIndex,
        fromName: names[0] || '',
        toName: names[toIndex] || '',
        date: today,
        today: today,
        bookId: bookId,
        errors: {}
      });
    }
  },

  methods: {
    onFromChange(e) {
      const index = Number(e.detail.value);
      const account = this.data.accounts[index];
      if (!account) {
        return;
      }
      this.setData({
        fromIndex: index,
        fromName: account.name,
        'errors.account': ''
      });
    },

    onToChange(e) {
      const index = Number(e.detail.value);
      const account = this.data.accounts[index];
      if (!account) {
        return;
      }
      this.setData({
        toIndex: index,
        toName: account.name,
        'errors.account': ''
      });
    },

    onAmountInput(e) {
      this.setData({ amountInput: e.detail.value, 'errors.amount': '' });
    },

    onNoteInput(e) {
      this.setData({ note: e.detail.value });
    },

    onDateChange(e) {
      this.setData({ date: e.detail.value || '', 'errors.date': '' });
    },

    onSave() {
      if (this.data.submitting) {
        return;
      }
      const from = this.data.accounts[this.data.fromIndex];
      const to = this.data.accounts[this.data.toIndex];
      const result = transfer.validateTransfer({
        amount: this.data.amountInput,
        fromAccountId: from ? from.id : '',
        toAccountId: to ? to.id : '',
        date: this.data.date
      });
      if (!result.valid) {
        this.setData({ errors: result.errors });
        wx.showToast({ title: '请检查填写内容', icon: 'none' });
        return;
      }
      if (this.data.accounts.length < 2) {
        wx.showToast({ title: '至少需要两个账户才能转账', icon: 'none' });
        return;
      }
      this.setData({ submitting: true });
      const saved = transfer.saveTransfer({
        amount: this.data.amountInput,
        fromAccountId: from.id,
        toAccountId: to.id,
        date: this.data.date,
        note: this.data.note,
        bookId: this.data.bookId
      });
      this.setData({ submitting: false });
      if (!saved.success) {
        this.setData({ errors: saved.errors });
        wx.showToast({ title: '转账失败', icon: 'none' });
        return;
      }
      wx.showToast({
        title: '转账已记录',
        icon: 'success',
        duration: 800,
        success: () => {
          setTimeout(() => wx.navigateBack(), 800);
        }
      });
    }
  }
});
