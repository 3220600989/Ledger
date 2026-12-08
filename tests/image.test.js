// tests/image.test.js - 图片凭证：保存、删除、记录关联清理
const assert = require('assert');
const mock = require('./mock-wx.js');

function run() {
  const files = {};
  const wxMock = mock.createMemory();
  wxMock.env = { USER_DATA_PATH: '/data' };
  wxMock.getFileSystemManager = () => ({
    accessSync(path) {
      if (!(path in files)) {
        throw new Error('missing');
      }
    },
    mkdirSync(path) { files[path] = 'dir'; },
    copyFileSync(from, to) {
      if (!(from in files)) {
        throw new Error('source missing');
      }
      files[to] = files[from];
    },
    unlinkSync(path) {
      if (!(path in files)) {
        throw new Error('missing');
      }
      delete files[path];
    }
  });
  global.wx = wxMock;

  const imageStore = require('../utils/image-store.js');
  const storage = require('../utils/storage.js');

  files['/tmp/a.png'] = 'data-a';
  files['/tmp/b.jpg'] = 'data-b';

  const one = imageStore.saveImage('/tmp/a.png');
  assert.ok(one.indexOf('/data/ledger_images/img_') === 0, '图片保存到应用目录');
  assert.ok(one.indexOf('.png') > 0, '保留扩展名');

  const many = imageStore.saveImages(['/tmp/a.png', '/tmp/b.jpg', '/tmp/missing.png']);
  assert.strictEqual(many.length, 2, '批量保存跳过失败项');

  assert.strictEqual(imageStore.removeImage(one), true, '删除图片成功');
  assert.strictEqual(imageStore.removeImage(one), false, '重复删除返回 false');

  const rec = storage.saveRecord({
    amount: 1000, type: 'expense', category: 'food', note: '带凭证',
    date: '2026-12-06', images: [one, many[0]]
  });
  assert.strictEqual(storage.getRecords()[0].images.length, 2, '记录携带图片路径');
  const cleaned = imageStore.cleanImagesOfRecord(rec.id, storage);
  assert.strictEqual(cleaned, 1, '删除记录时清理仍存在的图片');

  assert.strictEqual(imageStore.removeImages(many), 1, '批量删除跳过已删文件');

  return 9;
}

module.exports = { name: '图片凭证存储', run: run };
