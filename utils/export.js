// utils/export.js
// 导出账本为 CSV。金额以「分」存整数，导出时转成元并保留两位小数。
// CSV 加 UTF-8 BOM，避免 Excel 打开中文乱码。

const storage = require('./storage.js');
const bookStore = require('./book-store.js');
const accountStore = require('./account-store.js');
const categoryStore = require('./category-store.js');

const BOM = '\uFEFF';

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function monthKey(year, month) {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
    return '';
  }
  return y + '-' + pad(m);
}

function csvCell(value) {
  const text = String(value === undefined || value === null ? '' : value);
  if (/[",\n\r]/.test(text)) {
    return '"' + text.replace(/"/g, '""') + '"';
  }
  return text;
}

function toCsv(records) {
  const header = ['日期', '类型', '分类', '备注', '金额(元)', '账本', '账户'];
  const lines = [header.map(csvCell).join(',')];
  let incomeTotal = 0;
  let expenseTotal = 0;

  (records || []).forEach((record) => {
    if (!record) {
      return;
    }
    const isTransfer = record.type === 'transfer';
    const category = isTransfer
      ? { name: '转账' }
      : categoryStore.findCategory(record.type, record.category);
    const book = bookStore.getBook(record.bookId);
    const account = accountStore.getAccount(record.accountId);
    const toAccount = isTransfer ? accountStore.getAccount(record.toAccountId) : null;
    const sign = record.type === 'income' ? '' : (isTransfer ? '' : '-');
    const amount = (Number(record.amount) || 0) / 100;
    const typeText = isTransfer ? '转账' : (record.type === 'income' ? '收入' : '支出');
    const noteText = isTransfer
      ? ((account ? account.name : '') + ' → ' + (toAccount ? toAccount.name : '') + (record.note ? ' · ' + record.note : ''))
      : (record.note || '');
    const row = [
      record.date || '',
      typeText,
      category.name || record.category || '',
      noteText,
      sign + amount.toFixed(2),
      book ? book.name : '默认账本',
      account ? account.name : '现金'
    ];
    lines.push(row.map(csvCell).join(','));

    if (!isTransfer && record.type === 'income') {
      incomeTotal += Number(record.amount) || 0;
    } else if (!isTransfer && record.type === 'expense') {
      expenseTotal += Number(record.amount) || 0;
    }
  });

  const balance = (incomeTotal - expenseTotal) / 100;
  lines.push('');
  lines.push(['合计', '总收入', '', '', (incomeTotal / 100).toFixed(2), '', ''].map(csvCell).join(','));
  lines.push(['合计', '总支出', '', '', (expenseTotal / 100).toFixed(2), '', ''].map(csvCell).join(','));
  lines.push(['合计', '结余', '', '', balance.toFixed(2), '', ''].map(csvCell).join(','));

  return BOM + lines.join('\r\n');
}

/**
 * 导出指定范围记录为 CSV 文本
 * @param {Object} options { scope: 'all'|'month', year, month, bookId }
 */
function buildCsv(options) {
  const config = options || {};
  let records = storage.getRecords();
  if (config.bookId) {
    records = records.filter((item) => item && String(item.bookId) === String(config.bookId));
  }
  if (config.scope === 'month') {
    const key = monthKey(config.year, config.month);
    if (key !== '') {
      const prefix = key + '-';
      records = records.filter((item) => item && typeof item.date === 'string' && item.date.indexOf(prefix) === 0);
    }
  }
  records = records.slice().sort((a, b) => {
    if (a.date === b.date) {
      return Number(a.createdAt) - Number(b.createdAt);
    }
    return a.date > b.date ? 1 : -1;
  });
  return toCsv(records);
}

/**
 * 把 CSV 写到本地用户目录，返回文件路径
 */
function writeCsvFile(csvText, fileName) {
  const fs = wx.getFileSystemManager();
  const name = fileName || ('ledger-' + Date.now() + '.csv');
  const path = wx.env.USER_DATA_PATH + '/' + name;
  fs.writeFileSync(path, csvText, 'utf8');
  return path;
}

/**
 * 导出并打开预览（用户可在微信中转发保存）
 * @param {Object} options { scope, year, month, bookId, open: Boolean }
 */
function exportCsv(options) {
  const config = options || {};
  try {
    const csv = buildCsv(config);
    const suffix = config.scope === 'month' ? monthKey(config.year, config.month) : 'all';
    const path = writeCsvFile(csv, 'ledger-' + suffix + '.csv');
    if (config.open !== false && typeof wx.openDocument === 'function') {
      wx.openDocument({
        filePath: path,
        fileType: 'csv',
        showMenu: true,
        fail: () => {}
      });
    }
    return { success: true, path: path, bytes: csv.length };
  } catch (error) {
    return {
      success: false,
      error: error && error.message ? error.message : '导出失败'
    };
  }
}

module.exports = {
  buildCsv: buildCsv,
  exportCsv: exportCsv,
  toCsv: toCsv,
  writeCsvFile: writeCsvFile,
  monthKey: monthKey
};
