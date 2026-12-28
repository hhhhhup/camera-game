// 環遊世界：飛行 → 打招呼 → 小遊戲（人體地標／動物回家）→ 問答 → 旅行日記 → 印章
import {boot, $, dist, rand, avgP} from "../lib.js";
import * as M from "./map.js";
import {V, say, hush, unlock, listen, stopListen, openMic, closeMic, checkOnDevice, hasVoice} from "./voice.js";
import {CONT, OCEANS, HOME, STOPS, ANIMALS} from "./stops.js";
import {drawArt} from "./art.js";

const VERSION = "v0.1", KEY = "geo-game-1", IDS = Object.keys(STOPS), D2R = Math.PI / 180;
const INK = "#1D2B45", PAPER = "#FFF8E7", SEA = "#1F72A6", RED = "#D8483F", BLUE = "#2F66B0", GOLD = "#FFCC33";

// ---------- 存檔（只在這部裝置） ----------
const S = {v: {}, at: "", lang: "yue", mode: ""};
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
const stars = () => IDS.reduce((n, k) => n + (S.v[k]?.stars || 0), 0), done = () => IDS.filter(k => S.v[k]).length;

// ---------- 狀態 ----------
let g, ctx, W, H, sz, scene = null, token = 0, doSkip = () => {}, body = null, lastBody = 0;
let sub = {t: "", at: 0}, lis = null, fx = [], pops = [], earned = 0;
const ptr = {x: 0, y: 0, on: false, side: 1, mouse: 0, mx: 0, my: 0};
const keys = {};
const video = () => $("v");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const ease = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

// ---------- 讀取身體 ----------
const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) / D2R, diff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
function readBody() {
  const lm = g.res?.landmarks?.[0];
  if (!lm) { if (g.now - lastBody > 500) body = null; return; }
  const P = i => g.pt(lm[i]);
  let r = [11, 13, 15, 12, 14, 16];
  if (P(11).x > P(12).x) r = [12, 14, 16, 11, 13, 15];     // A＝畫面左邊
  const [sA, eA, wA, sB, eB, wB] = r.map(P);
  if (sA.v < .4 || sB.v < .4) { if (g.now - lastBody > 500) body = null; return; }
  lastBody = g.now;
  const sw = Math.max(dist(sA, sB), 1), mid = avgP([sA, sB]);
  body = {sA, eA, wA, sB, eB, wB, sw, mid, nose: P(0), hip: avgP([P(23), P(24)]), arms: [eA, wA, eB, wB].every(p => p.v > .35),
    up: (dist(sA, eA) + dist(sB, eB)) / 2, fo: (dist(eA, wA) + dist(eB, wB)) / 2, idx: r,
    a: [ang(sA, eA), ang(eA, wA), ang(sB, eB), ang(eB, wB)]};
}
// 手的位置按身形換算，站近站遠、身高多少，手都可以指到整個畫面
function updatePtr(dt) {
  if (ptr.mouse && g.now - ptr.mouse < 2500) { ptr.on = true; ptr.x = ptr.mx; ptr.y = ptr.my; return; }
  if (!body) { ptr.on = false; return; }
  const rel = w => ({x: (w.x - body.mid.x) / body.sw, y: (w.y - body.mid.y) / body.sw, v: w.v}), a = rel(body.wA), b = rel(body.wB);
  if (a.y < b.y - .35) ptr.side = 0; else if (b.y < a.y - .35) ptr.side = 1;
  const h = ptr.side ? b : a;
  if (h.y > .95 || h.v < .3) { ptr.on = false; return; }
  const tx = clamp(W * (.5 + h.x / 3.1), 0, W), ty = clamp(H * (h.y + 1.25) / 2.05, 0, H);
  if (!ptr.on) { ptr.x = tx; ptr.y = ty; }
  const k = 1 - Math.exp(-dt * 11); ptr.x = mix(ptr.x, tx, k); ptr.y = mix(ptr.y, ty, k); ptr.on = true;
}

// ---------- 可跳過的環節 ----------
let gate = null, openGate = null;
class Halt extends Error {}
async function part(fn) {
  const my = token; let go; const sk = new Promise(r => go = r), p = {skipped: false};
  p.R = async q => { const v = p.skipped ? "skip" : await Promise.race([q, sk]); if (gate) await gate; return p.skipped ? "skip" : v; };   // 打開護照時暫停
  doSkip = () => { p.skipped = true; hush(); stopListen(); go("skip"); };
  const r = await fn(p);
  if (my !== token) throw new Halt();
  return r;
}
const tell = (t, lang, voice) => { sub = {t, at: g.now}; return say(voice || t, lang); };

// ---------- 請小朋友說話 ----------
async function ask(p, {expect = null, lang, ms = 9000, hand = true} = {}) {
  if (p.skipped) return {skip: true};
  let raise; const up = new Promise(r => raise = r);
  lis = {t: g.now, text: "", armed: false, up: 0, hand, raise: () => raise("hand")};
  g.beep(880, .08, "sine", .08);
  const r = await p.R(Promise.race([up, listen({expect, lang: lang || S.lang, ms, onText: t => { if (lis) lis.text = t; }})]));
  stopListen(); if (r?.text && lis) lis.text = r.text;
  const l = lis; lis = null;
  if (r === "skip") return {skip: true};
  if (r === "hand") return {ok: true, hand: true, text: l?.text || ""};
  return r;
}
// 最多問三次，永遠不會卡住；說得不準也算完成，重點是肯開口
async function speakUp(p, o) {
  for (let i = 0; i < 3 && !p.skipped; i++) {
    const r = await ask(p, o);
    if (r.skip || r.ok) return r;
    if (r.heard) { if (o.easy || i) return {ok: true, soft: true, text: r.text}; await p.R(tell(`我聽到「${r.text}」。再說一次：${o.word}！`)); }
    else if (i < 2) await p.R(tell(["我聽不到，請再大聲一點！", "再試一次。說完了，也可以舉高一隻手。"][i]));
  }
  return {ok: false};
}
const good = () => ["說得真好！", "很響亮！", "非常好！", "說得很清楚！"][Math.floor(Math.random() * 4)];

