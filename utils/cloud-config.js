// utils/cloud-config.js
// 云开发环境配置。在微信公众平台开通云开发后，把环境 ID 填入 CLOUD_ENV。
// 留空时云同步功能自动降级为不可用，不影响本地记账。

const CLOUD_ENV = ''; // 例如 'ledger-prod-1g8xxxxx'

// 需要同步的集合。每个集合都使用记录 id 作为文档 _id。
const COLLECTIONS = ['records', 'books', 'accounts', 'categories', 'budgets', 'recurring'];

function isConfigured() {
  return typeof CLOUD_ENV === 'string' && CLOUD_ENV.trim() !== '';
}

module.exports = {
  CLOUD_ENV: CLOUD_ENV,
  COLLECTIONS: COLLECTIONS,
  isConfigured: isConfigured
};
