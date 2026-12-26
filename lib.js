// 共用：鏡頭、AI 模型、畫面掣、聲音
import {FilesetResolver, PoseLandmarker, HandLandmarker, FaceLandmarker} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

const M = "https://storage.googleapis.com/mediapipe-models/";
const KINDS = {
  pose: [PoseLandmarker, M + "pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task", {numPoses: 1}],
  hand: [HandLandmarker, M + "hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task", {numHands: 2}],
  face: [FaceLandmarker, M + "face_landmarker/face_landmarker/float16/1/face_landmarker.task", {numFaces: 1, outputFaceBlendshapes: true}]
};

const CSS = `*{box-sizing:border-box}
html,body{margin:0;height:100%;background:#111;color:#fff;font-family:"Noto Sans TC",system-ui,sans-serif;overflow:hidden}
canvas{position:fixed;inset:0;width:100vw;height:100vh;display:block}video{display:none}
#hud{position:fixed;top:0;left:0;right:0;display:flex;justify-content:space-between;gap:8px;padding:12px 16px;font-weight:900;font-size:clamp(16px,3.4vw,26px);text-shadow:0 2px 6px #000;pointer-events:none}
.pill{background:rgba(0,0,0,.45);border-radius:40px;padding:6px 16px}
#msg{position:fixed;left:0;right:0;top:40%;text-align:center;font-weight:900;font-size:clamp(34px,7vw,88px);text-shadow:0 4px 14px #000;pointer-events:none;padding:0 12px}
.screen{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:rgba(10,12,20,.86);text-align:center;padding:24px;z-index:5}
.screen h1{font-size:clamp(34px,7vw,76px);margin:0;line-height:1.1}
.screen p{font-size:clamp(16px,2.4vw,20px);max-width:640px;margin:0;line-height:1.6;color:#dfe3ea}
.screen button,.b2{font:900 24px "Noto Sans TC",sans-serif;padding:14px 40px;border:0;border-radius:60px;background:#ffcc00;color:#222;cursor:pointer;text-decoration:none}
.screen button:disabled{opacity:.5;cursor:wait}.b2{background:#fff}
.row{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
#err{color:#ff8a8a}
#bar{position:fixed;bottom:max(12px,env(safe-area-inset-bottom));left:0;right:0;display:flex;justify-content:center;gap:8px;flex-wrap:wrap;z-index:4;padding:0 8px}
.b{min-height:44px;font:700 16px "Noto Sans TC",sans-serif;color:#fff;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.35);border-radius:40px;padding:10px 18px;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
.b.on{background:#ffcc00;color:#222}
.hidden{display:none!important}`;

export const $ = id => document.getElementById(id);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const avgP = a => ({x: a.reduce((s, p) => s + p.x, 0) / a.length, y: a.reduce((s, p) => s + p.y, 0) / a.length});
export function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

