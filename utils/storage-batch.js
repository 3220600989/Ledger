// undefined 表示删除。同步写入失败时，逆序还原已经完成的操作。
function commit(changes) {
  const undo = [];
  try {
    const entries = Object.keys(changes).map(key => ({
      key, before: wx.getStorageSync(key), after: changes[key]
    }));
    for (const entry of entries) {
      const { key, before, after } = entry;
      if (after === undefined) {
        if (before === '' || before == null) continue;
        wx.removeStorageSync(key);
      } else {
        wx.setStorageSync(key, after);
      }
      undo.push(entry);
    }
    return { ok: true };
  } catch (error) {
    let rollbackFailed = false;
    undo.reverse().forEach(({ key, before }) => {
      try {
        if (before === '' || before == null) wx.removeStorageSync(key);
        else wx.setStorageSync(key, before);
      } catch (failure) {
        rollbackFailed = true;
        console.error('恢复本地数据失败', key, failure);
      }
    });
    return { ok: false, error, rollbackFailed };
  }
}

module.exports = { commit };
