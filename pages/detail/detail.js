// detail.js - 账单详情：展示一条记录的完整信息
const store = require('../../utils/ledger-store.js');
const storage = require('../../utils/storage.js');
const categoryStore = require('../../utils/category-store.js');
const bookStore = require('../../utils/book-store.js');
const accountStore = require('../../utils/account-store.js');

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

// 时间戳转「YYYY-MM-DD HH:mm」
function formatTime(ts) {
  const value = Number(ts);
  if (!Number.isFinite(value) || value <= 0) {
    return '';
  }
  const d = new Date(value);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
    + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

/**
 * 把底层记录组装成详情页展示数据（纯函数，便于测试）
 */
function buildDetail(record) {
  if (!record) {
    return null;
  }
  const category = categoryStore.findCategory(record.type, record.category);
  const book = bookStore.getBook(record.bookId);
  const account = accountStore.getAccount(record.accountId);
  const isIncome = record.type === 'income';
  const isTransfer = record.type === 'transfer';
  const isRecurring = record.source === 'recurring';
  const toAccount = isTransfer ? accountStore.getAccount(record.toAccountId) : null;
  return {
    id: String(record.id),
    amountText: isTransfer
      ? store.formatAmount(record.amount)
      : (isIncome ? '+' : '-') + store.formatAmount(record.amount),
    typeText: isTransfer ? '转账' : (isIncome ? '收入' : '支出'),
    isIncome: isIncome,
    isTransfer: isTransfer,
    categoryName: isTransfer ? '账户转账' : category.name,
    categoryIcon: isTransfer ? '🔁' : category.icon,
    note: record.note || category.name,
    date: record.date || '',
    bookName: book ? book.name : '默认账本',
    accountName: isTransfer
      ? (account ? account.name : '现金') + ' → ' + (toAccount ? toAccount.name : '未知')
      : (account ? account.name : '现金'),
    sourceText: isTransfer ? '账户间转账' : (isRecurring ? '周期记账自动生成' : '手动记录'),
    isRecurring: isRecurring,
    ruleId: record.ruleId || '',
    createdText: formatTime(record.createdAt),
    updatedText: formatTime(record.updatedAt)
  };
}

Component({
  properties: {
    id: { type: String, value: '' }
  },

  data: {
    detail: null,
    notFound: false
  },

  lifetimes: {
    attached() {
      const id = this.data.id;
      let target = null;
      if (id) {
        const all = storage.getRecords();
        for (let i = 0; i < all.length; i += 1) {
          if (String(all[i].id) === String(id)) {
            target = all[i];
            break;
          }
        }
      }
      this.setData({
        detail: buildDetail(target),
        notFound: !target
      });
    }
  },

  methods: {
    onEdit() {
      const id = this.data.detail ? this.data.detail.id : '';
      if (!id) {
        return;
      }
      wx.navigateTo({ url: '/pages/add/add?id=' + encodeURIComponent(id) });
    },

    onViewRule() {
      wx.navigateTo({ url: '/pages/recurring/recurring' });
    },

    onBack() {
      wx.navigateBack();
    }
  }
});

module.exports = {
  buildDetail: buildDetail,
  formatTime: formatTime
};
