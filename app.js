// app.js
const recurringStore = require('./utils/recurring-store.js');
const storage = require('./utils/storage.js');
const backupUtil = require('./utils/backup.js');

App({
  onLaunch() {
    this.migrateStorage();
    this.repairOrphans();
    this.generateRecurring();
  },

  onShow() {
    this.generateRecurring();
  },

  // 老数据迁往按月分片前，先静默导出一份 JSON 备份，失败也不阻断迁移
  migrateStorage() {
    try {
      const legacy = wx.getStorageSync(storage.STORAGE_KEY);
      const migrated = wx.getStorageSync(storage.SHARDED_FLAG);
      if (migrated !== true && Array.isArray(legacy) && legacy.length > 0) {
        if (typeof wx.getFileSystemManager === 'function') {
          try {
            backupUtil.silentBackup();
          } catch (error) {
            console.error('迁移前备份失败', error);
          }
        }
      }
      storage.migrateIfNeeded();
    } catch (error) {
      console.error('存储迁移失败', error);
    }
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
