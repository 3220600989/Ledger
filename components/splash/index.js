// components/splash - 启动动画：淡入 → 停留 → 淡出，播完自动消失，可点击跳过
// 纯函数抽出便于单测；组件每次挂载（首页创建）播放一次，等价于冷启动。

// 三阶段时长（毫秒）：淡入 0.5s + 停留 1.7s + 淡出 0.8s = 3s
function getSplashTimings(total) {
  const duration = Number(total) > 0 ? Number(total) : 3000;
  const fadeIn = Math.round(duration * 0.5 / 3);
  const fadeOut = Math.round(duration * 0.8 / 3);
  const hold = duration - fadeIn - fadeOut;
  return { fadeIn: fadeIn, hold: hold, fadeOut: fadeOut, total: duration };
}

Component({
  properties: {
    // 总时长，默认 3000ms
    duration: {
      type: Number,
      value: 3000
    }
  },

  data: {
    visible: true,
    leaving: false
  },

  lifetimes: {
    attached() {
      const t = getSplashTimings(this.data.duration);
      this._leaveTimer = setTimeout(() => this.beginLeave(), t.fadeIn + t.hold);
      this._doneTimer = setTimeout(() => this.finish(), t.total);
    },
    detached() {
      this.clearTimers();
    }
  },

  methods: {
    clearTimers() {
      if (this._leaveTimer) { clearTimeout(this._leaveTimer); this._leaveTimer = null; }
      if (this._doneTimer) { clearTimeout(this._doneTimer); this._doneTimer = null; }
      if (this._skipTimer) { clearTimeout(this._skipTimer); this._skipTimer = null; }
    },
    beginLeave() {
      if (!this.data.visible || this.data.leaving) { return; }
      this.setData({ leaving: true });
    },
    finish() {
      this.clearTimers();
      if (!this.data.visible) { return; }
      this.setData({ visible: false });
      this.triggerEvent('done');
    },
    onTap() {
      // 点击直接跳到淡出阶段，短暂停留后收尾，避免突兀消失
      this.clearTimers();
      this.beginLeave();
      this._skipTimer = setTimeout(() => this.finish(), 240);
    }
  }
});

module.exports = { getSplashTimings: getSplashTimings };
