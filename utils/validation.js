// utils/validation.js
// 记账表单校验：金额（元字符串）、日期、分类。返回分单位金额供保存使用。

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function todayString() {
  const now = new Date();
  return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
}

const EARLIEST_DATE = '2000-01-01';
const MAX_AMOUNT_CENTS = 999999999; // 9,999,999.99 元

/**
 * @param {Object} input { amount, date, category }
 * @param {Array} categories 当前类型可用分类
 * @returns {{valid: Boolean, errors: Object, cents: Number}}
 */
function validateRecordForm(input, categories) {
  const source = input || {};
  const list = Array.isArray(categories) ? categories : [];
  const errors = {};
  let cents = 0;

  const amountText = String(source.amount === undefined || source.amount === null ? '' : source.amount).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(amountText)) {
    errors.amount = '请输入金额，最多保留两位小数';
  } else {
    cents = Math.round(Number(amountText) * 100);
    if (cents <= 0) {
      errors.amount = '金额需大于 0';
    } else if (cents > MAX_AMOUNT_CENTS) {
      errors.amount = '金额不能超过 9999999.99 元';
    }
  }

  const date = String(source.date === undefined || source.date === null ? '' : source.date);
  const today = todayString();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    errors.date = '请选择日期';
  } else if (date > today) {
    errors.date = '不能选择未来日期';
  } else if (date < EARLIEST_DATE) {
    errors.date = '日期不能早于 2000 年';
  }

  let categoryFound = false;
  const category = String(source.category === undefined || source.category === null ? '' : source.category);
  for (let i = 0; i < list.length; i += 1) {
    if (list[i] && list[i].key === category) {
      categoryFound = true;
      break;
    }
  }
  if (!categoryFound) {
    errors.category = '请选择分类';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors: errors,
    cents: cents
  };
}

module.exports = {
  validateRecordForm: validateRecordForm,
  MAX_AMOUNT_CENTS: MAX_AMOUNT_CENTS,
  todayString: todayString
};
