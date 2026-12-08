// 云函数 login：返回当前微信用户的 openid，不暴露 AppSecret
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async () => {
  const context = cloud.getWXContext();
  return {
    openid: context.OPENID,
    unionid: context.UNIONID || ''
  };
};
