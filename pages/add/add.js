// add.js - 新增 / 编辑记录页（字段校验 + 自定义分类）
const store = require('../../utils/ledger-store.js');
const storage = require('../../utils/storage.js');
const categoryStore = require('../../utils/category-store.js');
const validation = require('../../utils/validation.js');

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

      if (!id) {
        this.setData({
          date: today,
          today: today,
          categories: categories,
          selectedCategory: firstKey(categories)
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
        date: target.date || today
      });
    }
  },

  methods: {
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

      ledgerStore.create(payload).then((result2) => {
        finish(!result2.error, result2.error ? '保存失败' : '已记账');
      });
    }
  }
});
