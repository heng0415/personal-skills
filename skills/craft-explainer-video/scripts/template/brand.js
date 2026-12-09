'use strict';
/** brand.js —— 品牌与署名。与配套 PPT 用同一份最好（复制或 require 同一个文件），两边口径才不会走样 */
module.exports = {
  sign: '晨光科技 · 解决方案部',
  signEn: 'Chenguang Tech · Solutions',
  logo: 'assets/logo_demo_dark.png',          // 浅色底用。示例标识是占位图；还没有标识就写 null
  videoLogo: 'assets/logo_demo_light.png',    // 视频是深色底时用浅色标识；浅色主题改回深色标识；没有就写 null
  logo2: null, videoLogo2: null,
  videoAccent: null,                          // 品牌色，如 '#1f9e6e'：强调色、角标、封面面板整套跟随；不写用主题默认的商务蓝
  // videoColors: { accent: '#4c8dff', accent2: '#2d5fd6', panel: '#12264a' },   // 要分开配时用这个
  mail: 'hello@example.com',                  // 占位：换成真实邮箱
  qr: 'assets/qr_placeholder.png',            // 占位图：换成真实的留资二维码；没有就在片尾的 spec 里不写 qr
};
