// tests/run.js - 测试入口：按顺序执行所有用例并汇总（支持异步用例）
const cases = [
  require('./storage.test.js'),
  require('./storage-sharding.test.js'),
  require('./category.test.js'),
  require('./budget.test.js'),
  require('./validation.test.js'),
  require('./views.test.js'),
  require('./book-account.test.js'),
  require('./export.test.js'),
  require('./recurring.test.js'),
  require('./backup.test.js'),
  require('./detail.test.js'),
  require('./transfer.test.js'),
  require('./reset.test.js'),
  require('./release.test.js')
];

async function main() {
  let total = 0;
  let failed = 0;

  for (const item of cases) {
    try {
      const count = await item.run();
      total += Number(count) || 0;
      console.log('通过 · ' + item.name + '（' + count + ' 项）');
    } catch (error) {
      failed += 1;
      console.error('失败 · ' + item.name + '：' + (error && error.message ? error.message : error));
      if (error && error.stack) {
        console.error(error.stack.split('\n').slice(1, 4).join('\n'));
      }
    }
  }

  console.log('\n合计 ' + total + ' 项断言通过，' + failed + ' 组失败');
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main();