// ---------- 畫圖小工具 ----------
const emoji = (...a) => { ctx.fillStyle = "#000"; g.emoji(...a); };   // 表情符號會跟隨填色的透明度，所以先設為不透明
function text(t, x, y, size, color = "#fff", o = {}) {
  ctx.save(); ctx.font = `${o.w || 900} ${size}px "Noto Sans TC","PingFang TC",sans-serif`; ctx.textAlign = o.al || "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  if (o.max) { const w = ctx.measureText(t).width; if (w > o.max) ctx.font = ctx.font.replace(/[\d.]+px/, size * o.max / w + "px"); }
  if (o.st !== 0) { ctx.lineWidth = size * (o.st || .16); ctx.strokeStyle = o.sc || "rgba(10,20,40,.7)"; ctx.strokeText(t, x, y); }
  ctx.fillStyle = color; ctx.fillText(t, x, y); ctx.restore();
}
function card(x, y, w, h, r, fill = PAPER) { ctx.save(); ctx.shadowColor = "rgba(0,10,30,.35)"; ctx.shadowBlur = sz * .025; ctx.shadowOffsetY = sz * .006; ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.restore(); }
function airmail(x, y, w, h) {   // 航空信封花邊
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.clip(); ctx.fillStyle = "#fff"; ctx.fillRect(x, y, w, h);
  const s = h * 2.2; for (let i = 0, a = x - s; a < x + w + s; a += s, i++) { ctx.fillStyle = i % 2 ? RED : BLUE; ctx.beginPath(); ctx.moveTo(a, y + h); ctx.lineTo(a + s * .55, y + h); ctx.lineTo(a + s * .55 + h, y); ctx.lineTo(a + h, y); ctx.fill(); }
  ctx.restore();
}
function wrap(t, max) {
  const out = []; let l = "";
  for (const m of t.match(/[a-z0-9'’.]+|./gi) || []) {
    if (l && ctx.measureText(l + m).width > max && !/[，。！？、：」]/.test(m)) { out.push(l); l = m; } else l += m;
  }
  if (l) out.push(l); return out;
}
function camera(x, y, w, h, r, dim = 0) {   // 鏡頭畫面（鏡像），填滿指定範圍
  const v = video(), vw = v.videoWidth || 16, vh = v.videoHeight || 9, k = Math.max(w / vw, h / vh);
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.clip();
  ctx.translate(x + w, y); ctx.scale(-1, 1); if (v.readyState >= 2) ctx.drawImage(v, (w - vw * k) / 2, (h - vh * k) / 2, vw * k, vh * k); ctx.restore();
  if (dim) { ctx.fillStyle = `rgba(12,24,48,${dim})`; ctx.fillRect(x, y, w, h); }
}
function faceAt(x, y, r) {   // 小朋友的臉放進圓框
  ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = "#cfe3ee"; ctx.fill(); ctx.clip();
  const v = video();
  if (body && v.readyState >= 2) {
    const vw = v.videoWidth, vh = v.videoHeight, k = Math.max(W / vw, H / vh), z = r / (body.sw * .56), cy = body.nose.y - body.sw * .06;
    ctx.translate(x, y); ctx.scale(z, z); ctx.translate(-body.nose.x, -cy); ctx.translate(W, 0); ctx.scale(-1, 1);
    ctx.drawImage(v, (W - vw * k) / 2, (H - vh * k) / 2, vw * k, vh * k);
  } else { ctx.fillStyle = INK; ctx.font = `${r * 1.5}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("🙂", x, y); }
  ctx.restore(); ctx.lineWidth = r * .12; ctx.strokeStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
}
const boom = (x, y, n = 26, cols = [GOLD, RED, "#fff", "#5CC98B", "#6BB7F0"]) => { for (let i = 0; i < n; i++) { const a = rand(0, 6.28), v = rand(.15, .75) * sz; fx.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sz * .25, r: rand(.006, .015) * sz, c: cols[i % cols.length], t: 0, l: rand(.7, 1.4), s: rand(-9, 9)}); } };
const pop = (t, x, y, c = GOLD, s = .06) => pops.push({t, x, y, c, s, a: g.now});
const chime = up => (up ? [784, 988, 1319] : [523, 659]).forEach((f, i) => setTimeout(() => g.beep(f, .2, "triangle", .13), i * 95));
function star(n, x = W / 2, y = H * .4) { earned += n; chime(true); boom(x, y); pop("⭐".repeat(n), x, y, GOLD, .08); }
function ring(x, y, r, p, c = GOLD) { ctx.lineCap = "round"; ctx.lineWidth = r * .2; ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); if (p > 0) { ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.min(1, p) * 6.283); ctx.stroke(); } }
function drawPtr(carry) {
  if (!ptr.on) return;
  ctx.save(); ctx.translate(ptr.x, ptr.y); ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = sz * .02;
  if (!carry) { ctx.scale(ptr.side ? 1 : -1, 1); ctx.font = `${sz * .085}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("🖐️", 0, sz * .02); }
  ctx.restore();
}
const needArms = () => !body || !body.arms;

// ---------- 小地球（嚮導）和字幕 ----------
function globeBuddy(x, y, r) {
  const talk = V.speaking, bob = Math.sin(g.now / (talk ? 130 : 600)) * r * (talk ? .05 : .03);
  ctx.save(); ctx.translate(x, y + bob); ctx.rotate(Math.sin(g.now / 900) * .06);
  ctx.fillStyle = "#3E9BD3"; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.save(); ctx.clip();
  ctx.fillStyle = "#67B96A"; for (const [a, b, c, d, e] of [[-.62, -.52, .46, .3, .4], [.66, -.38, .4, .52, -.3], [.5, .72, .42, .24, .2], [-.78, .5, .3, .34, 0]]) { ctx.beginPath(); ctx.ellipse(a * r, b * r, c * r, d * r, e, 0, 7); ctx.fill(); }
  ctx.fillStyle = "rgba(255,255,255,.22)"; ctx.beginPath(); ctx.ellipse(-.35 * r, -.6 * r, .42 * r, .2 * r, -.5, 0, 7); ctx.fill(); ctx.restore();
  const blink = g.now % 3700 < 130 ? .12 : 1;
  for (const s of [-1, 1]) { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.ellipse(s * .3 * r, -.1 * r, .2 * r, .25 * r * blink, 0, 0, 7); ctx.fill(); ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(s * .27 * r, -.07 * r, .1 * r, .14 * r * blink, 0, 0, 7); ctx.fill(); }
  ctx.fillStyle = "#7A2230"; ctx.strokeStyle = INK; ctx.lineWidth = r * .06; ctx.lineCap = "round"; ctx.beginPath();
  if (talk) { ctx.ellipse(0, .38 * r, .2 * r, (.07 + .13 * Math.abs(Math.sin(g.now / 95))) * r, 0, 0, 7); ctx.fill(); } else { ctx.arc(0, .24 * r, .22 * r, .3, Math.PI - .3); ctx.stroke(); }
  ctx.fillStyle = "#8A5A3C"; ctx.beginPath(); ctx.arc(0, -.12 * r, r * 1.02, Math.PI * 1.16, Math.PI * 1.84); ctx.closePath(); ctx.fill();   // 飛行帽
  for (const s of [-1, 1]) { ctx.fillStyle = "#BFE6F5"; ctx.strokeStyle = "#5E3A24"; ctx.lineWidth = r * .08; ctx.beginPath(); ctx.ellipse(s * .27 * r, -.68 * r, .24 * r, .17 * r, s * .12, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.restore();
}
const bandH = () => (H > W ? .15 : .2) * H;
let barPx = 0; const barH = () => barPx * g.dpr;   // 按鈕列在窄畫面會變兩行，按實際高度避開
const bandTop = () => H - barH() - bandH();
function drawTalk(pip = true) {
  const h = bandH(), y = bandTop(), pad = sz * .025, tall = H > W; let x = pad;
  if (pip) {   // 角落的鏡子：看到自己和手臂
    const v = video(), as = (v.videoWidth || 16) / (v.videoHeight || 9), w = Math.min(h * as, W * .3), hh = w / as, py = tall ? y - hh - pad : y + h - hh;
    card(x - 4 * g.dpr, py - 4 * g.dpr, w + 8 * g.dpr, hh + 8 * g.dpr, sz * .02, "#fff"); camera(x, py, w, hh, sz * .016);
    const lm = g.res?.landmarks?.[0];
    if (lm && body) { const q = body.idx.map(i => ({x: x + (1 - lm[i].x) * w, y: py + lm[i].y * hh})); ctx.save(); ctx.beginPath(); ctx.rect(x, py, w, hh); ctx.clip(); ctx.lineCap = "round"; ctx.lineWidth = w * .03; ctx.strokeStyle = GOLD; ctx.beginPath(); ctx.moveTo(q[2].x, q[2].y); for (const i of [1, 0, 3, 4, 5]) ctx.lineTo(q[i].x, q[i].y); ctx.stroke(); ctx.restore(); }
    if (!tall) x += w + pad;
  }
  const r = Math.min(h * .36, W * .08), bx = x + r * 2.2, bw = W - bx - pad;
  if (sub.t) {
    const a = ease((g.now - sub.at) / 260); ctx.save(); ctx.globalAlpha = a;
    card(bx, y, bw, h, sz * .03); ctx.fillStyle = PAPER; ctx.beginPath(); ctx.moveTo(bx + 2, y + h * .5); ctx.lineTo(bx - r * .4, y + h * .62); ctx.lineTo(bx + 2, y + h * .72); ctx.fill();
    airmail(bx + bw * .04, y + h - h * .1, bw * .92, h * .05);
    let fs = Math.min(h * .3, sz * .056), ls;
    for (; ; fs *= .92) { ctx.font = `900 ${fs}px "Noto Sans TC","PingFang TC",sans-serif`; ls = wrap(sub.t, bw * .92); if (ls.length * fs * 1.3 <= h * .82 || fs < 12) break; }
    ctx.fillStyle = INK; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ls.forEach((l, i) => ctx.fillText(l, bx + bw * .04, y + h * .45 + (i - (ls.length - 1) / 2) * fs * 1.3)); ctx.restore();
  }
  globeBuddy(x + r, y + h * .56, r);
}
// 麥克風提示：輪到小朋友說話時才出現
function drawMic(x, y, r) {
  if (!lis || (V.mode === "off" && !lis.hand)) return;
  const lv = V.level, p = .5 + .5 * Math.sin(g.now / 260); V.level *= .94;
  ctx.fillStyle = `rgba(255,204,51,${.18 + .3 * lv})`; ctx.beginPath(); ctx.arc(x, y, r * (1.25 + .5 * lv + .08 * p), 0, 7); ctx.fill();
  ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  emoji(V.mode === "off" ? "🙋" : "🎤", x, y, r * 1.05);
  const label = V.mode === "off" ? "大聲說，然後舉高一隻手" : "輪到你說！"; text(label, x, y + r * 1.75, sz * .04, GOLD, {max: W * .8});
  if (lis.hand && V.mode !== "off" && g.now - lis.t > 5500) text("🙋 說完了，也可以舉高一隻手", x, y + r * 2.55, sz * .03, "#fff", {max: W * .8});
}
function checkRaise(dt) {   // 舉手代替說話：先放下，再舉高過頭 0.8 秒
  if (!lis?.hand || !body) return;
  const top = body.nose.y - body.sw * .35, a = body.wA.y < top && body.wA.v > .4, b = body.wB.y < top && body.wB.v > .4;
  if (!a && !b) { lis.armed = true; lis.up = 0; } else if (lis.armed && a !== b) { lis.up += dt; if (lis.up > .8) lis.raise(); }
}
function bubble(t) {   // 小朋友說出來的字，放在他的頭旁邊
  if (!t || !body) return;
  const fs = sz * .05; ctx.font = `900 ${fs}px "Noto Sans TC",sans-serif`;
  const ls = wrap(t, Math.min(W * .34, sz * .6)).slice(-3), w = Math.max(...ls.map(l => ctx.measureText(l).width)) + fs * 1.4, h = ls.length * fs * 1.3 + fs * .8;
  const right = body.nose.x < W / 2, x = clamp(right ? body.nose.x + body.sw * .75 : body.nose.x - body.sw * .75 - w, sz * .02, W - w - sz * .02), y = clamp(body.nose.y - h * .8, H * .12, bandTop() - h - sz * .03);
  card(x, y, w, h, fs * .7, "#fff"); ctx.fillStyle = "#fff"; ctx.beginPath(); const tx = right ? x : x + w, d = right ? 1 : -1;
  ctx.moveTo(tx + d * fs * .1, y + h * .45); ctx.lineTo(tx - d * fs * .7, y + h * .8); ctx.lineTo(tx + d * fs * .1, y + h * .75); ctx.fill();
  ls.forEach((l, i) => text(l, x + w / 2, y + h / 2 + (i - (ls.length - 1) / 2) * fs * 1.3, fs, INK, {st: 0}));
}

// ---------- 平面世界地圖 ----------
let flat = null;
function flatMap() {
  const top = H * .11, bot = bandTop() - sz * .02;
  if (flat && flat.k === W + "x" + H + "x" + barPx) return flat;
  const proj = M.geoNaturalEarth1().rotate([-160, 0]).fitExtent([[W * .03, top], [W * .97, bot]], {type: "Sphere"});
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const c = cv.getContext("2d"), path = M.geoPath(proj, c);
  const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#123A63"); gr.addColorStop(1, "#0C2543"); c.fillStyle = gr; c.fillRect(0, 0, W, H);
  c.beginPath(); path({type: "Sphere"}); c.fillStyle = SEA; c.fill(); c.lineWidth = sz * .004; c.strokeStyle = "rgba(255,255,255,.5)"; c.stroke();
  c.beginPath(); path(M.geoGraticule10()); c.lineWidth = Math.max(1, sz * .0012); c.strokeStyle = "rgba(255,255,255,.14)"; c.stroke();
  for (const k in M.LAND) { c.beginPath(); path(M.LAND[k]); c.fillStyle = CONT[k].c; c.fill(); c.lineWidth = Math.max(1, sz * .0014); c.strokeStyle = "rgba(20,40,60,.45)"; c.stroke(); }
  c.beginPath(); path({type: "LineString", coordinates: Array.from({length: 73}, (_, i) => [-180 + i * 5, 0])}); c.setLineDash([sz * .012, sz * .01]); c.lineWidth = sz * .003; c.strokeStyle = GOLD; c.stroke(); c.setLineDash([]);
  // 點擊圖：每洲一個編號，邊緣加寬，細小的大洲也容易放中
  const q = 4, hw = Math.ceil(W / q), hh = Math.ceil(H / q), hc = document.createElement("canvas"); hc.width = hw; hc.height = hh; const h = hc.getContext("2d", {willReadFrequently: true}); h.scale(1 / q, 1 / q); const hp = M.geoPath(proj, h);
  IDS.concat("EU").forEach(k => { h.beginPath(); hp(M.LAND[k]); h.fillStyle = h.strokeStyle = `rgb(${(IDS.indexOf(k) + 1) * 30},0,0)`; h.lineWidth = sz * (k === "EU" ? .03 : .018); h.lineJoin = "round"; h.stroke(); h.fill(); });
  const d = h.getImageData(0, 0, hw, hh).data;
  flat = {k: W + "x" + H + "x" + barPx, cv, proj, path: M.geoPath(proj), at(x, y) {   // 指着小島之間或岸邊時，取最近的大洲
    for (let k = 0; k < 5; k++) for (let j = 0; j < (k ? 12 : 1); j++) {
      const X = (x + Math.cos(j * .5236) * k * sz * .011) / q | 0, Y = (y + Math.sin(j * .5236) * k * sz * .011) / q | 0; if (X < 0 || Y < 0 || X >= hw || Y >= hh) continue;
      const i = (Y * hw + X) * 4, v = d[i]; if (v && d[i + 3] === 255 && v % 30 === 0) return IDS[v / 30 - 1];
    }
    return null;
  }};
  return flat;
}
function drawFlat(hi, names = true) {
  const m = flatMap(); ctx.drawImage(m.cv, 0, 0);
  if (hi) { m.path.context(ctx); ctx.beginPath(); m.path(M.LAND[hi]); ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.fill(); ctx.lineWidth = sz * .006; ctx.strokeStyle = "#fff"; ctx.stroke(); }
  if (names) for (const [n, p] of [["太平洋", [-152, 14]], ["大西洋", [-40, 30]], ["印度洋", [80, -16]], ["北冰洋", [-160, 78]], ["南冰洋", [-135, -61]]]) { const q = m.proj(p); text(n, q[0], q[1], sz * .024, "rgba(255,255,255,.75)", {st: 0, w: 700}); }
  return m;
}

// ---------- 地理計算 ----------
const R = 6371, wrapLon = l => ((l + 540) % 360) - 180;
const bearing = (a, b) => { const p = a[1] * D2R, q = b[1] * D2R, d = (b[0] - a[0]) * D2R; return (Math.atan2(Math.sin(d) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(d)) / D2R + 360) % 360; };
const moveTo = (a, brg, deg) => { const p = a[1] * D2R, t = brg * D2R, d = deg * D2R, q = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(t)); return [wrapLon(a[0] + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(q)) / D2R), q / D2R]; };
const DIRS = ["北", "東北", "東", "東南", "南", "西南", "西", "西北"], dirName = b => DIRS[Math.round(b / 45) % 8];
let grid = null;
function contAt([lon, lat]) {   // 用小圖查大洲，比逐個多邊形計算快得多
  if (!grid) { const c = document.createElement("canvas"); c.width = 720; c.height = 360; const x = c.getContext("2d", {willReadFrequently: true}), pa = M.geoPath(M.geoEquirectangular().translate([360, 180]).scale(720 / (2 * Math.PI)), x); IDS.forEach((k, i) => { x.beginPath(); pa(M.LAND[k]); x.fillStyle = `rgb(${(i + 1) * 30},0,0)`; x.fill(); }); grid = x.getImageData(0, 0, 720, 360).data; }
  const i = (clamp((90 - lat) * 2 | 0, 0, 359) * 720 + clamp((lon + 180) * 2 | 0, 0, 719)) * 4; return grid[i + 3] > 200 ? IDS[Math.round(grid[i] / 30) - 1] : null;
}
export function oceanAt([lon, lat]) {
  if (lat >= 68) return "北冰洋"; if (lat <= -60) return "南冰洋";
  if (lat > 40.8 && lat < 47.5 && lon > 27 && lon < 42) return "黑海";
  if (lat > 30 && lat < 46 && lon > -5.5 && lon < 36.5) return "地中海";
  if (lat < 31 && lon > (lat > 12 ? 32 : 20) && lon < (lat > -8 ? 99 : lat > -11 ? 125 : lat > -30 ? 141 : 147)) return "印度洋";
  const pac = lat < 8.5 ? -70 : lat < 18 ? -78 - (lat - 8.5) * 1.8 : -98;
  return lon > pac && lon < 20.5 ? "大西洋" : lon >= 20.5 && lon < 60 && lat > 47 ? "大西洋" : "太平洋";
}
export function route(a, b) { const f = M.geoInterpolate(a, b), n = 80, c = {}; const seq = []; for (let i = 2; i < n - 1; i++) { const p = f(i / n), k = contAt(p) ? null : oceanAt(p); if (k) { c[k] = (c[k] || 0) + 1; if (!seq.includes(k)) seq.push(k); } } return seq.filter(k => c[k] >= 9).slice(0, 3); }

// ---------- 場景：飛行 ----------
const PIECES = Object.fromEntries(IDS.map(k => [k, M.LAND[k].coordinates.map(p => { const c = M.geoCentroid({type: "Polygon", coordinates: p}); return {p, c, r: Math.max(...p[0].map(q => M.geoDistance(c, q)))}; })]));
const inView = (k, at, lim) => ({type: "MultiPolygon", coordinates: PIECES[k].filter(q => M.geoDistance(q.c, at) < q.r + lim).map(q => q.p)});   // 只畫看得見的陸地
async function fly(id) {
  const from = S.at ? STOPS[S.at] : HOME, to = STOPS[id];
  return part(async p => {
    const D = M.geoDistance(from.at, to.at) / D2R, T = clamp(12 + D * .24, 17, 40), base = D / T, f = M.geoInterpolate(from.at, to.at);
    const s = {pos: [...from.at], hd: bearing(from.at, to.at), bank: 0, t: 0, boost: 0, got: 0, seen: new Set(), eq: false, half: false, noArm: 0, cam: 0};
    const gems = Array.from({length: 5}, (_, i) => { const q = f(.16 + i * .165), b = bearing(q, to.at); return {p: moveTo(q, b + 90, Math.sin(i * 2.4 + 1) * Math.min(4.5, D * .06)), on: true}; });
    const puffs = Array.from({length: 40}, () => { const q = f(Math.random()); return {p: moveTo(q, rand(0, 360), rand(4, 30)), r: rand(.5, 1.2)}; }).filter(c => [to.at, ...gems.map(e => e.p)].every(q => M.geoDistance(q, c.p) / D2R > 5)).slice(0, 22);
    let end; const arrive = new Promise(r => end = r), ALT = 1.26;
    const clip = Math.acos(1 / ALT) / D2R - .5, sat = M.geoSatellite().distance(ALT).tilt(24).clipAngle(clip).precision(1.5);
    const bg = Array.from({length: 90}, () => [Math.random(), Math.random() * .5, rand(.4, 1.5)]);
    const mini = () => { const mw = Math.min(W * .24, sz * .46), mh = mw * .52; return [W - mw - sz * .025, Math.max(sz * .1, 62 * g.dpr), mw, mh]; };
    let mp = null;
    scene = {draw(dt) {
      // 操控
      let turn = 0, open = false;
      if (body) { const span = dist(body.wA, body.wB) / body.sw; open = body.arms && span > 1.9; if (open) { const a = ang(body.wA, body.wB); turn = clamp((Math.abs(a) < 5 ? 0 : a - Math.sign(a) * 5) / 32, -1, 1); } }
      if (keys.ArrowLeft || keys.ArrowRight) { turn = keys.ArrowRight ? 1 : -1; open = true; }
      s.noArm = open ? 0 : s.noArm + dt; s.bank = mix(s.bank, turn, 1 - Math.exp(-dt * 6));
      const left = M.geoDistance(s.pos, to.at) / D2R, tb = bearing(s.pos, to.at), off = ((tb - s.hd + 540) % 360) - 180;
      if (s.go) {
        s.t += dt; s.boost = Math.max(0, s.boost - dt);
        const late = clamp((s.t - T * 1.15) / T, 0, 1), help = mix(turn ? 5 : 16, 70, late);   // 沒有轉向時自動微調，太久未到就幫多一點
        s.hd += s.bank * 46 * dt + clamp(off, -1, 1) * Math.min(help * dt, Math.abs(off));
        const sp = base * (s.boost > 0 ? 2 : 1) * (s.noArm > 2.5 ? .45 : 1);
        const y0 = s.pos[1]; s.pos = moveTo(s.pos, s.hd, sp * dt);
        if (y0 * s.pos[1] < 0 && !s.eq) { s.eq = true; g.beep(1200, .3, "sine", .1); s.banner = {t: "你飛過赤道了！", a: g.now}; s.news = `你剛剛飛過赤道，來到${s.pos[1] > 0 ? "北" : "南"}半球！`; }
        for (const e of gems) if (e.on && M.geoDistance(e.p, s.pos) / D2R < Math.max(2.1, sp * .5)) { e.on = false; s.got++; earned++; chime(); boom(W / 2, H * .56, 14); pop("+⭐", W / 2, H * .42); }
        if (left < Math.max(2.2, base * .9)) end("ok");
      }
      s.left = left; s.off = off;
      // 天空和地球
      const cx = W / 2, cy = H * .6, sc = Math.min(H * 1.12, W * .95) * 1.3;
      const sk = ctx.createLinearGradient(0, 0, 0, H * .5); sk.addColorStop(0, "#0B1B3D"); sk.addColorStop(1, "#3C86C6"); ctx.fillStyle = sk; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#fff"; for (const [x, y, r] of bg) { ctx.globalAlpha = .7 - y; ctx.fillRect(x * W, y * H, r * 1.6 * g.dpr, r * 1.6 * g.dpr); } ctx.globalAlpha = 1;
      sat.scale(sc).translate([cx, cy]).rotate([-s.pos[0], -s.pos[1], s.hd]);
      const path = M.geoPath(sat, ctx); ctx.lineJoin = "round";
      ctx.beginPath(); path({type: "Sphere"}); for (const [w, a] of [[.09, .12], [.05, .2], [.02, .4]]) { ctx.lineWidth = sz * w; ctx.strokeStyle = `rgba(170,220,255,${a})`; ctx.stroke(); } ctx.fillStyle = SEA; ctx.fill();
      ctx.beginPath(); path(M.geoGraticule10()); ctx.lineWidth = Math.max(1, sz * .0016); ctx.strokeStyle = "rgba(255,255,255,.16)"; ctx.stroke();
      for (const k of IDS) { const v = inView(k, s.pos, clip * D2R); if (!v.coordinates.length) continue; ctx.beginPath(); path(v); ctx.fillStyle = CONT[k].c; ctx.fill(); ctx.lineWidth = sz * .003; ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.stroke(); }
      ctx.beginPath(); path({type: "LineString", coordinates: Array.from({length: 73}, (_, i) => [-180 + i * 5, 0])}); ctx.setLineDash([sz * .03, sz * .02]); ctx.lineWidth = sz * .008; ctx.strokeStyle = GOLD; ctx.stroke(); ctx.setLineDash([]);
      const see = q => { const d = M.geoDistance(q, s.pos) / D2R; if (d > clip * .82) return null; const z = sat(q); return z && z[0] > -W * .1 && z[0] < W * 1.1 && z[1] > H * .02 && z[1] < H * 1.05 ? {x: z[0], y: z[1], k: clamp(1.15 - (cy - z[1]) / sc * .9, .35, 1.6)} : null; };
      for (const [n, q] of OCEANS) { const z = see(q); if (z) text(n, z.x, z.y, sz * .045 * z.k, "rgba(225,243,255,.85)", {st: 0, w: 700}); }
      for (const k in CONT) { const z = see(CONT[k].lab); if (z) text(CONT[k].n, z.x, z.y, sz * .055 * z.k, "#fff"); }
      const eq = see([s.pos[0] + 6, 0]); if (eq) text("赤道", eq.x, eq.y, sz * .036 * eq.k, GOLD);
      for (const c of puffs) { const z = see(c.p); if (!z) continue; ctx.fillStyle = "rgba(255,255,255,.38)"; const r = sz * .035 * c.r * z.k; ctx.beginPath(); for (const [a, b, q] of [[0, 0, 1], [.9, .15, .75], [-.9, .2, .7], [.2, -.45, .7]]) { ctx.moveTo(z.x + a * r + r * q, z.y + b * r); ctx.arc(z.x + a * r, z.y + b * r, r * q, 0, 7); } ctx.fill(); }
      const bob = Math.sin(g.now / 260);
      for (const e of gems) if (e.on) { const z = see(e.p); if (z) emoji("⭐", z.x, z.y - sz * .02 * z.k + bob * sz * .006, sz * .07 * z.k, bob * .12); }
      const dz = see(to.at); if (dz) { ring(dz.x, dz.y, sz * (.05 + .012 * bob) * dz.k, 1, "#fff"); emoji(to.e, dz.x, dz.y - sz * .075 * dz.k, sz * .11 * dz.k); text(to.name, dz.x, dz.y + sz * .085 * dz.k, sz * .045 * dz.k, GOLD); }
      plane(cx, cy, sz * .17, s.bank, s.boost > 0);
      if (s.go && Math.abs(off) > 14) { const a = (off - 90) * D2R, r = sz * .235; ctx.save(); ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.rotate(a); ctx.fillStyle = "#fff"; ctx.strokeStyle = RED; ctx.lineWidth = sz * .014; ctx.lineJoin = "round"; ctx.beginPath(); ctx.moveTo(sz * .055, 0); ctx.lineTo(-sz * .028, -sz * .045); ctx.lineTo(-sz * .008, 0); ctx.lineTo(-sz * .028, sz * .045); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore(); }
      compass(s.hd);
      // 小地圖：北永遠在上
      const [mx, my, mw, mh] = mini();
      if (!mp || mp.w !== mw) { const pr = M.geoNaturalEarth1().rotate([-160, 0]).fitExtent([[4, 4], [mw - 4, mh - 4]], {type: "Sphere"}), c = document.createElement("canvas"); c.width = mw; c.height = mh; const x = c.getContext("2d"), pa = M.geoPath(pr, x); x.beginPath(); pa({type: "Sphere"}); x.fillStyle = SEA; x.fill(); for (const k in M.LAND) { x.beginPath(); pa(M.LAND[k]); x.fillStyle = CONT[k].c; x.fill(); } x.beginPath(); pa({type: "LineString", coordinates: [from.at, to.at]}); x.setLineDash([5, 4]); x.lineWidth = 2.5 * g.dpr; x.strokeStyle = "#fff"; x.stroke(); mp = {w: mw, c, pr}; }
      card(mx - 5, my - 5, mw + 10, mh + 10, sz * .02, "rgba(12,30,58,.75)"); ctx.drawImage(mp.c, mx, my);
      const a0 = mp.pr(s.pos), a1 = mp.pr(to.at); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(mx + a1[0], my + a1[1], sz * .008, 0, 7); ctx.fill();
      ctx.save(); ctx.translate(mx + a0[0], my + a0[1]); ctx.rotate(s.hd * D2R); ctx.fillStyle = RED; ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5 * g.dpr; ctx.beginPath(); ctx.moveTo(0, -sz * .02); ctx.lineTo(sz * .012, sz * .014); ctx.lineTo(0, sz * .006); ctx.lineTo(-sz * .012, sz * .014); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      text(`還有 ${(Math.round(left * D2R * R / 100) * 100).toLocaleString()} 公里`, mx + mw / 2, my + mh + sz * .034, sz * .028, "#fff");
      if (s.banner && g.now - s.banner.a < 2200) text(s.banner.t, W / 2, H * .3, sz * .08 * ease((g.now - s.banner.a) / 250), GOLD);
      if (s.go && s.noArm > 1) text(body ? "張開雙手做機翼！" : "站後一點，讓鏡頭看到你", W / 2, H * .36, sz * .055, "#fff");
      drawTalk(); drawMic(W * .5, H * .3, sz * .05);
    }};
    const seas = route(from.at, to.at);
    const first = !done();
    await p.R(tell(`由${from.name}向${dirName(bearing(from.at, to.at))}飛，前往${to.name}。${seas.length ? `途中會飛越${seas.join("、").replace(/、([^、]*)$/, "和$1")}。` : ""}`));
    s.go = true;
    if (first) await p.R(tell("張開雙手做機翼！身體向左傾就轉左，向右傾就轉右。"));
    (async () => {   // 飛行途中的旁白
      while (!p.skipped && scene && !s.over) {
        await sleep(300); if (gate || s.over || p.skipped || V.speaking || lis || !s.go) continue;
        const c = contAt(s.pos), k = c ? CONT[c].n : oceanAt(s.pos), pr = 1 - s.left / D;
        if (s.news) { const n = s.news; s.news = ""; await tell(n); continue; }
        if (pr > .42 && !s.half && s.left > base * 9 && V.mode !== "off") {
          s.half = true; await tell("想飛快一點嗎？大聲說：加速！"); if (s.over || p.skipped) break;
          const r = await ask(p, {expect: ["加速", "加促", "快", "go"], ms: 5000, hand: false});
          if ((r.ok || r.heard) && !s.over) { s.boost = 4.5; g.beep(200, .7, "sawtooth", .08, 900); s.banner = {t: "加速！", a: g.now}; }
          continue;
        }
        if (!s.seen.has(k) && pr > .06 && s.left > base * 4) { s.seen.add(k); await tell(`你正在飛越${k}。`); continue; }
        if (Math.abs(s.off) > 75) await tell(`跟着箭嘴，向${s.off > 0 ? "右" : "左"}轉！`);
      }
    })();
    await p.R(arrive); s.over = true; s.go = false; stopListen(); lis = null;
    if (!p.skipped) { boom(W / 2, H * .4, 50); chime(true); await p.R(tell(to.here)); await p.R(sleep(300)); }
  });
}
function plane(x, y, s, bank, fast) {
  ctx.save(); ctx.translate(x, y + Math.sin(g.now / 420) * s * .04);
  ctx.save(); ctx.translate(s * .12, s * .5); ctx.rotate(bank * .35); ctx.scale(.8, .7); ctx.fillStyle = "rgba(5,20,45,.25)"; ctx.beginPath(); ctx.ellipse(0, 0, s, s * .16, 0, 0, 7); ctx.ellipse(0, 0, s * .15, s * .6, 0, 0, 7); ctx.fill(); ctx.restore();
  ctx.rotate(bank * .42); const sx = 1 - Math.abs(bank) * .12; ctx.scale(sx, 1);
  if (fast) for (const k of [-1, 1]) { const f = rand(.5, 1); ctx.fillStyle = "#FF8A2B"; ctx.beginPath(); ctx.moveTo(k * s * .42 - s * .07, s * .2); ctx.lineTo(k * s * .42, s * (.3 + f * .5)); ctx.lineTo(k * s * .42 + s * .07, s * .2); ctx.fill(); }
  ctx.fillStyle = "#C53A33"; ctx.beginPath(); ctx.roundRect(-s, -s * .16, s * 2, s * .32, s * .16); ctx.fill(); ctx.fillStyle = "#E9564D"; ctx.beginPath(); ctx.roundRect(-s, -s * .16, s * 2, s * .2, s * .1); ctx.fill();
  ctx.fillStyle = "#fff"; for (const k of [-1, 1]) ctx.fillRect(k * s * .74 - s * .05, -s * .16, s * .1, s * .32);
  for (const k of [-1, 1]) { ctx.fillStyle = "#F7E9CF"; ctx.beginPath(); ctx.roundRect(k * s * .42 - s * .08, -s * .3, s * .16, s * .5, s * .08); ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,.65)"; ctx.lineWidth = s * .025; ctx.beginPath(); ctx.ellipse(k * s * .42, -s * .31, s * .17 * Math.abs(Math.cos(g.now / 23)) + s * .02, s * .035, 0, 0, 7); ctx.stroke(); }
  ctx.fillStyle = "#F7E9CF"; ctx.beginPath(); ctx.moveTo(0, -s * .62); ctx.bezierCurveTo(s * .24, -s * .5, s * .22, s * .2, s * .1, s * .72); ctx.lineTo(-s * .1, s * .72); ctx.bezierCurveTo(-s * .22, s * .2, -s * .24, -s * .5, 0, -s * .62); ctx.fill();
  ctx.fillStyle = "#C53A33"; ctx.beginPath(); ctx.roundRect(-s * .36, s * .56, s * .72, s * .16, s * .08); ctx.fill();
  ctx.restore();
  ctx.save(); ctx.translate(x, y + Math.sin(g.now / 420) * s * .04); ctx.rotate(bank * .3); faceAt(0, -s * .06, s * .27); ctx.restore();
}
function compass(hd) {
  const y = W < 700 * g.dpr ? 84 * g.dpr : Math.max(sz * .1, 32 * g.dpr), w = Math.min(W * .42, sz * .8), h = sz * .062, x = W / 2; card(x - w / 2, y - h / 2, w, h, h / 2, "rgba(12,30,58,.8)");
  ctx.save(); ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); ctx.clip();
  for (let i = 0; i < 8; i++) { const d = ((i * 45 - hd + 540) % 360) - 180; if (Math.abs(d) > 95) continue; text(DIRS[i], x + d / 180 * w * 1.05, y, h * (i % 2 ? .44 : .62), i === 0 ? "#FF8A80" : "#fff", {st: 0}); }
  ctx.restore(); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(x, y + h * .4); ctx.lineTo(x - h * .2, y + h * .78); ctx.lineTo(x + h * .2, y + h * .78); ctx.fill();
}

// ---------- 場景：對話（鏡頭全畫面） ----------
function talkScene(o) {
  const t0 = g.now;
  scene = {o, draw() {
    camera(0, 0, W, H, 0, .28); const c = CONT[o.cont];
    if (o.big) {
      const k = ease((g.now - t0) / 350), wide = W > H * 1.1, w = wide ? W * .31 : W * .92, h = wide ? sz * .36 : sz * .24, x = wide ? W * .025 + w / 2 : W / 2, y = wide ? H * .16 + h / 2 : H * .1 + h / 2; ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.translate(-x, -y);
      card(x - w / 2, y - h / 2, w, h, sz * .035); ctx.fillStyle = c.c; ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h * .1, [sz * .035, sz * .035, 0, 0]); ctx.fill();
      text(o.big, x, y - (o.small ? h * .06 : -h * .04), sz * .12, INK, {st: 0, max: w * .88}); if (o.small) text(o.small, x, y + h * .32, sz * .038, "#5B6780", {st: 0, w: 700, max: w * .9}); ctx.restore();
    }
    bubble(lis?.text || o.heard); drawTalk(false); W > H * 1.1 ? drawMic(W * .85, H * .36, sz * .08) : drawMic(W * .5, bandTop() - sz * .24, sz * .07);
    if (!body) text("站後一點，讓鏡頭看到你", W / 2, H * .5, sz * .05);
  }};
  return scene;
}
const greet = id => part(async p => {
  const h = STOPS[id].hello, sc = talkScene({cont: id, big: h.word, small: h.lang ? `讀音：${h.read}` : h.read});
  await p.R(tell(`${h.how}。`)); if (h.lang) { await p.R(tell(`先聽一次：${h.word}`, h.lang, h.word)); await p.R(sleep(150)); }
  await p.R(tell("輪到你，大聲說！"));
  const r = await speakUp(p, {expect: h.expect, lang: h.lang || undefined, word: h.word, easy: true, ms: 8000});
  if (r.skip) return; sc.o.heard = r.soft ? "" : r.text;
  if (r.ok) star(1); await p.R(tell(r.ok ? (id === "AN" ? "哈哈！企鵝都走過來看你了！" : good()) : "沒關係，下次再說。"));
});
const quiz = id => part(async p => {
  const q = STOPS[id].quiz, sc = talkScene({cont: id, big: "小地球考考你", small: ""}); let ok = false, r;
  await p.R(tell(q.q)); const keep = q.q;
  for (let i = 0; i < 2 && !p.skipped; i++) {
    r = await ask(p, {expect: q.ans, ms: 10000}); if (r.skip) return;
    if (r.hit >= 0) { ok = true; break; }
    if (r.hand || (V.mode !== "asr" && r.ok)) break;               // 聽不到內容的模式：公布答案，讓他自己對
    if (i === 0) await p.R(tell(`${r.heard ? `我聽到「${r.text}」。` : ""}給你提示：${q.hint}${keep}`));
  }
  sc.o.big = q.show; sc.o.heard = r?.text || "";
  if (ok) { star(2); await p.R(tell(`答對了！${q.more}`)); }
  else { chime(); if (r && (r.hand || r.ok)) earned++; await p.R(tell(q.more + (r?.hand || V.mode !== "asr" ? "你說對了嗎？" : ""))); }
  await p.R(sleep(500));
});
const diary = id => part(async p => {
  const sc = talkScene({cont: id, big: "旅行日記", small: "「我今天學到……」"});
  await p.R(tell("現在你做小老師！告訴大人一件你今天學到的事。"));
  const r = await ask(p, {ms: 15000}); if (r.skip) return "";
  sc.o.heard = r.text || ""; if (r.ok || r.heard) { star(1); await p.R(tell(r.text ? "我把你說的話寫進護照了！" : "說得很好！")); } else await p.R(tell("想到的時候，再告訴大人吧。"));
  return r.text || "";
});

