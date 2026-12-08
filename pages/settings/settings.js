// settings.js - 月度预算设置与分类管理入口
const store = require('../../utils/ledger-store.js');
const budgetStore = require('../../utils/budget-store.js');
const categoryStore = require('../../utils/category-store.js');
const validation = require('../../utils/validation.js');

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
    month: {
      type: String,
      value: ''
    }
  },

  data: {
    budgetMonth: '',
    budgetInput: '',
    savedText: '',
    categoriesCount: 0,
    errorText: ''
  },

  lifetimes: {
    attached() {
      const key = this.data.month || currentMonthKey();
      this.setData({
        budgetMonth: key,
        categoriesCount: categoryStore.getCategories('expense').length + categoryStore.getCategories('income').length
      });
      this.refreshBudget();
    }
  },

  methods: {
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
      this.setData({
        budgetInput: e.detail.value,
        errorText: ''
      });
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
      const ok = budgetStore.setMonthBudget(parts.year, parts.month, cents);
      if (!ok) {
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
    }
  }
});
