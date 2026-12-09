'use strict';
/**
 * brand.js —— 品牌与署名：一处定义，全部 deck 共用。换品牌只改这里，不动引擎与内容。
 * 标识图先裁掉四周透明边（引擎按图片高度排，带透明边会显得一大一小）；两个标识会等高并排、竖线分隔。
 */
module.exports = {
  sign: '晨光科技 · 解决方案部',            // 中文署名：封面、页脚、结尾
  signEn: 'Chenguang Tech · Solutions',     // 英文署名
  logo: 'assets/logo_demo_dark.png',        // 浅色底用深色标识；深色底换成白色标识。还没有标识就写 null（示例标识是占位图，别带着它交付）
  logo2: null,                              // 第二个标识（如产品品牌），没有就写 null
  font: 'Microsoft YaHei',
  // 颜色只需要覆盖想改的：强调色与它的深色、浅色面。其余用主题默认值（见 engine/deck.js 的 THEMES）
  colors: { /* accent: '2459E8', accentDeep: '17388F', tint: 'EEF3FE' */ },
  mail: 'hello@example.com',                // 占位：换成真实邮箱；没有就写 null
  qr: 'assets/qr_placeholder.png',          // 占位图：换成真实的留资二维码；没有就写 null（结尾页只排文字）
};
