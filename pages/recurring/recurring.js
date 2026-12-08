// recurring.js - 周期记账规则管理
const store = require('../../utils/ledger-store.js');
const categoryStore = require('../../utils/category-store.js');
const recurringStore = require('../../utils/recurring-store.js');
const validation = require('../../utils/validation.js');
const bookStore = require('../../utils/book-store.js');
const accountStore = require('../../utils/account-store.js');

Component({
  data: {
    rules: [],
    amountInput: '',
    note: '',
    day: 1,
    days: [],
    type: 'expense',
    categories: [],
    selectedCategory: '',
    bookName: '',
    editingId: '',
    errorText: ''
  },

  lifetimes: {
    attached() {
      const days = [];
      for (let i = 1; i <= 28; i += 1) {
        days.push(i);
      }
      const categories = categoryStore.getCategories('expense');
      const book = bookStore.getBook(bookStore.getCurrentBookId());
      this.setData({
        days: days,
        categories: categories,
        selectedCategory: categories.length > 0 ? categories[0].key : '',
        bookName: book ? book.name : '默认账本'
      });
      this.refreshRules();
    }
  },

  methods: {
    refreshRules() {
      const raw = recurringStore.getRules();
      const rules = raw.map((item) => {
        const cat = categoryStore.findCategory(item.type, item.category);
        const book = bookStore.getBook(item.bookId);
        const account = accountStore.getAccount(item.accountId);
        return {
          id: item.id,
          amountText: store.formatAmount(item.amount),
          typeText: item.type === 'income' ? '收入' : '支出',
          isIncome: item.type === 'income',
          categoryName: cat.name,
          icon: cat.icon,
          note: item.note || '周期记账',
          dayText: '每月 ' + item.day + ' 日',
          enabled: item.enabled,
          lastGeneratedMonth: item.lastGeneratedMonth || '尚未生成',
          bookName: book ? book.name : '默认账本',
          accountName: account ? account.name : '现金'
        };
      });
      this.setData({ rules: rules });
    },

    onTypeChange(e) {
      const type = e.currentTarget.dataset.type;
      const list = categoryStore.getCategories(type);
      this.setData({
        type: type,
        categories: list,
        selectedCategory: list.length > 0 ? list[0].key : ''
      });
    },

    onCategoryTap(e) {
      this.setData({ selectedCategory: e.currentTarget.dataset.key });
    },

    onAmountInput(e) {
      this.setData({ amountInput: e.detail.value, errorText: '' });
    },

    onNoteInput(e) {
      this.setData({ note: e.detail.value });
    },

    onDayChange(e) {
      this.setData({ day: Number(e.detail.value) + 1 });
    },

    onToggle(e) {
      const id = e.currentTarget.dataset.id;
      const rule = recurringStore.getRule(id);
      if (!rule) {
        return;
      }
      recurringStore.updateRule(id, { enabled: !rule.enabled });
      this.refreshRules();
    },

    onDelete(e) {
      const id = e.currentTarget.dataset.id;
      wx.showModal({
        title: '删除规则',
        content: '删除后将不再自动生成记录，已有记录不受影响。',
        confirmText: '删除',
        confirmColor: '#E5484D',
        success: (res) => {
          if (!res.confirm) {
            return;
          }
          recurringStore.removeRule(id);
          this.refreshRules();
          wx.showToast({ title: '已删除', icon: 'none' });
        }
      });
    },

    onAdd() {
      const text = String(this.data.amountInput || '').trim();
      if (!/^\d+(\.\d{1,2})?$/.test(text)) {
        this.setData({ errorText: '请输入有效金额，最多两位小数' });
        return;
      }
      const cents = Math.round(Number(text) * 100);
      if (cents <= 0 || cents > validation.MAX_AMOUNT_CENTS) {
        this.setData({ errorText: '金额需在 0.01 到 9999999.99 之间' });
        return;
      }
      const created = recurringStore.addRule({
        amount: cents,
        type: this.data.type,
        category: this.data.selectedCategory,
        note: this.data.note,
        day: this.data.day
      });
      if (!created) {
        this.setData({ errorText: '添加失败，请检查日期' });
        return;
      }
      this.setData({ amountInput: '', note: '', errorText: '' });
      this.refreshRules();
      wx.showToast({ title: '规则已添加', icon: 'success' });
    }
  }
});