// ---------- 場景：人體地標 ----------
function figure(b, a, w, cols) {
  const pol = (p, d, l) => ({x: p.x + Math.cos(d * D2R) * l, y: p.y + Math.sin(d * D2R) * l}), L = (p, q, c) => { ctx.strokeStyle = c; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); };
  const up = Math.max(b.up, b.sw * .72), fo = Math.max(b.fo, b.sw * .66); ctx.lineCap = "round"; ctx.lineWidth = w;
  const eA = pol(b.sA, a[0], up), eB = pol(b.sB, a[2], up), wA = pol(eA, a[1], fo), wB = pol(eB, a[3], fo); L(b.sA, eA, cols[0]); L(eA, wA, cols[1]); L(b.sB, eB, cols[2]); L(eB, wB, cols[3]);
  for (const q of [wA, wB]) { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(q.x, q.y, w * .62, 0, 7); ctx.fill(); }
}
const flip = a => [a[2], a[3], a[0], a[1]].map(d => 180 - d);
const pose = (id, q, n) => part(async p => {
  let end, held = 0, won = 0, t = 0; const ok = new Promise(r => end = r), sc = {live: false};
  scene = sc; sc.draw = dt => {
    camera(0, 0, W, H, 0, won ? .45 : .12);
    if (!won) {
      if (sc.live) t += dt; const tol = Math.min(50, 32 + t * .8), b = body; let hit = [0, 0, 0, 0], a = q.a;
      if (b && b.arms) {
        const test = z => z.map((d, i) => (q.free?.includes(z === q.a ? i : (i + 2) % 4) || diff(b.a[i], d) < tol) ? 1 : 0), h1 = test(q.a), n1 = h1.reduce((x, y) => x + y); hit = h1;
        if (q.mirror) { const m = flip(q.a), h2 = test(m); if (h2.reduce((x, y) => x + y) > n1) { hit = h2; a = m; } }
      }
      const got = hit.reduce((x, y) => x + y); held = sc.live && got === 4 ? held + dt : Math.max(0, held - dt * 1.5);
      if (b) { figure(b, a, b.sw * .3, hit.map(v => v ? "rgba(92,220,130,.8)" : "rgba(255,255,255,.62)")); if (held) ring(b.nose.x, b.nose.y, b.sw * .62, held / 1.4); }
      const s = Math.min(sz * .17, W * .16); drawArt(ctx, q.id, W - s * 1.3, H * .12 + s * 1.05, s);
      const wide = W > H * 1.1, nx = wide ? W * .175 : W * .36, ny = H * (wide ? .2 : .12); text(q.name, nx, ny, sz * .1, "#fff", {max: W * (wide ? .3 : .6)}); text(`${CONT[id].n}・${q.at}　${n + 1} / 3`, nx, ny + sz * .085, sz * .042, GOLD);
      if (needArms()) text("站後一點，雙手都要入鏡", W / 2, H * .5, sz * .055); else if (t > 26) end("near");
      if (held > 1.4) end("ok");
    } else { const k = ease((g.now - won) / 500), s = Math.min(W * .3, (bandTop() - H * .2) / 2.3) * k; drawArt(ctx, q.id, W / 2, H * .13 + (bandTop() - H * .13) / 2, s, faceAt); if (lis || sc.nm) text(q.name, W / 2, H * .075, sz * .07, GOLD, {max: W * .6}); bubble(lis?.text); }
    drawTalk(false); if (won) drawMic(W * (W > H ? .87 : .8), H * .32, sz * .055);
  };
  sc.live = true; tell(`變成${q.name}！${q.how}`); const r = await p.R(ok); if (p.skipped) return;
  won = g.now; star(r === "ok" ? 1 : 0); g.noise(.2, .25);
  await p.R(tell(`${r === "ok" ? "成功！" : "很接近了！"}你變成了${q.name}！${q.fact}`)); sc.nm = true;
  await p.R(tell(`大聲說出它的名字：${q.name}！`)); const v = await speakUp(p, {expect: q.say, word: q.name, ms: 7000}); if (v.skip) return;
  if (v.ok) { earned++; chime(true); boom(W / 2, H * .4); } await p.R(tell(v.ok ? good() : "我們看下一個吧！"));
});

