// tests/mock-wx.js
// 测试用 wx API 内存实现：所有数据在内存中，不触碰真实设备存储。

function createMemory() {
  const data = {};

  return {
    getStorageSync(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : '';
    },
    setStorageSync(key, value) {
      data[key] = value;
    },
    removeStorageSync(key) {
      delete data[key];
    },
    clearStorageSync() {
      Object.keys(data).forEach((key) => delete data[key]);
    },
    showToast() {},
    showModal() {},
    showActionSheet() {},
    navigateTo() {},
    navigateBack() {},
    _data: data
  };
}

function installComponent() {
  global.Component = function captureComponent() {};
}

module.exports = {
  createMemory: createMemory,
  installComponent: installComponent
};
