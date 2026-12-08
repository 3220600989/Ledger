// app.js
const recurringStore = require('./utils/recurring-store.js');
const cloudSync = require('./utils/cloud-sync.js');

App({
  onLaunch() {
    this.generateRecurring();
    this.initCloud();
  },

  onShow() {
    this.generateRecurring();
  },

  generateRecurring() {
    try {
      recurringStore.generateDue(new Date());
    } catch (error) {
      // 周期生成失败不应阻断小程序启动
      console.error('周期记账生成失败', error);
    }
  },

  initCloud() {
    const state = cloudSync.status();
    if (!state.available) {
      return;
    }
    try {
      wx.cloud.init({ env: require('./utils/cloud-config.js').CLOUD_ENV, traceUser: true });
    } catch (error) {
      console.error('云开发初始化失败', error);
    }
  },

  globalData: {
    userInfo: null
  }
});
