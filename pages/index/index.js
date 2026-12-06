// index.js - 记账首页
const store = require('../../utils/ledger-store.js');
const storage = require('../../utils/storage.js');

const ledgerStore = store.createLedgerStore({ storageKey: 'ledger_records_v1' });
const WEEK_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function dateString(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

function monthPrefixOf(year, month) {
  return year + '-' + pad(month) + '-';
}

function monthLabelOf(year, month) {
  return year + '年' + month + '月';
}

function makeDateLabel(date, todayStr, yesterdayStr) {
  const parts = date.split('-');
  const short = Number(parts[1]) + '月' + Number(parts[2]) + '日';
  if (date === todayStr) {
    return short + ' · 今天';
  }
  if (date === yesterdayStr) {
    return short + ' · 昨天';
  }
  const week = WEEK_NAMES[new Date(date + 'T00:00:00').getDay()];
  return short + ' · ' + week;
}

Component({
  data: {
    viewYear: 0,
    viewMonth: 0,
    monthPrefix: '',
    monthLabel: '',
    isCurrentMonth: true,
    stats: {
      income: '0.00',
      expense: '0.00',
      balance: '0.00'
    },
    groups: [],
    isEmpty: true
  },

  lifetimes: {
    attached() {
      const now = new Date();
      this.setData({
        viewYear: now.getFullYear(),
        viewMonth: now.getMonth() + 1
      });
      this.syncMonthView();
    }
  },

  pageLifetimes: {
    show() {
      this.loadRecords();
    }
  },

  methods: {
    syncMonthView() {
      const year = this.data.viewYear;
      const month = this.data.viewMonth;
      const now = new Date();
      this.setData({
        monthPrefix: monthPrefixOf(year, month),
        monthLabel: monthLabelOf(year, month),
        isCurrentMonth: year === now.getFullYear() && month === now.getMonth() + 1
      });
    },

    loadRecords() {
      // 先走数据层，保证首次打开时种子数据写入并完成字段校验
      ledgerStore.list().then((result) => {
        if (result.error) {
          wx.showToast({ title: '读取账本失败', icon: 'none' });
          return;
        }
        const records = storage.getMonthRecords(this.data.viewYear, this.data.viewMonth);
        this.buildView(records);
      });
    },

    buildView(records) {
      const now = new Date();
      const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const todayStr = dateString(now);
      const yesterdayStr = dateString(yesterday);

      let income = 0;
      let expense = 0;
      const buckets = {};

      records.slice().sort((a, b) => {
        if (a.date === b.date) {
          return Number(b.createdAt) - Number(a.createdAt);
        }
        return a.date > b.date ? -1 : 1;
      }).forEach((record) => {
        if (record.type === 'income') {
          income += Number(record.amount) || 0;
        } else {
          expense += Number(record.amount) || 0;
        }

        const category = store.findCategory(record.type, record.category);
        const item = {
          id: record.id,
          categoryName: category.name,
          note: record.note || category.name,
          isIncome: record.type === 'income',
          amountText: (record.type === 'income' ? '+' : '-') + store.formatAmount(record.amount)
        };
        if (!buckets[record.date]) {
          buckets[record.date] = [];
        }
        buckets[record.date].push(item);
      });

      const groups = Object.keys(buckets).sort().reverse().map((date) => ({
        date: date,
        label: makeDateLabel(date, todayStr, yesterdayStr),
        items: buckets[date]
      }));

      this.setData({
        stats: {
          income: store.formatAmount(income),
          expense: store.formatAmount(expense),
          balance: store.formatAmount(income - expense)
        },
        groups: groups,
        isEmpty: groups.length === 0
      });
    },

    onMonthChange(e) {
      const delta = Number(e.currentTarget.dataset.delta) || 0;
      if (delta === 0) {
        return;
      }
      const next = new Date(this.data.viewYear, this.data.viewMonth - 1 + delta, 1);
      this.setData({
        viewYear: next.getFullYear(),
        viewMonth: next.getMonth() + 1
      });
      this.syncMonthView();
      this.loadRecords();
    },

    onBackToCurrent() {
      const now = new Date();
      this.setData({
        viewYear: now.getFullYear(),
        viewMonth: now.getMonth() + 1
      });
      this.syncMonthView();
      this.loadRecords();
    },

    onRecordAction(e) {
      const id = e.currentTarget.dataset.id;
      const label = e.currentTarget.dataset.label || '这条记录';
      if (!id) {
        return;
      }
      wx.showActionSheet({
        itemList: ['编辑这条', '删除这条'],
        itemColor: '#1F2D3D',
        success: (res) => {
          if (res.tapIndex === 0) {
            wx.navigateTo({ url: '/pages/add/add?id=' + encodeURIComponent(id) });
            return;
          }
          if (res.tapIndex === 1) {
            wx.showModal({
              title: '删除记录',
              content: '确定删除「' + label + '」吗？删除后不可恢复。',
              confirmText: '删除',
              confirmColor: '#E5484D',
              success: (modalRes) => {
                if (!modalRes.confirm) {
                  return;
                }
                const removed = storage.deleteRecord(id);
                wx.showToast({ title: removed ? '已删除' : '删除失败', icon: 'none' });
                if (removed) {
                  this.loadRecords();
                }
              }
            });
          }
        }
      });
    },

    onAddTap() {
      wx.navigateTo({
        url: '/pages/add/add'
      });
    }
  }
});
