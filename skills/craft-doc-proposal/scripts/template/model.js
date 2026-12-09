'use strict';
/**
 * model.js —— 唯一的数字来源：标准配置（账号、路数、硬件、人天）与单价都只写在这里。
 * 报价单、方案书的报价章、PPT 里出现的任何数量与金额，都从这个文件生成，不手抄。
 * 改价格、改配置只改这一处，然后重新生成各份文件。
 * 示例数字全部虚构。没确认的单价写 null（输出为「按选型询价」），不要填一个猜的数。
 */
module.exports = {
  currency: '元',
  note: '示例数据，仅用于演示结构',
  // 单价表：公开价可以对外；未公开的价格只出现在报价单里，不进 PPT 与视频
  prices: {
    seat_std:   { name: '标准账号（每人每月）', unit: '人月', price: 100, public: true },
    seat_admin: { name: '管理者账号（每人每月）', unit: '人月', price: 300, public: true },
    line:       { name: '语音并发线路（每路每年）', unit: '路年', price: 2000 },
    device:     { name: '前台终端', unit: '台', price: null },          // 未确认：按选型询价
    service:    { name: '落地实施服务', unit: '人天', price: 3000 },
  },
  // 三档标准配置：让客户自己对号入座
  tiers: [
    { key: 'dept',  name: '部门版', fit: '一个部门先用起来',   items: { seat_std: 50 * 12,  seat_admin: 5 * 12,  line: 4,  device: 1, service: 10 } },
    { key: 'corp',  name: '企业版', fit: '全公司一个入口',     items: { seat_std: 300 * 12, seat_admin: 20 * 12, line: 16, device: 4, service: 30 } },
    { key: 'group', name: '集团版', fit: '多个主体、多个场景', items: { seat_std: 2000 * 12, seat_admin: 80 * 12, line: 60, device: 20, service: 90 } },
  ],
  // 起售下限：算出来不到下限按下限收（没有就写 null）
  floor: 100000,
};