// ---------- 場景：動物回家 ----------
const animal = (id, key, n) => part(async p => {
  const A = ANIMALS[key], m = flatMap(), base = m.proj([-165, 4]); let st = "sleep", x = base[0], y = base[1], dw = 0, over = null, wrong = 0, busy = false, react = null, end, reach; const home = new Promise(r => end = r), grab = new Promise(r => reach = r);
  const sc = scene = {draw(dt) {
    const hi = st === "carry" && over ? over : (wrong >= 2 && st !== "home" ? A.home : null); drawFlat(hi, st !== "carry"); const r = sz * .075;
    for (const k in CONT) if (k === hi || st === "carry") { const q = m.proj(CONT[k].lab); text(CONT[k].n, q[0], q[1], sz * (k === hi ? .05 : .034)); }
    if (st === "wait") { if (ptr.on && Math.hypot(ptr.x - x, ptr.y - y) < r * 1.7) { dw += dt; if (dw > .55) { st = "carry"; dw = 0; g.beep(660, .12, "triangle", .12); reach(); } } else dw = Math.max(0, dw - dt); }
    if (st === "carry" && !busy) {
      if (ptr.on) { x = mix(x, ptr.x, 1 - Math.exp(-dt * 14)); y = mix(y, ptr.y, 1 - Math.exp(-dt * 14)); }
      const c = ptr.on ? m.at(clamp(x, 0, W - 1), clamp(y, 0, H - 1)) : null; if (c !== over) { over = c; dw = 0; }
      if (c) { dw += dt; if (dw > 1.1) { dw = 0; drop(c); } }
    }
    if (st === "back" ) { x = mix(x, base[0], 1 - Math.exp(-dt * 6)); y = mix(y, base[1], 1 - Math.exp(-dt * 6)); }
    const sh = react === "cold" ? Math.sin(g.now / 22) * r * .1 : 0, jump = st === "home" ? Math.abs(Math.sin(g.now / 170)) * r * .5 : 0;
    if (st !== "home" && st !== "carry") { ctx.fillStyle = "rgba(255,255,255,.22)"; ctx.beginPath(); ctx.arc(x, y, r * 1.45, 0, 7); ctx.fill(); }
    emoji(A.e, x + sh, y - jump, r * 1.9, st === "sleep" ? .35 : 0);
    if (st === "sleep") text("Z z z", x + r * 1.1, y - r * 1.2 - (g.now / 40 % r) * .3, sz * .034); if (react) emoji(react === "hot" ? "💦" : react === "cold" ? "❄️" : "❓", x + r * 1.05, y - r * .8, r * .9);
    if (dw > 0) ring(x, y, r * 1.45, dw / (st === "wait" ? .55 : 1.1)); if (st !== "home") drawPtr(st === "carry");
    text(st === "home" ? `${A.name}回到家了！` : `${A.name}　${n + 1} / 4`, W / 2, H * .065, sz * .06, "#fff", {max: W * .5});
    drawTalk(); drawMic(base[0], base[1] - sz * .24 < H * .2 ? base[1] + sz * .17 : base[1] - sz * .22, sz * .05); if (lis?.text) { ctx.font = `900 ${sz * .05}px sans-serif`; text(`「${lis.text}」`, base[0], base[1] + sz * .16, sz * .05, "#fff"); }
    if (st !== "sleep" && st !== "home" && !ptr.on) text(body ? "舉起一隻手" : "站後一點，讓鏡頭看到你", W / 2, H * .72, sz * .05);
  }};
  async function drop(c) {
    const pt = m.proj.invert([x, y]) || [0, 0], why = A.go(c, pt[1]);
    if (!why) { st = "home"; over = null; const q = A.spot ? null : m.proj(CONT[A.home].lab); if (q) { x = q[0]; y = q[1]; } return end("ok"); }
    busy = true; wrong++; react = /熱/.test(why) ? "hot" : /冷得/.test(why) ? "cold" : "lost"; g.beep(300, .3, "sine", .1, 180);
    const bk = sleep(1300).then(() => { if (st === "carry") st = "back"; });
    await p.R(tell(`${why}${A.hint}`)); await bk; if (p.skipped || st === "home") return; react = null; st = "wait"; busy = false; dw = 0;
  }
  await p.R(tell(n ? `還有一隻動物。大聲叫醒牠：${A.name}！` : `有四隻動物迷路了！先大聲叫醒牠：${A.name}！`));
  const v = await speakUp(p, {expect: A.say, word: A.name, ms: 8000}); if (v.skip) return;
  st = "wait"; if (v.ok) { earned++; boom(x, y, 16); } chime(); tell(`牠醒了！用手碰一碰牠，帶牠回家。${A.hint}`);
  await p.R(grab); if (p.skipped) return; await p.R(home); if (p.skipped) return;
  star(wrong ? 1 : 2, x, y); await p.R(tell(A.fact)); await p.R(sleep(300));
});

