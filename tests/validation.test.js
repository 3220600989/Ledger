// tests/validation.test.js - 表单校验
const assert = require('assert');
const validation = require('../utils/validation.js');

function run() {
  const categories = [{ key: 'food', name: '餐饮' }, { key: 'salary', name: '工资' }];
  const today = validation.todayString();

  const valid = validation.validateRecordForm({
    amount: '35.50', date: today, category: 'food'
  }, categories);
  assert.strictEqual(valid.valid, true, '合法表单通过');
  assert.strictEqual(valid.cents, 3550, '元转分正确');

  const badAmount = validation.validateRecordForm({
    amount: '12.345', date: today, category: 'food'
  }, categories);
  assert.ok(badAmount.errors.amount, '三位小数被拒');

  const zero = validation.validateRecordForm({
    amount: '0', date: today, category: 'food'
  }, categories);
  assert.ok(zero.errors.amount, '零金额被拒');

  const tooLarge = validation.validateRecordForm({
    amount: '10000000', date: today, category: 'food'
  }, categories);
  assert.ok(tooLarge.errors.amount, '超上限被拒');

  const future = validation.validateRecordForm({
    amount: '10', date: '2999-01-01', category: 'food'
  }, categories);
  assert.ok(future.errors.date, '未来日期被拒');

  const old = validation.validateRecordForm({
    amount: '10', date: '1999-01-01', category: 'food'
  }, categories);
  assert.ok(old.errors.date, '过早日期被拒');

  const badCategory = validation.validateRecordForm({
    amount: '10', date: today, category: 'unknown'
  }, categories);
  assert.ok(badCategory.errors.category, '非法分类被拒');

  return 8;
}

module.exports = { name: 'validation 表单校验', run: run };