export async function boot(cfg) {
  document.head.insertAdjacentHTML("beforeend", `<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@700;900&display=swap" rel="stylesheet"><style>${CSS}</style>`);
  document.body.insertAdjacentHTML("beforeend", `<video id="v" playsinline muted></video><canvas id="c"></canvas>
<div id="hud" class="hidden"><span class="pill" id="hudL"></span><span class="pill" id="hudR"></span></div><div id="msg"></div>
<div id="bar" class="hidden"><a class="b" href="./">🏠 主頁</a><button class="b" id="skel">骨架</button></div>
<div id="start" class="screen"><h1 id="sT"></h1><p id="sP"></p><button id="go" disabled>載入中…</button><a class="b" href="./">返回主頁</a><p id="err"></p></div>
<div id="end" class="screen hidden"><h1 id="endT"></h1><p id="endP"></p><div class="row"><button id="again">再玩一次</button><a class="b2" href="./">返回主頁</a></div></div>`);
  $("sT").textContent = cfg.title; $("sP").innerHTML = cfg.intro;
  document.title = cfg.title.replace(/^\S+\s/, "");

  const cv = $("c"), ctx = cv.getContext("2d"), video = $("v");
  const g = {ctx, W: 0, H: 0, sz: 0, dpr: 1, now: 0, res: null, debug: false, state: "idle"};
  const resize = () => { g.dpr = devicePixelRatio || 1; g.W = cv.width = innerWidth * g.dpr; g.H = cv.height = innerHeight * g.dpr; g.sz = Math.min(g.W, g.H); };
  addEventListener("resize", resize); resize();

  let vs = 1, ox = 0, oy = 0, msgUntil = 0, ac = null;
  g.pt = p => ({x: g.W - (ox + p.x * video.videoWidth * vs), y: oy + p.y * video.videoHeight * vs, v: p.visibility ?? 1});
  g.say = (t, ms = 900) => { $("msg").textContent = t; msgUntil = g.now + ms; };
  g.hud = (l, r = "") => { $("hudL").textContent = l; $("hudR").textContent = r; $("hudR").style.display = r ? "" : "none"; };
  g.beep = (f, dur = .12, type = "square", vol = .12, slide = 0) => {
    if (!ac) return; const o = ac.createOscillator(), gn = ac.createGain(), t = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(gn).connect(ac.destination); o.start(t); o.stop(t + dur);
  };
  g.noise = (dur = .12, vol = .5) => {
    if (!ac) return; const n = Math.floor(ac.sampleRate * dur), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 4);
    const s = ac.createBufferSource(), gn = ac.createGain(); gn.gain.value = vol; s.buffer = b; s.connect(gn).connect(ac.destination); s.start();
  };
  g.audio = () => ac;
  g.emoji = (ch, x, y, size, rot = 0) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(ch, 0, 0); ctx.restore();
  };
  g.text = (t, x, y, size, color = "#fff") => {
    ctx.save(); ctx.font = `900 ${size}px "Noto Sans TC",sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = size * .14; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.strokeText(t, x, y); ctx.fillStyle = color; ctx.fillText(t, x, y); ctx.restore();
  };
  g.end = (title, text) => {
    g.state = "end"; $("endT").textContent = title; $("endP").textContent = text; $("end").classList.remove("hidden");
  };
  g.restart = () => { $("end").classList.add("hidden"); g.state = "play"; cfg.start(g); };
  $("again").onclick = g.restart;
  g.addButton = (label, fn) => { const b = document.createElement("button"); b.className = "b"; b.textContent = label; b.onclick = fn; $("bar").appendChild(b); return b; };
  $("skel").onclick = () => { g.debug = !g.debug; $("skel").classList.toggle("on", g.debug); };
  addEventListener("keydown", e => { if (e.key === "d" || e.key === "D") $("skel").click(); });

  // 手部資料：21 點轉成畫面座標，並判斷哪些手指伸直
  g.hands = () => {
    const r = g.res; if (!r || !r.landmarks) return [];
    return r.landmarks.map((l, i) => {
      const p = l.map(g.pt), w = p[0];
      const ext = [[8, 6], [12, 10], [16, 14], [20, 18]].map(([t, j]) => dist(p[t], w) > dist(p[j], w) * 1.12);
      return {p, ext, n: ext.filter(Boolean).length, palm: avgP([p[0], p[5], p[9], p[13], p[17]]), tip: p[8],
        side: r.handedness?.[i]?.[0]?.categoryName || String(i), size: dist(p[0], p[9])};
    });
  };

  let model = null;
  try {
    const files = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
    const [C, url, extra] = KINDS[cfg.kind];
    const mk = d => C.createFromOptions(files, {baseOptions: {modelAssetPath: url, delegate: d}, runningMode: "VIDEO", ...extra});
    try { model = await mk("GPU"); } catch (e) { model = await mk("CPU"); }
    $("go").disabled = false; $("go").textContent = "開始";
  } catch (e) { $("err").textContent = "模型載入失敗：" + e.message; }

  const pairs = cfg.kind === "pose" ? [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]]
    : cfg.kind === "hand" ? [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]] : [];
  function drawDebug() {
    const sets = g.res?.landmarks || g.res?.faceLandmarks || [];
    ctx.strokeStyle = "#0f0"; ctx.fillStyle = "#0f0"; ctx.lineWidth = 3 * g.dpr;
    for (const s of sets) {
      const p = s.map(g.pt);
      for (const [a, b] of pairs) { ctx.beginPath(); ctx.moveTo(p[a].x, p[a].y); ctx.lineTo(p[b].x, p[b].y); ctx.stroke(); }
      if (!pairs.length) for (const q of p) ctx.fillRect(q.x - 1, q.y - 1, 2 * g.dpr, 2 * g.dpr);
    }
  }

  let last = 0, lastVT = -1;
  function loop() {
    g.now = performance.now(); const dt = Math.min(.05, (g.now - last) / 1000); last = g.now;
    if (video.readyState >= 2) {
      const vw = video.videoWidth, vh = video.videoHeight;
      vs = Math.max(g.W / vw, g.H / vh); ox = (g.W - vw * vs) / 2; oy = (g.H - vh * vs) / 2;
      if (video.currentTime !== lastVT) { lastVT = video.currentTime; try { g.res = model.detectForVideo(video, g.now); } catch (e) {} }
      ctx.save(); ctx.translate(g.W, 0); ctx.scale(-1, 1); ctx.drawImage(video, ox, oy, vw * vs, vh * vs); ctx.restore();
    }
    if (g.state === "play") cfg.frame(g, dt);
    if (g.debug) drawDebug();
    if (g.now > msgUntil) $("msg").textContent = "";
    requestAnimationFrame(loop);
  }

  $("go").onclick = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({video: {facingMode: "user", width: {ideal: 1280}, height: {ideal: 720}}, audio: false});
      video.srcObject = s; await video.play();
    } catch (e) { $("err").textContent = "無法開啟鏡頭：" + e.message + "（請允許瀏覽器使用鏡頭）"; return; }
    try { ac = new AudioContext(); } catch (e) {}
    $("start").classList.add("hidden"); $("hud").classList.remove("hidden"); $("bar").classList.remove("hidden");
    g.now = last = performance.now(); g.state = "play"; cfg.start(g); requestAnimationFrame(loop);
  };
  return g;
}
