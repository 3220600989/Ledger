// utils/category-store.js
// 自定义分类存储：默认分类来自 ledger-store.js，用户增删结果落在本地存储。
// 存储结构：{ expense: [{key,name,icon}...], income: [...] }

const defaults = require('./ledger-store.js').CATEGORIES;

const STORAGE_KEY = 'ledger_categories_v1';

function typeKey(type) {
  return type === 'income' ? 'income' : 'expense';
}

function cloneDefault(type) {
  return defaults[typeKey(type)].map((item) => ({
    key: item.key,
    name: item.name,
    icon: item.icon
  }));
}

function normalizeList(list) {
  if (!Array.isArray(list)) {
    return [];
  }
  return list
    .filter((item) => item && typeof item.key === 'string' && typeof item.name === 'string')
    .map((item) => ({
      key: item.key,
      name: String(item.name).slice(0, 8),
      icon: typeof item.icon === 'string' && item.icon !== '' ? item.icon : '📦'
    }));
}

function readAll() {
  const raw = wx.getStorageSync(STORAGE_KEY);
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.expense) || !Array.isArray(raw.income)) {
    return null;
  }
  return {
    expense: normalizeList(raw.expense),
    income: normalizeList(raw.income),
    removed: raw.removed && typeof raw.removed === 'object' && !Array.isArray(raw.removed) ? raw.removed : {}
  };
}

function writeAll(value) {
  wx.setStorageSync(STORAGE_KEY, value);
}

/**
 * 获取某类型当前可用的分类列表
 */
function getCategories(type) {
  const key = typeKey(type);
  const saved = readAll();
  const list = saved ? saved[key] : cloneDefault(key);
  return list.length > 0 ? list : cloneDefault(key);
}

/**
 * 根据 key 查找分类展示信息。兼容已被删除的默认分类和历史记录。
 */
function findCategory(type, key) {
  const keyType = typeKey(type);
  const target = String(key === undefined || key === null ? '' : key);
  const saved = readAll();
  const pools = [getCategories(keyType), cloneDefault(keyType)];
  for (let i = 0; i < pools.length; i += 1) {
    const list = pools[i];
    for (let j = 0; j < list.length; j += 1) {
      if (list[j].key === target) {
        return list[j];
      }
    }
  }
  // 已删除的分类仍保留展示信息，避免历史记录变成「未分类」
  if (saved && saved.removed && saved.removed[target]) {
    const gone = saved.removed[target];
    return { key: target, name: gone.name, icon: gone.icon || '📦' };
  }
  return { key: target, name: '未分类', icon: '📝' };
}

/**
 * 新增分类，返回新增的分类对象；名称为空或重名时返回 null
 */
function addCategory(type, name, icon) {
  const keyType = typeKey(type);
  const cleanName = String(name === undefined || name === null ? '' : name).trim().slice(0, 8);
  if (cleanName === '') {
    return null;
  }
  const all = readAll() || {
    expense: cloneDefault('expense'),
    income: cloneDefault('income'),
    removed: {}
  };
  if (!all.removed) {
    all.removed = {};
  }
  const list = all[keyType].slice();
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].name === cleanName) {
      return null;
    }
  }
  const created = {
    key: 'custom_' + Date.now() + '_' + Math.floor(Math.random() * 1000000),
    name: cleanName,
    icon: typeof icon === 'string' && icon !== '' ? icon : '📦'
  };
  list.push(created);
  all[keyType] = list;
  writeAll(all);
  return created;
}

/**
 * 删除分类。至少保留一个分类；已使用该分类的历史记录不受影响。
 */
function removeCategory(type, key) {
  const keyType = typeKey(type);
  const all = readAll() || {
    expense: cloneDefault('expense'),
    income: cloneDefault('income'),
    removed: {}
  };
  if (!all.removed) {
    all.removed = {};
  }
  const list = all[keyType];
  if (list.length <= 1) {
    return false;
  }
  const target = String(key === undefined || key === null ? '' : key);
  const removedItem = list.find((item) => item.key === target);
  const next = list.filter((item) => item.key !== target);
  if (next.length === list.length) {
    return false;
  }
  // 记录展示快照，历史账单仍显示原分类名与图标
  if (removedItem) {
    all.removed[target] = { name: removedItem.name, icon: removedItem.icon };
  }
  all[keyType] = next;
  writeAll(all);
  return true;
}

/**
 * 更新分类名称与图标。至少传 name 或 icon 之一；重名返回 false。
 * 历史记录以 key 关联，改名后展示自动同步。
 */
function updateCategory(type, key, changes) {
  const keyType = typeKey(type);
  const target = String(key === undefined || key === null ? '' : key);
  const patch = changes && typeof changes === 'object' ? changes : {};
  const all = readAll() || {
    expense: cloneDefault('expense'),
    income: cloneDefault('income'),
    removed: {}
  };
  if (!all.removed) {
    all.removed = {};
  }
  const list = all[keyType];
  let found = -1;
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].key === target) {
      found = i;
      break;
    }
  }
  if (found < 0) {
    return false;
  }
  let name = list[found].name;
  if (patch.name !== undefined) {
    name = String(patch.name).trim().slice(0, 8);
    if (name === '') {
      return false;
    }
    for (let i = 0; i < list.length; i += 1) {
      if (i !== found && list[i].name === name) {
        return false;
      }
    }
  }
  let icon = list[found].icon;
  if (patch.icon !== undefined) {
    icon = String(patch.icon).trim() || '📦';
  }
  const next = list.slice();
  next[found] = { key: target, name: name, icon: icon };
  all[keyType] = next;
  // 若该分类有删除快照，同步更新，保证历史展示一致
  if (all.removed[target]) {
    all.removed[target] = { name: name, icon: icon };
  }
  writeAll(all);
  return next[found];
}

function renameCategory(type, key, name) {
  return updateCategory(type, key, { name: name });
}

function updateCategoryIcon(type, key, icon) {
  return updateCategory(type, key, { icon: icon });
}

/**
 * 恢复默认分类
 */
function resetCategories() {
  wx.removeStorageSync(STORAGE_KEY);
}

module.exports = {
  getCategories: getCategories,
  findCategory: findCategory,
  addCategory: addCategory,
  removeCategory: removeCategory,
  updateCategory: updateCategory,
  renameCategory: renameCategory,
  updateCategoryIcon: updateCategoryIcon,
  resetCategories: resetCategories
};
