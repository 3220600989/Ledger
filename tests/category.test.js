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

  // 改名与改图标：新增一个分类后修改，历史 key 关联不变
  const editable = cat.addCategory('expense', '宠物', '🐾');
  const renamed = cat.renameCategory('expense', editable.key, '萌宠');
  assert.ok(renamed && renamed.name === '萌宠', '改名成功');
  assert.strictEqual(cat.findCategory('expense', editable.key).name, '萌宠', '改名后按 key 查到新名');
  const reIconed = cat.updateCategoryIcon('expense', editable.key, '🐶');
  assert.ok(reIconed && reIconed.icon === '🐶', '改图标成功');
  assert.strictEqual(cat.findCategory('expense', editable.key).icon, '🐶', '改图标后展示同步');
  assert.strictEqual(cat.renameCategory('expense', editable.key, '餐饮'), false, '改为重名返回 false');
  assert.strictEqual(cat.renameCategory('expense', editable.key, '   '), false, '改为空名返回 false');
  assert.strictEqual(cat.updateCategory('expense', 'not_exist', { name: 'x' }), false, '未知分类更新返回 false');
  assert.strictEqual(cat.findCategory('expense', editable.key).name, '萌宠', '失败操作不改动数据');
  // 删除后快照也应同步到最新名称
  cat.removeCategory('expense', editable.key);
  assert.strictEqual(cat.findCategory('expense', editable.key).name, '萌宠', '删除快照用最新名称');
  assert.strictEqual(cat.findCategory('expense', editable.key).icon, '🐶', '删除快照用最新图标');

  const before = cat.getCategories('income').length;
  for (let i = 0; i < before; i += 1) {
    cat.removeCategory('income', cat.getCategories('income')[0].key);
  }
  assert.strictEqual(cat.getCategories('income').length, 1, '至少保留一个分类');

  cat.resetCategories();
  assert.strictEqual(cat.getCategories('expense').length, expense.length, '恢复默认');

  return 25;
}

module.exports = { name: 'category-store 自定义分类', run: run };
