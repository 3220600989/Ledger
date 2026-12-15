// app.js
const recurringStore = require('./utils/recurring-store.js');
const storage = require('./utils/storage.js');

App({
  onLaunch() {
    this.repairOrphans();
    this.generateRecurring();
  },

  onShow() {
    this.generateRecurring();
  },

  repairOrphans() {
    try {
      storage.repairOrphanAccounts();
    } catch (error) {
      // 修复失败不应阻断小程序启动
      console.error('孤儿记录修复失败', error);
    }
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
