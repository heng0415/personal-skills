'use strict';
/**
 * script.js —— 讲稿：这一份文件同时是旁白、字幕，也是配套 PPT 的讲者备注（幕 id ＝ PPT 页的 sid）。
 *
 * 先写讲稿再做画面：一幕（scene）讲一件事，一幕里分几拍（beat），每拍一两句，单独合成配音。
 * 讲稿按说话的方式写：短句、口语、主语明确；不照着书面稿念，更不逐句翻译外语稿。
 * SAY：配音读法替换（字幕不变），如缩写、英文词、多音字。
 * music：这一幕起用哪种配乐编制（intro · tension · build · full · tech · explain · deal · cinema · resolve），不写沿用上一幕。
 * 示例里的公司、人物与数据全部虚构。
 */
const brand = require('./brand');

module.exports = {
  META: {
    title: '知识助手产品介绍',
    file: '产品介绍_知识助手_视频_v1.0.mp4',       // 带版本号：改版升 v1.1
    theme: 'dark',                                  // dark | light（以浅色截图为主的片子用 light）
    audience: 'external',
    brand,
    terms: './terms.json',
    // 配音：全片一个声音。provider: senseaudio | silent（静音占位，先排画面）| custom（见 engine/tts.py 说明）
    voice: { provider: 'kokoro', voice: 'zm_yunjian', speed: 1.36 },
  },
  STATIONS: ['为什么', '怎么用', '怎么开始'],          // 顶部进度站点：观众随时知道讲到哪了。封面与片尾写 station: -1（不显示进度与角标）
  SAY: [],                                          // 例：[['Token', '托肯'], ['2B', 'To B']]
  SCENES: [
    { id: 's00', station: -1, type: 'cover', music: 'intro', lead: 1.0,
      spec: { label: '产品介绍', title: ['知识助手', '问一句，答案带出处'], sub: '把散在各处的制度、手册和经验，变成随时能问的同事。', image: 'assets/shots/ask.jpg' },
      beats: ['知识助手：问一句，答案带出处。'] },

    { id: 's01', station: 0, kicker: '卡在哪里', head: '答案其实都有，只是找不到、不敢信', type: 'keywords', music: 'tension',
      spec: { layout: 'row', words: [{ t: '找不到', size: 'l', fx: 'sink', sub: '文档散在各处' }, { t: '不敢信', size: 'l', fx: 'sink', sub: '版本太多' }, { t: '没人补', size: 'l', fx: 'sink', sub: '问完就散了' }] },
      beats: ['先说卡在哪里。文档散在共享盘和群聊里，想找的时候找不到。', '同一件事有好几个版本，找到了也不敢信。', '答不上来的问题，问完就散了，没人补，下次还是答不上来。'] },

    { id: 's03', station: 1, kicker: '功能一 · 问答', head: '问一句，答案带出处', type: 'shot', music: 'explain',
      spec: { image: 'assets/shots/ask.jpg', title: '知识助手 · 问答', note: '设计原型 · 演示数据',
        side: [{ t: '今日概况', d: '问了多少、答了多少', key: '今天' }, { t: '直接提问', d: '用自己的话问', key: '自己的话' }, { t: '答案带出处', d: '点开就能核对', key: '出处' }] },
      beats: ['看问答这一屏。最上面是今天的概况：问了多少，答了多少，转人工多少。', '中间是提问框，员工用自己的话问，不用记文件名。', '每条答案下面都标着出处，来自哪份文档的哪一条，点开就能核对。'] },

    { id: 's06', station: 2, kicker: '怎么开始', head: '三步上手，从一个部门的文档起步', type: 'steps', music: 'deal',
      spec: { items: [{ t: '选一个部门', d: '把现有制度和手册导进来' }, { t: '审核一遍', d: '确认哪些版本算数', key: '审核' }, { t: '开始问', d: '每周看一次待补清单', key: '开始提问' }] },
      beats: ['怎么开始？三步。先选一个部门，把现有的制度和手册导进来。', '再请部门负责人审核一遍，确认哪些版本算数。', '然后员工就可以开始提问了，缺什么，补什么。'] },

    { id: 's07', station: -1, type: 'end', music: 'resolve', tail: 2.5,
      spec: { slogan: ['让每个人', '都问得到答案'], cta: '扫码申请试用', mail: brand.mail, qr: brand.qr },
      beats: ['从一个部门开始，让每个人都问得到答案。欢迎扫码联系我们。'] },
  ],
};
