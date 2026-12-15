// index.js - 记账首页（统计 / 筛选 / 图表 / 预算 / 加载态）
const store = require('../../utils/ledger-store.js');
const storage = require('../../utils/storage.js');
const categoryStore = require('../../utils/category-store.js');
const budgetStore = require('../../utils/budget-store.js');
const bookStore = require('../../utils/book-store.js');
const accountStore = require('../../utils/account-store.js');

const ledgerStore = store.createLedgerStore({ storageKey: 'ledger_records_v1' });
const WEEK_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const MONTH_POETIC = ['一月的账', '二月的账', '三月的账', '四月的账', '五月的账', '六月的账', '七月的账', '八月的账', '九月的账', '十月的账', '十一月的账', '十二月的账'];
const MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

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

function monthGreetOf(year, month) {
  const m = Number(month) || 1;
  return MONTH_EN[m - 1] + ', ' + year;
}

function monthPoeticOf(year, month) {
  const m = Number(month) || 1;
  return MONTH_POETIC[m - 1];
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

// 近 N 个月收支趋势（默认 6，可切 12），柱状高度按最大值的比例换算为 rpx
function buildTrend(year, month, allRecords, count) {
  const months = Number(count) === 12 ? 12 : 6;
  const list = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const d = new Date(Number(year), Number(month) - 1 - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const prefix = monthPrefixOf(y, m);
    let income = 0;
    let expense = 0;
    (allRecords || []).forEach((record) => {
      if (!record || typeof record.date !== 'string' || record.date.indexOf(prefix) !== 0) {
        return;
      }
      if (record.type === 'transfer') {
        return;
      }
      if (record.type === 'income') {
        income += Number(record.amount) || 0;
      } else {
        expense += Number(record.amount) || 0;
      }
    });
    list.push({
      key: prefix,
      label: m + '月',
      income: income,
      expense: expense,
      incomeHeight: 4,
      expenseHeight: 4
    });
  }
  let max = 1;
  list.forEach((item) => {
    max = Math.max(max, item.income, item.expense);
  });
  list.forEach((item) => {
    item.incomeHeight = Math.max(4, Math.round(item.income / max * 150));
    item.expenseHeight = Math.max(4, Math.round(item.expense / max * 150));
    item.incomeShort = shortAmount(item.income);
    item.expenseShort = shortAmount(item.expense);
  });
  return list;
}

function shortAmount(cents) {
  const value = Number(cents) || 0;
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  // 金额单位为分：千元 = 100000 分，万元 = 1000000 分
  if (abs >= 1000000) {
    return sign + trimTrailingZero((abs / 1000000).toFixed(1)) + 'w';
  }
  if (abs >= 100000) {
    return sign + trimTrailingZero((abs / 100000).toFixed(1)) + 'k';
  }
  return String(Math.round(value / 100));
}

// 去掉小数末尾的 .0，如 1.0k -> 1k，保留 3.5k
function trimTrailingZero(text) {
  return text.replace(/\.0$/, '');
}

// 按分类汇总支出占比
function buildCategoryStats(records) {
  const buckets = {};
  let total = 0;
  (records || []).forEach((record) => {
    if (!record || record.type !== 'expense') {
      return;
    }
    const amount = Number(record.amount) || 0;
    const category = categoryStore.findCategory('expense', record.category);
    if (!buckets[category.key]) {
      buckets[category.key] = {
        key: category.key,
        icon: category.icon,
        name: category.name,
        amount: 0,
        pct: 0,
        barWidth: 0,
        amountText: '0.00'
      };
    }
    buckets[category.key].amount += amount;
    total += amount;
  });
  const list = Object.keys(buckets).map((key) => buckets[key]);
  list.sort((a, b) => b.amount - a.amount);
  list.forEach((item) => {
    item.pct = total > 0 ? Math.round(item.amount / total * 100) : 0;
    item.barWidth = item.pct;
    item.amountText = store.formatAmount(item.amount);
  });
  return list;
}

Component({
  data: {
    viewYear: 0,
    viewMonth: 0,
    monthPrefix: '',
    monthLabel: '',
    monthGreet: '',
    monthPoetic: '',
    isCurrentMonth: true,
    today: '',
    stats: {
      income: '0.00',
      expense: '0.00',
      balance: '0.00'
    },
    groups: [],
    isEmpty: true,
    emptyText: '',
    emptyHint: '',
    loading: true,
    loadError: '',
    showFilter: false,
    keyword: '',
    filterCategory: '',
    startDate: '',
    endDate: '',
    filterActive: false,
    filterCount: 0,
    filterCategories: [],
    budgetCents: 0,
    budgetText: '',
    budgetPct: 0,
    budgetOver: false,
    budgetRemainText: '',
    budgetOverText: '',
    trend: [],
    trendMonths: 6,
    categoryStats: [],
    bookId: '',
    bookName: '',
    bookNames: [],
    bookIndex: 0,
    // 启动动画在账目数据就绪、首屏可渲染后才挂载，避免加载慢时动画被后台消耗
    splashReady: false
  },

  lifetimes: {
    attached() {
      const now = new Date();
      this.setData({
        viewYear: now.getFullYear(),
        viewMonth: now.getMonth() + 1,
        today: dateString(now)
      });
      this.syncBookView();
      this.syncMonthView();
    }
  },

  pageLifetimes: {
    show() {
      this.loadRecords();
    }
  },

  methods: {
    syncBookView() {
      const books = bookStore.getBooks();
      const currentId = bookStore.getCurrentBookId();
      let index = 0;
      for (let i = 0; i < books.length; i += 1) {
        if (books[i].id === currentId) {
          index = i;
          break;
        }
      }
      const current = books[index];
      this.setData({
        bookId: current ? current.id : '',
        bookName: current ? current.name : '默认账本',
        bookNames: books.map((item) => item.name),
        bookIndex: index
      });
    },

    onBookChange(e) {
      const books = bookStore.getBooks();
      const index = Number(e.detail.value);
      if (!books[index] || index === this.data.bookIndex) {
        return;
      }
      bookStore.setCurrentBookId(books[index].id);
      this.syncBookView();
      this.loadRecords();
    },

    onBookManageTap() {
      wx.navigateTo({ url: '/pages/settings/settings?tab=book' });
    },

    syncMonthView() {
      const year = this.data.viewYear;
      const month = this.data.viewMonth;
      const now = new Date();
      this.setData({
        monthPrefix: monthPrefixOf(year, month),
        monthLabel: monthLabelOf(year, month),
        monthGreet: monthGreetOf(year, month),
        monthPoetic: monthPoeticOf(year, month),
        isCurrentMonth: year === now.getFullYear() && month === now.getMonth() + 1
      });
    },

    loadRecords() {
      if (!this.data.viewYear || !this.data.viewMonth) {
        return;
      }
      this.setData({ loading: true, loadError: '' });
      const year = this.data.viewYear;
      const month = this.data.viewMonth;

      // 先走数据层，保证首次打开时种子数据写入并完成字段校验
      ledgerStore.list().then((result) => {
        if (result.error) {
          throw new Error('读取账本失败：' + (result.error.message || '未知错误'));
        }
        this.syncBookView();
        const bookId = this.data.bookId;
        const all = storage.getBookRecords(bookId);
        const monthRecords = storage.getMonthRecords(year, month).filter((item) => {
          return item && String(item.bookId) === bookId;
        });
        const budget = budgetStore.getMonthBudget(year, month, bookId);
        this.buildView(monthRecords, all, budget);
        this.setData({ loading: false, splashReady: true });
      }).catch((error) => {
        this.setData({
          loading: false,
          splashReady: true,
          loadError: error && error.message ? error.message : '读取账本失败'
        });
      });
    },

    applyFilters(records) {
      const keyword = String(this.data.keyword || '').trim().toLowerCase();
      const category = String(this.data.filterCategory || '');
      const start = String(this.data.startDate || '');
      const end = String(this.data.endDate || '');
      return (records || []).filter((record) => {
        if (keyword) {
          const info = categoryStore.findCategory(record.type, record.category);
          const haystack = String(record.note || '') + ' ' + info.name;
          if (haystack.toLowerCase().indexOf(keyword) < 0) {
            return false;
          }
        }
        if (category && record.category !== category) {
          return false;
        }
        if (start && record.date < start) {
          return false;
        }
        if (end && record.date > end) {
          return false;
        }
        return true;
      });
    },

    buildView(monthRecords, allRecords, budgetCents) {
      const filtered = this.applyFilters(monthRecords);
      const now = new Date();
      const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const todayStr = dateString(now);
      const yesterdayStr = dateString(yesterday);

      let income = 0;
      let expense = 0;
      const buckets = {};

      filtered.slice().sort((a, b) => {
        if (a.date === b.date) {
          return Number(b.createdAt) - Number(a.createdAt);
        }
        return a.date > b.date ? -1 : 1;
      }).forEach((record) => {
        const isTransfer = record.type === 'transfer';
        if (!isTransfer) {
          if (record.type === 'income') {
            income += Number(record.amount) || 0;
          } else {
            expense += Number(record.amount) || 0;
          }
        }

        const category = categoryStore.findCategory(record.type, record.category);
        const item = {
          id: record.id,
          icon: isTransfer ? '🔁' : category.icon,
          categoryName: isTransfer ? '转账' : category.name,
          note: record.note || category.name,
          isIncome: record.type === 'income',
          isTransfer: isTransfer,
          isRecurring: record.source === 'recurring',
          amountText: isTransfer
            ? store.formatAmount(record.amount)
            : (record.type === 'income' ? '+' : '-') + store.formatAmount(record.amount)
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

      const budget = Number(budgetCents) || 0;
      const budgetOver = budget > 0 && expense > budget;
      const filterActive = this.data.keyword !== ''
        || this.data.filterCategory !== ''
        || this.data.startDate !== ''
        || this.data.endDate !== '';

      const seen = {};
      const filterCategories = [];
      (allRecords || []).forEach((record) => {
        if (record.type === 'transfer') {
          return;
        }
        const info = categoryStore.findCategory(record.type, record.category);
        if (!seen[info.key]) {
          seen[info.key] = true;
          filterCategories.push(info);
        }
      });

      this.setData({
        stats: {
          income: store.formatAmount(income),
          expense: store.formatAmount(expense),
          balance: store.formatAmount(income - expense)
        },
        groups: groups,
        isEmpty: groups.length === 0,
        emptyText: filterActive ? '没有匹配的记录' : this.data.monthLabel + '还没有记账记录',
        emptyHint: filterActive ? '试试修改筛选条件' : '点击下方 + 记下第一笔',
        filterActive: filterActive,
        filterCount: filtered.length,
        filterCategories: filterCategories,
        trend: buildTrend(this.data.viewYear, this.data.viewMonth, allRecords, this.data.trendMonths),
        categoryStats: buildCategoryStats(filtered),
        budgetCents: budget,
        budgetText: budget > 0 ? store.formatAmount(budget) : '',
        budgetPct: budget > 0 ? Math.min(100, Math.round(expense / budget * 100)) : 0,
        budgetOver: budgetOver,
        budgetRemainText: budget > 0 ? store.formatAmount(Math.max(0, budget - expense)) : '',
        budgetOverText: budget > 0 ? store.formatAmount(Math.max(0, expense - budget)) : ''
      });
    },

    onRetry() {
      this.loadRecords();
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

    onTrendMonthsChange(e) {
      const months = Number(e.currentTarget.dataset.months) === 12 ? 12 : 6;
      if (months === this.data.trendMonths) {
        return;
      }
      this.setData({ trendMonths: months });
      this.refreshFiltered();
    },

    onToggleFilter() {
      this.setData({ showFilter: !this.data.showFilter });
    },

    onKeywordInput(e) {
      this.setData({ keyword: e.detail.value || '', filterActive: true });
      this.refreshFiltered();
    },

    onCategoryFilterTap(e) {
      this.setData({ filterCategory: e.currentTarget.dataset.key || '' });
      this.refreshFiltered();
    },

    onStartDateChange(e) {
      this.setData({ startDate: e.detail.value || '' });
      this.refreshFiltered();
    },

    onEndDateChange(e) {
      this.setData({ endDate: e.detail.value || '' });
      this.refreshFiltered();
    },

    onResetFilter() {
      this.setData({
        keyword: '',
        filterCategory: '',
        startDate: '',
        endDate: ''
      });
      this.refreshFiltered();
    },

    refreshFiltered() {
      const bookId = this.data.bookId;
      const all = storage.getBookRecords(bookId);
      const monthRecords = storage.getMonthRecords(this.data.viewYear, this.data.viewMonth).filter((item) => {
        return item && String(item.bookId) === bookId;
      });
      const budget = budgetStore.getMonthBudget(this.data.viewYear, this.data.viewMonth, bookId);
      this.buildView(monthRecords, all, budget);
    },

    onBudgetTap() {
      const key = budgetStore.monthKey(this.data.viewYear, this.data.viewMonth);
      wx.navigateTo({ url: '/pages/settings/settings?month=' + encodeURIComponent(key) });
    },

    onRecordTap(e) {
      const id = e.currentTarget.dataset.id;
      if (!id) {
        return;
      }
      wx.navigateTo({ url: '/pages/detail/detail?id=' + encodeURIComponent(id) });
    },

    onRecordAction(e) {
      const id = e.currentTarget.dataset.id;
      const label = e.currentTarget.dataset.label || '这条记录';
      if (!id) {
        return;
      }
      wx.showActionSheet({
        itemList: ['编辑这条', '删除这条'],
        itemColor: '#34362F',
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
              confirmColor: '#D18A6A',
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
    },

    // 启动动画播放完毕（组件遮罩已自行移除）；首页无需额外处理，保留钩子便于后续扩展
    onSplashDone() {}
  }
});

module.exports = {
  buildTrend: buildTrend,
  buildCategoryStats: buildCategoryStats,
  shortAmount: shortAmount,
  monthGreetOf: monthGreetOf,
  monthPoeticOf: monthPoeticOf
};
