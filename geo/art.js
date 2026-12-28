// 地標插圖。每幅畫在 -1 至 1 的方格內，f＝[x, y, 半徑] 是小朋友的臉放的位置
const poly = (c, pts, fill, line) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fillStyle = fill; c.fill(); if (line) { c.strokeStyle = line; c.stroke(); } };
const rect = (c, x, y, w, h, f) => { c.fillStyle = f; c.fillRect(x, y, w, h); };
const disc = (c, x, y, r, f) => { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
const line = (c, pts, w, col) => { c.lineWidth = w; c.strokeStyle = col; c.lineCap = c.lineJoin = "round"; c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); };
const sky = (c, a, b, ground) => { const g = c.createLinearGradient(0, -1, 0, 1); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); if (ground) rect(c, -1, .78, 2, .22, ground); };

export const ART = {
  fuji: {f: [0, .3, .24], d(c) {
    sky(c, "#F7B7A3", "#FCE9D4"); disc(c, .58, -.55, .2, "#E5484D");
    poly(c, [[-1, .8], [-.62, .5], [-.2, -.42], [.2, -.42], [.62, .5], [1, .8]], "#4A6A9C");
    poly(c, [[-.33, -.12], [-.2, -.42], [.2, -.42], [.33, -.12], [.2, -.2], [.1, -.06], [0, -.18], [-.1, -.06], [-.2, -.2]], "#fff");
    rect(c, -1, .78, 2, .22, "#3F7D5A");
  }},
  taj: {f: [0, -.12, .23], d(c) {
    sky(c, "#8EC9E8", "#FBEFD5", "#6BA368");
    c.fillStyle = "#fff"; c.beginPath(); c.moveTo(-.34, .1); c.bezierCurveTo(-.56, -.3, -.12, -.46, 0, -.72); c.bezierCurveTo(.12, -.46, .56, -.3, .34, .1); c.fill();
    rect(c, -.55, .1, 1.1, .6, "#F6F1EA"); rect(c, -.75, .68, 1.5, .12, "#E3D9CB");
    c.fillStyle = "#9DB4C9"; c.beginPath(); c.moveTo(-.16, .68); c.lineTo(-.16, .36); c.quadraticCurveTo(-.14, .24, 0, .18); c.quadraticCurveTo(.14, .24, .16, .36); c.lineTo(.16, .68); c.fill();
    for (const s of [-1, 1]) { rect(c, s * .84 - .045, -.2, .09, .95, "#F6F1EA"); disc(c, s * .84, -.22, .07, "#fff"); disc(c, s * .43, .02, .1, "#fff"); rect(c, s * .38 - .07, .32, .14, .3, "#B9C9D8"); }
  }},
  twin: {f: [0, .5, .2], d(c) {
    sky(c, "#24386B", "#E98F6B", "#2C3E50");
    for (const s of [-1, 1]) {
      poly(c, [[s * .4 - .2, .8], [s * .4 - .17, -.3], [s * .4 - .1, -.55], [s * .4, -.92], [s * .4 + .1, -.55], [s * .4 + .17, -.3], [s * .4 + .2, .8]], "#C9D6E2");
      for (let y = -.3; y < .76; y += .11) rect(c, s * .4 - .16, y, .32, .035, "#F9D66B");
    }
    rect(c, -.24, -.02, .48, .07, "#E8EEF4"); line(c, [[-.2, .28], [0, .04], [.2, .28]], .03, "#E8EEF4");
  }},
  eiffel: {f: [0, .06, .2], d(c) {
    sky(c, "#A9D8F0", "#FDF1DC", "#7DB46C"); const b = "#8A5A3C";
    poly(c, [[-.5, .8], [-.18, .1], [-.05, -.72], [.05, -.72], [.18, .1], [.5, .8], [.3, .8], [.17, .48], [-.17, .48], [-.3, .8]], b);
    c.fillStyle = "#FDF1DC"; c.beginPath(); c.arc(0, .8, .27, Math.PI, 0); c.fill();
    rect(c, -.38, .42, .76, .07, b); rect(c, -.24, .08, .48, .06, b); rect(c, -.11, -.5, .22, .045, b); line(c, [[0, -.7], [0, -.93]], .03, b);
  }},
  mill: {f: [0, .3, .2], d(c) {
    sky(c, "#9AD1EE", "#EAF6EE", "#6DB26B");
    for (let i = 0; i < 7; i++) disc(c, -.9 + i * .3, .86, .06, ["#E5484D", "#F2C230", "#E583A8"][i % 3]);
    poly(c, [[-.3, .8], [-.2, -.15], [.2, -.15], [.3, .8]], "#A8593B"); poly(c, [[-.24, -.13], [0, -.38], [.24, -.13]], "#5E3524");
    for (const [x, y] of [[1, -1], [-1, 1], [-1, -1], [1, 1]]) { line(c, [[0, -.18], [x * .52, -.18 + y * .52]], .035, "#3B2A20"); poly(c, [[x * .14, -.18 + y * .14], [x * .5, -.18 + y * .5], [x * .5 - y * .13 * x * y, -.18 + y * .5 + .13 * x * x], [x * .14 - .13 * x, -.18 + y * .14 + .13]], "rgba(255,255,255,.92)"); }
    disc(c, 0, -.18, .05, "#3B2A20");
  }},
  bridge: {f: [0, .12, .2], d(c) {
    sky(c, "#B7CDDE", "#F3EFE4"); rect(c, -1, .6, 2, .4, "#4A8FB3");
    for (const s of [-1, 1]) {
      rect(c, s * .52 - .13, -.42, .26, 1.1, "#D8C6A2"); poly(c, [[s * .52 - .15, -.42], [s * .52, -.8], [s * .52 + .15, -.42]], "#5B7A94");
      for (const y of [-.28, 0]) rect(c, s * .52 - .05, y, .1, .17, "#5B7A94");
      line(c, [[s * .4, .42], [s * .08, .02 + .16]], .06, "#3E7CB1"); line(c, [[s * 1, .02], [s * .65, -.3]], .03, "#3E7CB1"); rect(c, s > 0 ? .64 : -1, .4, .36, .06, "#3E7CB1");
    }
    rect(c, -.4, -.34, .8, .05, "#3E7CB1"); poly(c, [[-.26, .66], [.26, .66], [.18, .8], [-.18, .8]], "#E5484D");
  }},
  liberty: {f: [0, -.24, .17], d(c) {
    sky(c, "#8CC7E8", "#F6EBD8"); rect(c, -1, .82, 2, .18, "#3F8DB5"); const g = "#74B49B", h = "#5C9C85";
    rect(c, -.34, .6, .68, .26, "#CDB992"); poly(c, [[-.3, .62], [-.2, -.06], [.2, -.06], [.3, .62]], g); for (const x of [-.14, 0, .14]) line(c, [[x * .7, .05], [x * 1.3, .58]], .025, h);
    line(c, [[.18, .02], [.4, -.36], [.42, -.62]], .11, g); poly(c, [[.34, -.62], [.5, -.62], [.46, -.7], [.38, -.7]], "#D9A441"); disc(c, .42, -.78, .075, "#F6A623");
    line(c, [[-.18, .04], [-.32, .24], [-.12, .26]], .1, g); c.save(); c.translate(-.2, .2); c.rotate(-.25); rect(c, -.11, -.16, .2, .3, h); c.restore();
    for (let i = -3; i <= 3; i++) { const a = -Math.PI / 2 + i * .36; line(c, [[Math.cos(a) * .17, -.24 + Math.sin(a) * .17], [Math.cos(a) * .31, -.24 + Math.sin(a) * .31]], .035, h); }
    disc(c, 0, -.24, .19, g);
  }},
  falls: {f: [0, .1, .22], d(c) {
    sky(c, "#A7DAF2", "#E9F7FB"); rect(c, -1, -.4, 2, .3, "#5FA777"); rect(c, -1, -.24, 2, .1, "#3E9CC4");
    poly(c, [[-1, -.16], [-.7, -.16], [-.5, .02], [.5, .02], [.7, -.16], [1, -.16], [1, .7], [-1, .7]], "#7CC6E4");
    for (let x = -.95; x < 1; x += .13) line(c, [[x, Math.abs(x) > .6 ? -.08 : .06], [x, .62]], .035, "rgba(255,255,255,.85)");
    rect(c, -1, .7, 2, .3, "#3E9CC4"); for (let i = 0; i < 9; i++) disc(c, -.96 + i * .24, .7, .14, "rgba(255,255,255,.9)");
    c.lineWidth = .04; ["#E5484D", "#F2C230", "#4C9A4E", "#3E7CB1"].forEach((k, i) => { c.strokeStyle = k; c.globalAlpha = .7; c.beginPath(); c.arc(.35, .72, .62 - i * .045, Math.PI, 0); c.stroke(); c.globalAlpha = 1; });
  }},
  maya: {f: [0, -.42, .17], d(c) {
    sky(c, "#7FC4E8", "#FBE9C6", "#7DAE5B");
    for (let i = 0; i < 6; i++) rect(c, -.86 + i * .11, .66 - i * .16, 1.72 - i * .22, .17, i % 2 ? "#D9BE8C" : "#CDAF79");
    rect(c, -.13, -.14, .26, .96, "#F0DDB4"); for (let y = -.1; y < .8; y += .075) rect(c, -.13, y, .26, .022, "#B7965F");
    rect(c, -.26, -.62, .52, .48, "#CDAF79"); rect(c, -.3, -.66, .6, .07, "#B7965F");
  }},
  christ: {f: [0, -.36, .15], d(c) {
    sky(c, "#7EC3EA", "#FCE3C2"); disc(c, -.62, -.6, .13, "#FFF3C4");
    rect(c, -1, .8, 2, .2, "#3E9CC4"); c.fillStyle = "#4E8F5B"; c.beginPath(); c.moveTo(-1, .9); c.quadraticCurveTo(-.4, .8, -.16, .42); c.lineTo(.16, .42); c.quadraticCurveTo(.4, .8, 1, .9); c.fill();
    rect(c, -.13, .3, .26, .14, "#B9B2A6"); poly(c, [[-.13, .32], [-.1, -.2], [.1, -.2], [.13, .32]], "#E9E4DA");
    poly(c, [[-.72, -.2], [.72, -.2], [.72, -.11], [.3, .02], [.1, .02], [-.1, .02], [-.3, .02], [-.72, -.11]], "#E9E4DA");
  }},
  condor: {f: [0, -.12, .17], d(c) {
    sky(c, "#8FCBEA", "#F4F0E2"); poly(c, [[-1, 1], [-1, .5], [-.55, .22], [-.15, .7], [.3, .3], [1, .8], [1, 1]], "#8F8BA8"); poly(c, [[-.72, .33], [-.55, .22], [-.42, .37], [-.55, .4]], "#fff"); poly(c, [[.16, .42], [.3, .3], [.46, .4], [.3, .46]], "#fff");
    for (const s of [-1, 1]) { poly(c, [[0, -.02], [s * .42, -.36], [s * .9, -.1], [s * .82, -.02], [s * .86, .08], [s * .7, .04], [s * .7, .16], [s * .54, .06], [s * .4, .12], [s * .12, .2]], "#2C2F3A"); poly(c, [[s * .2, -.08], [s * .42, -.24], [s * .62, -.12], [s * .4, -.05]], "#EDEFF3"); }
    poly(c, [[-.13, .02], [.13, .02], [.1, .42], [0, .5], [-.1, .42]], "#2C2F3A"); disc(c, 0, .06, .16, "#fff");
  }},
  angel: {f: [0, .34, .22], d(c) {
    sky(c, "#9AD3EF", "#E6F4EE"); poly(c, [[-1, -.62], [-.5, -.74], [.6, -.7], [1, -.56], [1, .8], [-1, .8]], "#A8745A"); for (const x of [-.8, -.5, .44, .75]) line(c, [[x, -.5], [x + .04, .6]], .03, "#8A5B45");
    poly(c, [[-.06, -.72], [.06, -.72], [.16, .7], [-.16, .7]], "#E8F7FD"); line(c, [[0, -.66], [.02, .66]], .03, "#A9DDF0");
    rect(c, -1, .72, 2, .28, "#3F8F56"); for (let i = 0; i < 8; i++) disc(c, -.95 + i * .27, .74, .13, i % 2 ? "#4FA567" : "#3F8F56"); disc(c, 0, .72, .15, "rgba(255,255,255,.85)");
  }}
};
// 畫一幅圓角插圖；face(x, y, r) 把小朋友的臉放進去
export function drawArt(ctx, id, x, y, s, face) {
  const a = ART[id]; ctx.save(); ctx.translate(x, y);
  ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = s * .12; ctx.fillStyle = "#FFF8E7"; ctx.beginPath(); ctx.roundRect(-s * 1.07, -s * 1.07, s * 2.14, s * 2.14, s * .14); ctx.fill(); ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.roundRect(-s, -s, s * 2, s * 2, s * .09); ctx.clip(); ctx.save(); ctx.scale(s, s); a.d(ctx); ctx.restore(); ctx.restore();
  if (face) face(x + a.f[0] * s, y + a.f[1] * s, a.f[2] * s);
}
