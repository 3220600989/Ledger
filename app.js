// app.js
const recurringStore = require('./utils/recurring-store.js');

App({
  onLaunch() {
    this.generateRecurring();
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

  globalData: {
    userInfo: null
  }
});
