// components/splash - 启动动画：淡入 → 停留 → 淡出，播完自动消失，可点击跳过
// 计时起点由首页控制：数据加载完成、首屏可渲染时才挂载本组件（wx:if），
// 避免冷启动加载慢时动画在后台被消耗、用户真正看到画面时已接近结束。
// 收尾以 CSS animationend（渲染线程）为准，与所见画面严格同步；
// JS setTimeout 仅作兜底，防止 animationend 因异常未触发导致遮罩残留。

// 总时长默认 4500ms：淡入 600 + 停留 3000 + 淡出 900
const DEFAULT_DURATION = 4500;

function getSplashTimings(total) {
  const duration = Number(total) > 0 ? Number(total) : DEFAULT_DURATION;
  const fadeIn = Math.round(duration * 0.6 / 4.5);
  const fadeOut = Math.round(duration * 0.9 / 4.5);
  const hold = duration - fadeIn - fadeOut;
  return { fadeIn: fadeIn, hold: hold, fadeOut: fadeOut, total: duration };
}

Component({
  properties: {
    // 总时长（ms），默认 4500。视觉时长由 index.wxss 的 animation-duration 决定，
    // 调整时需同步修改 WXSS 的 4500ms 与 keyframes 的 13.33% / 80% 断点。
    duration: {
      type: Number,
      value: DEFAULT_DURATION
    }
  },

  data: {
    visible: true,
    leaving: false
  },

  lifetimes: {
    attached() {
      const t = getSplashTimings(this.data.duration);
      // 兜底：animationend 异常未触发时强制收尾。动画在 total 时已变透明，
      // 兜底只多留 500ms，避免透明遮罩长时间拦截点击；正常播放会先被 animationend 清掉。
      this._fallbackTimer = setTimeout(() => this.finish(), t.total + 500);
    },
    detached() {
      this.clearTimers();
    }
  },

  methods: {
    clearTimers() {
      if (this._fallbackTimer) { clearTimeout(this._fallbackTimer); this._fallbackTimer = null; }
      if (this._skipTimer) { clearTimeout(this._skipTimer); this._skipTimer = null; }
    },

    // CSS 动画真正播放结束时（渲染线程）才收尾，保证完整可见时长
    onAnimationEnd(e) {
      const target = e && e.target;
      if (!target) {
        return;
      }
      const ds = target.dataset || {};
      // splash-content 的动画会冒泡上来，只认遮罩根节点自身的动画
      if (ds.splashRoot !== '1' && e.target !== e.currentTarget) {
        return;
      }
      this.finish();
    },

    beginLeave() {
      if (!this.data.visible || this.data.leaving) {
        return;
      }
      this.setData({ leaving: true });
    },

    finish() {
      this.clearTimers();
      if (!this.data.visible) {
        return;
      }
      this.setData({ visible: false });
      this.triggerEvent('done');
    },

    onTap() {
      // 点击跳过：切到快速淡出，由 skip 动画的 animationend 收尾，并留短兜底
      this.clearTimers();
      this.beginLeave();
      this._skipTimer = setTimeout(() => this.finish(), 320);
    }
  }
});

module.exports = { getSplashTimings: getSplashTimings, DEFAULT_DURATION: DEFAULT_DURATION };
