// utils/transfer.js
// 账户间转账与余额计算。
// 转账是独立记录 type='transfer'，带 fromAccountId / toAccountId：
//   - 不计入月度收入/支出统计（避免收支虚增）
//   - 只影响账户余额：转出账户 -amount，转入账户 +amount

const storage = require('./storage.js');
const validation = require('./validation.js');

/**
 * 校验转账入参。返回 { valid, errors, cents }
 */
function validateTransfer(input) {
  const source = input || {};
  const errors = {};
  const amountText = String(source.amount === undefined || source.amount === null ? '' : source.amount).trim();
  let cents = 0;
  if (!/^\d+(\.\d{1,2})?$/.test(amountText)) {
    errors.amount = '请输入金额，最多保留两位小数';
  } else {
    cents = Math.round(Number(amountText) * 100);
    if (cents <= 0) {
      errors.amount = '金额需大于 0';
    } else if (cents > validation.MAX_AMOUNT_CENTS) {
      errors.amount = '金额不能超过 9999999.99 元';
    }
  }
  const from = String(source.fromAccountId === undefined || source.fromAccountId === null ? '' : source.fromAccountId);
  const to = String(source.toAccountId === undefined || source.toAccountId === null ? '' : source.toAccountId);
  if (from === '' || to === '') {
    errors.account = '请选择转出与转入账户';
  } else if (from === to) {
    errors.account = '转出与转入账户不能相同';
  }
  const date = String(source.date === undefined || source.date === null ? '' : source.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    errors.date = '请选择日期';
  } else if (date > validation.todayString()) {
    errors.date = '不能选择未来日期';
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors: errors,
    cents: cents
  };
}

/**
 * 计算各账户余额（分）。key 为账户 id。
 * income 计入 accountId；expense 从 accountId 扣；transfer 双向调整。
 */
function computeBalances(records) {
  const balances = {};
  function add(id, delta) {
    if (!id) {
      return;
    }
    balances[id] = (balances[id] || 0) + delta;
  }
  (records || []).forEach(function (record) {
    if (!record) {
      return;
    }
    const amount = Number(record.amount) || 0;
    if (record.type === 'income') {
      add(record.accountId, amount);
    } else if (record.type === 'expense') {
      add(record.accountId, -amount);
    } else if (record.type === 'transfer') {
      add(record.fromAccountId || record.accountId, -amount);
      add(record.toAccountId, amount);
    }
  });
  return balances;
}

/**
 * 写入一条转账记录。返回 { success, record } 或 { success:false, errors }
 */
function saveTransfer(input) {
  const checked = validateTransfer(input);
  if (!checked.valid) {
    return { success: false, errors: checked.errors };
  }
  const source = input;
  const note = String(source.note === undefined || source.note === null ? '' : source.note).trim().slice(0, 40);
  const record = storage.saveRecord({
    amount: checked.cents,
    type: 'transfer',
    category: 'transfer',
    note: note,
    date: source.date,
    bookId: source.bookId || 'book_default',
    accountId: source.fromAccountId,
    fromAccountId: source.fromAccountId,
    toAccountId: source.toAccountId
  });
  return { success: Boolean(record), record: record };
}

module.exports = {
  validateTransfer: validateTransfer,
  computeBalances: computeBalances,
  saveTransfer: saveTransfer
};
