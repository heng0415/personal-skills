这里放手写的幕：`<幕 id>.js`，内容是 `BUILD.<幕 id> = S => { ... }`。写了就优先于 script.js 里的 type。

```js
// scenes/s02.js —— 示例：三张卡片连成一条线，说到哪张亮哪张
BUILD.s02 = S => {
  // 三个框一开始都在（后两个先压暗），说到哪个亮哪个：画面从第一秒起就是完整的，不会只亮一个角
  const big = t => `<div style="font-size:44px;font-weight:700">${t}</div>`;
  const a = S.card(170, 400, 460, 260, 'center', big('问'));
  const b = S.card(730, 400, 460, 260, 'center', big('查'));
  const c = S.card(1290, 400, 460, 260, 'center', big('答'));
  [a, b, c].forEach(e => S.in(e, 0.3, 'up'));
  S.kf(b, [[0, { o: 0.35 }], [S.c(1, '查') - 0.2, { o: 0.35 }], [S.c(1, '查') + 0.3, { o: 1 }]]);
  S.kf(c, [[0, { o: 0.35 }], [S.c(2, '答') - 0.2, { o: 0.35 }], [S.c(2, '答') + 0.3, { o: 1 }]]);
  S.drawArrow(S.arrow('M 640 530 L 720 530'), S.c(1, '查') - 0.3);
  S.drawArrow(S.arrow('M 1200 530 L 1280 530'), S.c(2, '答') - 0.3);
  S.hl(a, S.b(0) + 0.3, S.c(1, '查')); S.hl(b, S.c(1, '查'), S.c(2, '答')); S.hl(c, S.c(2, '答'));
};
```

可用的方法见 `engine/engine.js` 里 `Scene` 类的注释：`box / card / chip / text / path / arrow / shot / spot`，
动画 `in / out / dim / draw / hl / count / kf / flow`；字号别低于 28（标题）/ 22（正文）/ 18（注释）px，时间 `S.b(i)`（第 i 拍开始）与 `S.c(i, '词')`（说到这个词的时刻）。
