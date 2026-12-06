// add.js - 新增 / 编辑记录页
const store = require('../../utils/ledger-store.js');
const storage = require('../../utils/storage.js');

const ledgerStore = store.createLedgerStore({ storageKey: 'ledger_records_v1' });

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
    categories: store.CATEGORIES.expense,
    selectedCategory: 'food',
    amountInput: '',
    note: '',
    date: '',
    submitting: false
  },

  lifetimes: {
    attached() {
      const today = store.todayString();
      const id = this.data.id;
      if (!id) {
        this.setData({ date: today });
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
        this.setData({ date: today });
        return;
      }

      const type = target.type === 'income' ? 'income' : 'expense';
      this.setData({
        editingId: String(target.id),
        pageTitle: '编辑记录',
        saveText: '保存修改',
        type: type,
        categories: store.CATEGORIES[type],
        selectedCategory: target.category,
        amountInput: store.formatAmount(target.amount),
        note: target.note || '',
        date: target.date || today
      });
    }
  },

  methods: {
    onTypeChange(e) {
      const type = e.currentTarget.dataset.type;
      const list = type === 'income' ? store.CATEGORIES.income : store.CATEGORIES.expense;
      this.setData({
        type: type,
        categories: list,
        selectedCategory: list[0].key
      });
    },

    onCategoryTap(e) {
      this.setData({
        selectedCategory: e.currentTarget.dataset.key
      });
    },

    onAmountInput(e) {
      this.setData({
        amountInput: e.detail.value
      });
    },

    onNoteInput(e) {
      this.setData({
        note: e.detail.value
      });
    },

    onDateChange(e) {
      this.setData({
        date: e.detail.value
      });
    },

    onSave() {
      if (this.data.submitting) {
        return;
      }
      const yuan = Number(this.data.amountInput);
      if (!Number.isFinite(yuan) || yuan <= 0) {
        wx.showToast({ title: '请输入有效金额', icon: 'none' });
        return;
      }

      const payload = {
        amount: Math.round(yuan * 100),
        type: this.data.type,
        category: this.data.selectedCategory,
        note: this.data.note,
        date: this.data.date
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
          date: payload.date
        };
        const saved = storage.saveRecord(record);
        finish(Boolean(saved), '已更新');
        return;
      }

      ledgerStore.create(payload).then((result) => {
        finish(!result.error, result.error ? '保存失败' : '已记账');
      });
    }
  }
});