// ---------- 場景：選擇目的地、印章 ----------
const choose = () => part(async p => {
  let pick; const by = new Promise(r => pick = r), m = flatMap(); let hov = null, dw = 0; const all = IDS.flatMap(k => CONT[k].say.map(s => [s, k]));
  scene = {draw(dt) {
    drawFlat(hov); let h = null; const bob = Math.sin(g.now / 400);
    for (const k of IDS) {
      const q = m.proj(CONT[k].lab), r = sz * .05, v = S.v[k]; if (ptr.on && Math.hypot(ptr.x - q[0], ptr.y - q[1]) < r * 1.6) h = k;
      ctx.save(); ctx.translate(q[0], q[1] + (v ? 0 : bob * r * .12)); ctx.fillStyle = v ? PAPER : "#fff"; ctx.shadowColor = "rgba(0,0,0,.4)"; ctx.shadowBlur = r * .4; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.restore();
      emoji(STOPS[k].e, q[0], q[1] + (v ? 0 : bob * r * .12), r * 1.15); if (v) { ctx.fillStyle = "#2E9E5B"; ctx.beginPath(); ctx.arc(q[0] + r * .75, q[1] - r * .75, r * .4, 0, 7); ctx.fill(); text("✓", q[0] + r * .75, q[1] - r * .73, r * .52, "#fff", {st: 0}); }
      if (k === "AN") text(CONT[k].n, q[0] + r * 1.4, q[1], sz * .04, "#fff", {al: "left"}); else text(CONT[k].n, q[0], q[1] + r * 1.5, sz * .04);
    }
    if (h !== hov) { hov = h; dw = 0; } if (h && !p.busy) { dw += dt; const q = m.proj(CONT[h].lab); ring(q[0], q[1], sz * .068, dw / 1.1); if (dw > 1.1) pick(h); }
    const at = S.at ? STOPS[S.at].at : HOME.at, z = m.proj(at); emoji("✈️", z[0], z[1] - sz * .035, sz * .05);
    text("你想去哪一個大洲？", W / 2, H * .065, sz * .06, "#fff", {max: W * .5}); drawPtr(); drawTalk(); const mq = m.proj([-160, 8]); drawMic(mq[0], mq[1] - sz * .04, sz * .055); if (lis?.text) text(`「${lis.text}」`, mq[0], mq[1] - sz * .15, sz * .05);
  }};
  const asr = V.mode === "asr", left = IDS.filter(k => !S.v[k]);
  const go = (async () => {
    await p.R(tell(asr ? "你想飛去哪一個大洲？大聲說出它的名字，或者用手指住它。" : "你想飛去哪一個大洲？用手指住它，再大聲說出它的名字。"));
    while (!p.skipped && !p.busy && V.mode === "asr") {
      const r = await ask(p, {expect: all.map(a => a[0]), ms: 25000, hand: false}); if (p.busy || r.skip) return;
      if (r.hit >= 0) return pick(all[r.hit][1]);
      const eg = CONT[left[0] || "AF"].n; await p.R(tell(r.heard ? `我聽到「${r.text}」。請說大洲的名字，例如「${eg}」。` : `可以說「${eg}」，或者用手指住地圖。`));
    }
  })();
  let k = await p.R(by); p.busy = true; stopListen(); lis = null; if (k === "skip") k = left[0] || "AS";
  hov = k; chime(true); if (!p.skipped) await p.R(tell(`好！我們出發去${CONT[k].n}！`)); void go; return k;
});
const stamp = id => part(async p => {
  const s = STOPS[id], c = CONT[id], t0 = g.now; let hit = false; const v = S.v[id], today = new Date(v.date).toLocaleDateString("zh-HK");
  scene = {draw() {
    const k = clamp((g.now - t0 - 500) / 320, 0, 1), w = Math.min(W * .8, sz * 1.15), h = bandTop() - H * .16, x = W / 2, y = H * .12 + h / 2; ctx.fillStyle = "#17365E"; ctx.fillRect(0, 0, W, H);
    card(x - w / 2, y - h / 2, w, h, sz * .03); airmail(x - w * .47, y - h * .47, w * .94, h * .03); airmail(x - w * .47, y + h * .44, w * .94, h * .03); text(`${c.n}　${s.name}`, x, y - h * .36, sz * .055, INK, {st: 0});
    if (k > 0) { if (k >= 1 && !hit) { hit = true; g.noise(.25, .9); boom(x, y, 40); } const q = mix(2.6, 1, k * k), r = h * .27; ctx.save(); ctx.translate(x, y + h * .03); ctx.scale(q, q); ctx.rotate(-.16); ctx.globalAlpha = k; const ink = id === "AN" ? "#5A7C99" : c.c; ctx.strokeStyle = ink; ctx.lineWidth = r * .07; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke(); ctx.lineWidth = r * .025; ctx.beginPath(); ctx.arc(0, 0, r * .88, 0, 7); ctx.stroke(); emoji(s.e, 0, -r * .16, r * .85); text(s.name, 0, r * .42, r * .27, ink, {st: 0}); text(today, 0, r * .67, r * .15, ink, {st: 0}); ctx.restore(); }
    text(`⭐ ${v.stars}`, x, y + h * .375, sz * .045, INK, {st: 0}); drawTalk(false);
  }};
  await p.R(sleep(900)); await p.R(tell(`蓋印章！你完成了${c.n}，拿到 ${v.stars} 顆星。`)); await p.R(sleep(400));
});

