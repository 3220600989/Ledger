// tests/splash.test.js - 启动动画时长纯函数
const assert = require('assert');

function run() {
  // 组件 JS 顶层调用 Component()，Node 环境只需 mock 掉即可拿到导出的纯函数
  global.Component = function registerComponent() {};
  const splash = require('../components/splash/index.js');

  const t = splash.getSplashTimings(3000);
  assert.strictEqual(t.total, 3000, '默认总时长 3000ms');
  assert.strictEqual(t.fadeIn, 500, '淡入 500ms');
  assert.strictEqual(t.hold, 1700, '停留 1700ms');
  assert.strictEqual(t.fadeOut, 800, '淡出 800ms');
  assert.strictEqual(t.fadeIn + t.hold + t.fadeOut, t.total, '三阶段之和等于总时长');

  const t2 = splash.getSplashTimings(2000);
  assert.strictEqual(t2.total, 2000, '自定义总时长生效');
  assert.strictEqual(t2.fadeIn + t2.hold + t2.fadeOut, 2000, '自定义时长下三阶段仍守恒');

  const t3 = splash.getSplashTimings(0);
  assert.strictEqual(t3.total, 3000, '非法时长回退默认 3000ms');
  assert.strictEqual(t3.fadeIn + t3.hold + t3.fadeOut, 3000, '回退值守恒');

  const t4 = splash.getSplashTimings(3100);
  assert.strictEqual(t4.fadeIn + t4.hold + t4.fadeOut, 3100, '非整除法时长仍守恒');

  return 12;
}

module.exports = { name: '启动动画时长纯函数', run: run };
