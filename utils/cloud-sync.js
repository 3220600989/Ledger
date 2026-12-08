// utils/cloud-sync.js
// 云同步：以 updatedAt 为增量标记，本地与云端双向合并，冲突以 updatedAt 大者为准。
// 删除用软删除标记，避免被旧数据恢复。
// 未配置云环境或未开通云开发时优雅降级，所有函数返回结构化结果。

const config = require('./cloud-config.js');
const storage = require('./storage.js');

const LAST_SYNC_KEY = 'ledger_sync_meta_v1';
const OPENID_KEY = 'ledger_sync_openid_v1';

function ok(data) {
  return { success: true, data: data, error: null };
}

function fail(message) {
  return { success: false, data: null, error: message };
}

function hasCloud() {
  return typeof wx !== 'undefined' && wx.cloud && typeof wx.cloud.init === 'function';
}

function ensureInit() {
  if (!config.isConfigured() || !hasCloud()) {
    return false;
  }
  if (!ensureInit.done) {
    wx.cloud.init({ env: config.CLOUD_ENV, traceUser: true });
    ensureInit.done = true;
  }
  return true;
}

function getDb() {
  return wx.cloud.database();
}

function readMeta() {
  const raw = wx.getStorageSync(LAST_SYNC_KEY);
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

function writeMeta(value) {
  wx.setStorageSync(LAST_SYNC_KEY, value);
}

function status() {
  if (!config.isConfigured()) {
    return { available: false, configured: false, reason: '未配置云开发环境' };
  }
  if (!hasCloud()) {
    return { available: false, configured: true, reason: '当前基础库不支持云开发' };
  }
  return { available: true, configured: true, reason: '' };
}

/**
 * 云函数 login 换取 openid，结果缓存在本地
 */
function getOpenid() {
  if (!ensureInit()) {
    return Promise.resolve(fail(status().reason || '云同步不可用'));
  }
  const cached = wx.getStorageSync(OPENID_KEY);
  if (typeof cached === 'string' && cached !== '') {
    return Promise.resolve(ok(cached));
  }
  return wx.cloud.callFunction({ name: 'login' }).then((res) => {
    const openid = res && res.result && res.result.openid;
    if (!openid) {
      return fail('登录失败，未获取到 openid');
    }
    wx.setStorageSync(OPENID_KEY, openid);
    return ok(openid);
  }).catch((error) => fail(error && error.message ? error.message : '登录失败'));
}

function normalizeDoc(doc) {
  if (!doc || typeof doc !== 'object') {
    return null;
  }
  const data = Object.assign({}, doc);
  delete data._id;
  delete data._openid;
  return data;
}

/**
 * 拉取云端集合的全部文档（云数据库单次最多 100 条，分页处理）
 */
function pullCollection(name) {
  const db = getDb();
  const collection = db.collection(name);
  function page(skip, acc) {
    return collection.skip(skip).limit(100).get().then((res) => {
      const list = res && Array.isArray(res.data) ? res.data : [];
      const next = acc.concat(list.map(normalizeDoc).filter(Boolean));
      if (list.length < 100) {
        return ok(next);
      }
      return page(skip + list.length, next);
    });
  }
  return page(0, []);
}

/**
 * 把本地记录写入云端，以 id 作为文档 _id，存在则更新
 */
function pushCollection(name, records) {
  const db = getDb();
  const collection = db.collection(name);
  const list = Array.isArray(records) ? records : [];

  function upsert(index) {
    if (index >= list.length) {
      return Promise.resolve(0);
    }
    const row = list[index];
    if (!row || row.id === undefined || row.id === null) {
      return upsert(index + 1);
    }
    const docId = String(row.id);
    const data = Object.assign({}, row, { updatedAt: Number(row.updatedAt) || Date.now() });
    return collection.doc(docId).get().then(() => {
      return collection.doc(docId).update({ data: data }).then(() => 1);
    }).catch(() => {
      return collection.add({ data: Object.assign({ _id: docId }, data) }).then(() => 1);
    }).then((count) => upsert(index + 1).then((rest) => count + rest));
  }

  return upsert(0).then((count) => ok(count));
}

function getLocalCollection(name, includeDeleted) {
  if (name === 'records') {
    return includeDeleted ? storage.getRecordsForSync() : storage.getRecords();
  }
  return [];
}

function writeLocalCollection(name, records) {
  if (name !== 'records') {
    return false;
  }
  // 云端数据覆盖本地：以 id 合并，updatedAt 大者胜出
  const local = storage.getRecordsForSync();
  const map = {};
  local.forEach((item) => { map[String(item.id)] = item; });
  (records || []).forEach((item) => {
    if (!item || item.id === undefined || item.id === null) {
      return;
    }
    const id = String(item.id);
    const existing = map[id];
    if (!existing || Number(item.updatedAt) > Number(existing.updatedAt)) {
      map[id] = item;
    }
  });
  wx.setStorageSync('ledger_records_v1', Object.keys(map).map((key) => map[key]));
  return true;
}

/**
 * 双向同步全部集合
 */
function syncAll() {
  const check = status();
  if (!check.available) {
    return Promise.resolve(fail(check.reason));
  }
  return getOpenid().then((auth) => {
    if (!auth.success) {
      return auth;
    }
    const results = {};
    let chain = Promise.resolve(ok({}));

    config.COLLECTIONS.forEach((name) => {
      chain = chain.then((prev) => {
        if (!prev.success) {
          return prev;
        }
        return pullCollection(name).then((pulled) => {
          if (!pulled.success) {
            return fail('拉取 ' + name + ' 失败：' + pulled.error);
          }
          const local = getLocalCollection(name, true);
          writeLocalCollection(name, pulled.data);
          return pushCollection(name, local).then((pushed) => {
            if (!pushed.success) {
              return fail('上传 ' + name + ' 失败：' + pushed.error);
            }
            results[name] = { pulled: pulled.data.length, pushed: pushed.data };
            return ok(results);
          });
        });
      });
    });

    return chain.then((res) => {
      if (!res.success) {
        return res;
      }
      writeMeta({ lastSyncAt: Date.now(), openid: auth.data, counts: results });
      return ok(results);
    });
  }).catch((error) => fail(error && error.message ? error.message : '同步失败'));
}

module.exports = {
  status: status,
  getOpenid: getOpenid,
  syncAll: syncAll,
  pullCollection: pullCollection,
  pushCollection: pushCollection,
  writeLocalCollection: writeLocalCollection,
  LAST_SYNC_KEY: LAST_SYNC_KEY
};