// ---------- 主流程 ----------
const intro = () => part(async p => {
  const sc = talkScene({cont: "AS", big: "環遊世界", small: "七大洲，七個印章"});
  await p.R(tell("你好！我是小地球。我們一起坐飛機，環遊世界！")); await p.R(tell("先來試一試：大聲說「出發」！"));
  const r = await speakUp(p, {expect: ["出發"], word: "出發", easy: true, ms: 8000}); if (r.skip) return; sc.o.heard = r.text || ""; boom(W / 2, H * .4, 40); chime(true); await p.R(tell(r.ok ? "聲音很響亮！我們出發！" : "準備好了，我們出發！"));
});
async function main() {
  const my = token, chk = () => { if (my !== token) throw new Halt(); };
  if (!done()) await intro();
  while (true) {
    chk(); const id = await choose(); earned = 0; const s = STOPS[id];
    await fly(id); await greet(id);
    if (s.poses) for (let i = 0; i < 3; i++) await pose(id, s.poses[i], i); else for (let i = 0; i < 4; i++) await animal(id, s.animals[i], i);
    await quiz(id); const note = await diary(id); const was = done(), old = S.v[id];
    S.v[id] = {stars: Math.max(earned, old?.stars || 0), date: Date.now(), note: note || old?.note || ""}; S.at = id; earned = 0; save();
    await stamp(id); if (was < 7 && done() === 7) { sub = {t: "", at: 0}; tell("恭喜你！你走遍了七大洲，完成環遊世界！"); passport(); await gate; }
  }
}

