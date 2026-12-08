// tests/category.test.js - 自定义分类：默认、增删、删除快照、恢复默认
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  global.wx = mock.createMemory();
  const cat = require('../utils/category-store.js');

  const expense = cat.getCategories('expense');
  const income = cat.getCategories('income');
  assert.ok(expense.length >= 5, '默认支出分类存在');
  assert.ok(income.length >= 3, '默认收入分类存在');

  const created = cat.addCategory('expense', '医疗', '💊');
  assert.ok(created && created.key.indexOf('custom_') === 0, '新增分类返回 key');
  assert.strictEqual(cat.addCategory('expense', '医疗'), null, '重名返回 null');
  assert.strictEqual(cat.addCategory('expense', '   '), null, '空名返回 null');
  assert.strictEqual(cat.getCategories('expense').length, expense.length + 1, '分类数增加');

  assert.strictEqual(cat.findCategory('expense', created.key).name, '医疗', '可查到新分类');

  assert.strictEqual(cat.removeCategory('expense', created.key), true, '删除成功');
  assert.strictEqual(cat.removeCategory('expense', created.key), false, '重复删除返回 false');
  assert.strictEqual(cat.findCategory('expense', created.key).name, '医疗', '删除后历史仍显示原名');
  assert.strictEqual(cat.findCategory('expense', 'not_exist').name, '未分类', '未知分类回退');

  const before = cat.getCategories('income').length;
  for (let i = 0; i < before; i += 1) {
    cat.removeCategory('income', cat.getCategories('income')[0].key);
  }
  assert.strictEqual(cat.getCategories('income').length, 1, '至少保留一个分类');

  cat.resetCategories();
  assert.strictEqual(cat.getCategories('expense').length, expense.length, '恢复默认');

  return 14;
}

module.exports = { name: 'category-store 自定义分类', run: run };
