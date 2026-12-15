// tests/splash.test.js - 启动动画时长纯函数与挂载时机判定
const assert = require('assert');

function run() {
  // 组件 JS 顶层调用 Component()，Node 环境只需 mock 掉即可拿到导出的纯函数
  global.Component = function registerComponent() {};
  const splash = require('../components/splash/index.js');

  // 默认时长延长到 4500ms：淡入 600 + 停留 3000 + 淡出 900
  const t = splash.getSplashTimings();
  assert.strictEqual(t.total, 4500, '默认总时长 4500ms');
  assert.strictEqual(t.fadeIn, 600, '淡入 600ms');
  assert.strictEqual(t.hold, 3000, '停留 3000ms');
  assert.strictEqual(t.fadeOut, 900, '淡出 900ms');
  assert.strictEqual(t.fadeIn + t.hold + t.fadeOut, t.total, '三阶段之和等于总时长');
  assert.strictEqual(splash.DEFAULT_DURATION, 4500, '导出默认时长常量');

  const t2 = splash.getSplashTimings(2000);
  assert.strictEqual(t2.total, 2000, '自定义总时长生效');
  assert.strictEqual(t2.fadeIn + t2.hold + t2.fadeOut, 2000, '自定义时长下三阶段仍守恒');

  const t3 = splash.getSplashTimings(0);
  assert.strictEqual(t3.total, 4500, '非法时长回退默认 4500ms');
  assert.strictEqual(t3.fadeIn + t3.hold + t3.fadeOut, 4500, '回退值守恒');

  const t4 = splash.getSplashTimings(3100);
  assert.strictEqual(t4.fadeIn + t4.hold + t4.fadeOut, 3100, '非整除法时长仍守恒');

  // 停留段应占大头，保证文案有足够阅读时间（用户反馈"一闪而过"）
  const t5 = splash.getSplashTimings(4500);
  assert.ok(t5.hold > t5.fadeIn && t5.hold > t5.fadeOut, '停留段最长，文案可读');

  return 14;
}

module.exports = { name: '启动动画时长纯函数', run: run };