// ---------- 護照（HTML） ----------
document.head.insertAdjacentHTML("beforeend", `<style>
#pass{position:fixed;inset:0;z-index:8;background:rgba(12,28,54,.86);overflow:auto;padding:24px 16px;display:grid;place-items:start center}
#pass .book{background:${PAPER};color:${INK};border-radius:18px;max-width:980px;width:100%;padding:26px clamp(16px,3vw,36px) 28px;border-top:12px solid;border-image:repeating-linear-gradient(115deg,${RED} 0 22px,#fff 22px 34px,${BLUE} 34px 56px,#fff 56px 68px) 12}
#pass h2{margin:0 0 4px;font-size:clamp(26px,4vw,38px)}#pass .n{margin:0 0 18px;color:#5B6780;font-weight:700}
#pass .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,210px),1fr));gap:14px}
#pass .cell{border:2px dashed #CFC4A8;border-radius:14px;padding:14px;text-align:center;min-height:190px;display:flex;flex-direction:column;align-items:center;gap:8px;min-width:0}
#pass .st{width:112px;height:112px;border:5px double var(--k);border-radius:50%;display:grid;place-content:center;color:var(--k);font-weight:900;font-size:15px;line-height:1.25;transform:rotate(-8deg)}#pass .st b{font-size:40px;line-height:1.1;display:block}
#pass .no .st{border:3px dashed #CFC4A8;color:#8C8468;transform:none}#pass .no .st b{filter:grayscale(1);opacity:.45}
#pass .d{font-size:16px;line-height:1.5;margin:0;overflow-wrap:anywhere}#pass .s{font-weight:900}
#pass .row{margin-top:20px;justify-content:flex-start}#pass button{font:900 18px "Noto Sans TC",sans-serif;min-height:48px;padding:10px 24px;border:0;border-radius:40px;background:${INK};color:#fff;cursor:pointer}#pass .q{background:transparent;color:${INK};border:2px solid ${INK}}
#set{display:grid;gap:12px;max-width:680px;width:100%}#set fieldset{border:0;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px;justify-content:center}#set legend{padding:0 0 6px;font-weight:900;font-size:17px;width:100%;text-align:center}
#set label{cursor:pointer;border:2px solid rgba(255,255,255,.35);border-radius:14px;padding:9px 14px;text-align:left;font-weight:900;font-size:17px;flex:0 1 auto;line-height:1.35}#set .m label{flex:1 1 190px}#set small{display:block;font-weight:700;font-size:14px;line-height:1.45;color:#c9d2e0;margin-top:3px}
#set input{position:absolute;opacity:0}#set label:has(:checked){border-color:#ffcc00;background:rgba(255,204,0,.16)}#set label:has(:focus-visible){outline:3px solid #fff;outline-offset:2px}
#start.geo{justify-content:safe center;overflow:auto;padding-top:max(24px,4vh)}#start.geo h1{font-size:clamp(30px,5vw,54px)}#tip{color:#ffd76a;min-height:1.5em;font-weight:900;margin:0}#note{position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:6;background:#fff;color:${INK};font-weight:900;padding:10px 20px;border-radius:30px;font-size:17px}
</style>`);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
function passport() {
  if ($("pass")) return closePass();
  g.state = "pause"; gate ||= new Promise(r => openGate = r);
  const cells = IDS.map(k => { const v = S.v[k], s = STOPS[k], c = CONT[k]; return `<div class="cell ${v ? "" : "no"}" style="--k:${k === "AN" ? "#5A7C99" : k === "AS" ? "#9A7200" : k === "SA" ? "#B8487A" : k === "NA" ? "#B85A12" : c.c}"><div class="st"><b>${s.e}</b>${v ? esc(s.name) : "未到訪"}</div><div class="s">${c.n}${v ? `　⭐ ${v.stars}` : ""}</div>${v?.note ? `<p class="d">「${esc(v.note)}」</p>` : ""}</div>`; }).join("");
  document.body.insertAdjacentHTML("beforeend", `<div id="pass" role="dialog" aria-label="我的護照"><div class="book"><h2>${done() === 7 ? "🏆 環遊世界完成！" : "我的護照"}</h2><p class="n">已到訪 ${done()} / 7 個大洲，共 ${stars()} 顆星</p><div class="grid">${cells}</div><div class="row"><button id="pc">繼續旅程</button><button class="q" id="pr">清除紀錄，重新開始</button></div></div></div>`);
  $("pc").onclick = closePass; $("pc").focus();
  $("pr").onclick = () => { if ($("pr").dataset.y) { S.v = {}; S.at = ""; save(); closePass(); restart(); } else { $("pr").dataset.y = 1; $("pr").textContent = "確定清除全部印章和日記？再按一次"; } };
}
function closePass() { $("pass")?.remove(); g.state = "play"; openGate?.(); gate = openGate = null; }
function restart() { token++; doSkip(); lis = null; fx = []; pops = []; earned = 0; main().catch(e => { if (!(e instanceof Halt)) { console.error(e); throw e; } }); }

