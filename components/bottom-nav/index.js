// components/bottom-nav - 轻量底部导航（避免原生 tabBar 的图片资源依赖）
// 通过当前页面路径计算高亮项；切换用 reLaunch/navigateTo，不依赖 tabBar 配置。
Component({
  properties: {
    active: {
      type: String,
      value: 'index'
    }
  },

  methods: {
    onHome() {
      if (this.data.active === 'index') {
        return;
      }
      wx.reLaunch({ url: '/pages/index/index' });
    },

    onAdd() {
      wx.navigateTo({ url: '/pages/add/add' });
    },

    onSettings() {
      if (this.data.active === 'settings') {
        return;
      }
      wx.navigateTo({ url: '/pages/settings/settings' });
    }
  }
});
