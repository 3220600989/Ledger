// utils/image-store.js
// 图片凭证存储：图片文件放本地文件系统，记录里只存路径，避免撑爆 storage 的 10MB 配额。

const DIR_NAME = 'ledger_images';

function ensureDir() {
  if (!wx.env || !wx.env.USER_DATA_PATH) {
    return '';
  }
  const fs = wx.getFileSystemManager();
  const dir = wx.env.USER_DATA_PATH + '/' + DIR_NAME;
  try {
    fs.accessSync(dir);
  } catch (error) {
    try {
      fs.mkdirSync(dir, true);
    } catch (mkdirError) {
      return '';
    }
  }
  return dir;
}

/**
 * 把临时图片保存到应用用户目录，返回持久化路径
 */
function saveImage(tempPath) {
  const dir = ensureDir();
  if (!dir || typeof tempPath !== 'string' || tempPath === '') {
    return '';
  }
  const extMatch = /\.([a-zA-Z0-9]+)$/.exec(tempPath);
  const ext = extMatch ? extMatch[1] : 'png';
  const name = 'img_' + Date.now() + '_' + Math.floor(Math.random() * 1000000) + '.' + ext;
  const target = dir + '/' + name;
  try {
    wx.getFileSystemManager().copyFileSync(tempPath, target);
    return target;
  } catch (error) {
    return '';
  }
}

/**
 * 批量保存，返回成功的路径数组
 */
function saveImages(paths) {
  const list = Array.isArray(paths) ? paths : [];
  const saved = [];
  list.forEach((item) => {
    const path = saveImage(item);
    if (path) {
      saved.push(path);
    }
  });
  return saved;
}

/**
 * 删除图片文件，忽略不存在的情况
 */
function removeImage(path) {
  if (typeof path !== 'string' || path === '') {
    return false;
  }
  try {
    wx.getFileSystemManager().unlinkSync(path);
    return true;
  } catch (error) {
    return false;
  }
}

function removeImages(paths) {
  const list = Array.isArray(paths) ? paths : [];
  let count = 0;
  list.forEach((item) => {
    if (removeImage(item)) {
      count += 1;
    }
  });
  return count;
}

/**
 * 删除记录时清理其图片：先找出被删记录的路径
 */
function cleanImagesOfRecord(id, storage) {
  const target = String(id === undefined || id === null ? '' : id);
  if (target === '') {
    return 0;
  }
  const all = storage.getRecordsForSync();
  for (let i = 0; i < all.length; i += 1) {
    if (all[i] && String(all[i].id) === target) {
      return removeImages(all[i].images);
    }
  }
  return 0;
}

module.exports = {
  saveImage: saveImage,
  saveImages: saveImages,
  removeImage: removeImage,
  removeImages: removeImages,
  cleanImagesOfRecord: cleanImagesOfRecord,
  DIR_NAME: DIR_NAME
};