// ---------- 啟動 ----------
const ready = boot({
  kind: "pose",
  title: "🌍 環遊世界",
  intro: "張開雙手做機翼，飛到七大洲，扮地標、送動物回家，拿齊七個印章。請站後兩至三米，<b>上半身和雙手</b>都要入鏡。",
  start(gg) { g = gg; ctx = g.ctx; W = g.W; H = g.H; sz = g.sz; if (V.mode === "level") openMic(); restart(); },
  frame(gg, dt) {
    if (W !== g.W || H !== g.H) { W = g.W; H = g.H; sz = g.sz; barPx = 0; }
    if (!barPx || !flat) barPx = $("bar").offsetHeight + 28;
    readBody(); updatePtr(dt); checkRaise(dt); ctx.save(); scene?.draw(dt); ctx.restore();
    for (const e of fx) { e.t += dt; e.vy += sz * 1.3 * dt; e.x += e.vx * dt; e.y += e.vy * dt; ctx.save(); ctx.globalAlpha = clamp((e.l - e.t) * 2, 0, 1); ctx.translate(e.x, e.y); ctx.rotate(e.s * e.t); ctx.fillStyle = e.c; ctx.fillRect(-e.r, -e.r * .6, e.r * 2, e.r * 1.2); ctx.restore(); } fx = fx.filter(e => e.t < e.l);
    pops = pops.filter(q => g.now - q.a < 1300); for (const q of pops) { const a = (g.now - q.a) / 1300; ctx.globalAlpha = 1 - a * a; text(q.t, q.x, q.y - a * sz * .12, sz * q.s * (.6 + .4 * ease(a * 4)), q.c); ctx.globalAlpha = 1; }
    g.hud(`📖 ${done()} / 7`, `⭐ ${stars() + earned}`);
    if (V.notice) { $("note")?.remove(); document.body.insertAdjacentHTML("beforeend", `<div id="note">${esc(V.notice)}</div>`); V.notice = ""; setTimeout(() => $("note")?.remove(), 6000); }
  }
});
{
  document.title = "環遊世界"; $("start").classList.add("geo"); V.lang = S.lang; if (!V.canASR && S.mode === "asr") S.mode = ""; V.mode = S.mode;
  const radio = (name, v, label, note, off) => `<label><input type="radio" name="${name}" value="${v}" ${S[name] === v ? "checked" : ""} ${off ? "disabled" : ""}>${label}${note ? `<small>${note}</small>` : ""}</label>`;
  $("sP").insertAdjacentHTML("afterend", `<div id="set"><fieldset><legend>說哪一種話？</legend>${radio("lang", "yue", "廣東話")}${radio("lang", "cmn", "國語")}</fieldset>
<fieldset class="m"><legend>麥克風（請大人選擇）</legend>${radio("mode", "asr", "🎤 聽懂我說話", V.canASR ? "能判斷答案，並把日記寫進護照。聲音通常會傳送到 Google 或 Apple 辨識。" : "這個瀏覽器不支援，請用 Chrome 或 Safari。", !V.canASR)}${radio("mode", "level", "🔊 只聽音量", "鼓勵大聲說，但不辨識內容。聲音不會離開這部裝置。")}${radio("mode", "off", "🙋 不用麥克風", "說完後，舉高一隻手繼續。")}</fieldset></div><p id="tip" role="status"></p>`);
  $("set").onchange = e => { S[e.target.name] = e.target.value; V.lang = S.lang; V.mode = S.mode; save(); $("tip").textContent = ""; };
  $("err").insertAdjacentHTML("afterend", `<small style="opacity:.6">${VERSION}・地圖資料：Natural Earth</small>`);
  $("start").addEventListener("click", e => {   // 未選麥克風模式不開始
    if (e.target.id !== "go") return;
    if (!V.mode) { e.stopPropagation(); e.preventDefault(); $("tip").textContent = "請先選擇麥克風的使用方式"; return; }
    unlock(); setTimeout(() => { if (window.speechSynthesis?.getVoices().length && !hasVoice(S.lang)) V.notice = `這部裝置沒有${S.lang === "yue" ? "廣東話" : "國語"}聲音，請看字幕`; }, 1500);
  }, true);
  checkOnDevice();
  addEventListener("pointermove", e => { if (e.target.closest?.("#bar,.screen,#pass")) return; ptr.mouse = performance.now(); ptr.mx = e.clientX * devicePixelRatio; ptr.my = e.clientY * devicePixelRatio; });
  addEventListener("keydown", e => { keys[e.key] = true; }); addEventListener("keyup", e => { keys[e.key] = false; });
}
ready.then(gg => {
  g = gg; g.addButton("🔁 重聽", () => { if (sub.t && !lis) say(sub.t); }); g.addButton("⏭ 跳過", () => doSkip()); g.addButton("📖 護照", () => passport());
});
