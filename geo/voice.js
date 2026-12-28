// 語音：旁白（文字轉語音）＋聽小朋友說話
// 三種麥克風模式：
//   asr   聽懂說話內容。用瀏覽器內建的語音辨識，聲音通常會傳送到 Google 或 Apple 辨識；
//         如果裝置已裝有離線語音包，會自動改為在裝置上辨識。
//   level 只聽音量。只在這個頁面量度聲音大小，不辨識內容，也不傳送。
//   off   不用麥克風。說完後舉高一隻手繼續。
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const SAFARI = /^((?!chrome|chromium|android|crios|edg).)*safari/i.test(navigator.userAgent);
const synth = window.speechSynthesis;
const sleep = ms => new Promise(r => setTimeout(r, ms));

export const V = {
  canASR: !!SR, mode: "", lang: "yue",
  level: 0, speaking: false, listening: false,
  notice: "",           // 需要告訴大人的提示（例如麥克風被拒）
};

// ---------- 旁白 ----------
const WANT = {yue: /^(zh|yue)[-_](Hant[-_])?HK|^yue/i, cmn: /^(zh|cmn)[-_](Hant[-_])?TW/i};
let voices = [];
const loadVoices = () => { voices = synth ? synth.getVoices() : []; };
loadVoices(); synth?.addEventListener?.("voiceschanged", loadVoices);

const NICE = /samantha|ava|allison|karen|daniel|thomas|jacques|audrey|kyoko|o-ren|luciana|美佳|mei-?jia|善怡|sin-?ji/i;
const ODD = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph)/i;   // macOS 的趣味聲音，不適合做旁白
const score = v => (/premium|enhanced|siri|優質|增強|高音質/i.test(v.name) ? 3 : 0) + (NICE.test(v.name) || /google/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0) - (ODD.test(v.name) ? 9 : 0);
export function voiceFor(lang, all = voices) {
  const code = v => v.lang.replace("_", "-").toLowerCase(), best = f => all.filter(f).sort((a, b) => score(b) - score(a))[0];
  if (WANT[lang]) return best(v => WANT[lang].test(v.lang)) || best(v => /^(zh|cmn|yue)/i.test(v.lang));
  return best(v => code(v) === lang.toLowerCase()) || best(v => code(v).startsWith(lang.slice(0, 2).toLowerCase())) || best(v => code(v).startsWith("en"));   // 沒有這種語言的聲音，就用英語聲音讀
}
export const hasVoice = lang => !!voices.find(v => WANT[lang].test(v.lang));

let sayId = 0; const keep = new Set();   // keep：避免 Chrome 提早回收，令 onend 不觸發
export function hush() { sayId++; V.speaking = false; keep.clear(); try { synth?.cancel(); } catch (e) {} }
export async function say(text, lang = V.lang, rate = .95) {
  hush(); const my = sayId;
  const parts = text.match(/[^。！？!?]+[。！？!?…]*/g) || [text];   // 逐句讀，避免長句被瀏覽器截斷
  const v = voiceFor(lang);
  V.speaking = true;
  await sleep(60);
  for (const p of parts) {
    if (my !== sayId) return;
    const read = 500 + p.length * 210;
    if (!synth || !v) { await sleep(read); continue; }          // 沒有聲音時，留時間看字幕
    await new Promise(done => {
      const u = new SpeechSynthesisUtterance(p); keep.add(u);
      u.voice = v; u.lang = v.lang; u.rate = rate; u.pitch = 1.08;
      const t = setTimeout(fin, read * 2 + 3000);
      function fin() { clearTimeout(t); keep.delete(u); done(); }
      u.onend = u.onerror = fin; synth.speak(u);
    });
  }
  if (my === sayId) V.speaking = false;
}
// 手機瀏覽器要在按鈕點擊時先發聲一次，之後才可自動讀出
export function unlock() { try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; synth.speak(u); } catch (e) {} }

// ---------- 聽 ----------
const CODE = {yue: SAFARI ? "zh-HK" : "yue-Hant-HK", cmn: SAFARI ? "zh-TW" : "cmn-Hant-TW"};
const norm = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").replace(/[\s，。！？、,.!?'’"「」…~～-]/g, "");
export const hit = (texts, expect) => expect.findIndex(e => texts.some(t => norm(t).includes(norm(e))));

const onDevice = {};   // 已裝有離線語音包的語言
export async function checkOnDevice() {
  if (!SR?.available) return;
  for (const l of [CODE.yue, CODE.cmn, "zh-HK", "zh-TW"]) {
    try { onDevice[l] = await SR.available({langs: [l], processLocally: true}) === "available"; } catch (e) {}
  }
}

let stopNow = null;
export function stopListen() { stopNow?.(); stopNow = null; V.listening = false; }

let netErr = 0;
function asr({expect, lang, ms, onText}) {
  return new Promise(resolve => {
    let done = false, rec = null, best = "", all = [], heard = false, code = CODE[lang] || lang, tried = 0;
    const fin = r => {
      if (done) return; done = true; clearTimeout(timer); V.listening = false;
      try { rec.onend = rec.onresult = rec.onerror = null; rec.abort(); } catch (e) {}
      resolve({ok: false, heard, text: best, hit: -1, ...r});
    };
    const timer = setTimeout(() => fin(), ms);
    stopNow = () => fin({stopped: true});
    const start = () => {
      if (done) return;
      rec = new SR(); rec.lang = code; rec.interimResults = true; rec.maxAlternatives = 5; rec.continuous = false;
      if (onDevice[code]) try { rec.processLocally = true; } catch (e) {}
      rec.onspeechstart = () => { V.level = .8; };
      rec.onresult = e => {
        netErr = 0; V.level = 1; heard = true; all = []; best = "";
        let final = true;
        for (const r of e.results) { best += r[0].transcript; final = final && r.isFinal; for (const a of r) all.push(a.transcript); }
        all.push(best); onText?.(best);
        if (expect) { const h = hit(all, expect); if (h >= 0) return fin({ok: true, hit: h}); }
        if (final) fin({ok: !expect});
      };
      rec.onerror = e => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") {
          V.mode = "off"; V.notice = "麥克風未能使用，已改為舉手繼續"; return fin();
        }
        if (e.error === "language-not-supported") {   // 換另一種語言代碼再試，仍不行就收任何說話
          tried++; code = tried === 1 ? ({[CODE.yue]: "zh-HK", [CODE.cmn]: "zh-TW"}[code] || CODE[V.lang]) : CODE[V.lang];
          if (tried > 2) { V.mode = "level"; V.notice = "這個瀏覽器不支援此語言，已改為只聽音量"; fin(); }
        }
        if (e.error === "network" && ++netErr >= 2) { V.mode = "level"; V.notice = "辨識服務暫時連不上，已改為只聽音量"; fin(); }
      };
      rec.onend = () => { if (done) return; if (heard) fin(expect ? {} : {ok: true}); else setTimeout(start, 200); };
      try { rec.start(); } catch (e) { setTimeout(start, 400); }
    };
    start();
  });
}

let ac, an, buf, stream;
export async function openMic() {
  if (stream?.active) return true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: false}});
    ac ||= new AudioContext(); await ac.resume(); an = ac.createAnalyser(); an.fftSize = 1024; buf = new Float32Array(an.fftSize);
    ac.createMediaStreamSource(stream).connect(an);   // 只接到分析器，不錄音
    return true;
  } catch (e) { V.mode = "off"; V.notice = "麥克風未能使用，已改為舉手繼續"; return false; }
}
export function closeMic() { stream?.getTracks().forEach(t => t.stop()); stream = null; }
const rms = () => { an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; return Math.sqrt(s / buf.length); };

async function loud({ms}) {
  if (!await openMic()) return {ok: false, heard: false, text: "", hit: -1};
  return new Promise(resolve => {
    let floor = 0, n = 0, voiced = 0, quiet = 0; const t0 = performance.now();
    const fin = r => { clearInterval(iv); V.listening = false; resolve({ok: false, heard: false, text: "", hit: -1, ...r}); };
    stopNow = () => fin({stopped: true});
    const iv = setInterval(() => {
      const v = rms(), t = performance.now() - t0;
      if (t < 300) { floor = (floor * n + v) / ++n; return; }
      const thr = Math.min(.06, Math.max(.012, floor * 2.6));
      V.level = Math.min(1, v / (thr * 3));
      if (v > thr) { voiced += 50; quiet = 0; } else quiet += 50;
      if (voiced >= 300 && (quiet >= 600 || voiced > 3500)) return fin({ok: true, heard: true});
      if (t > ms) fin(voiced >= 300 ? {ok: true, heard: true} : {});
    }, 50);
  });
}

// 聽一次。回傳 {ok 說對了／有說話, heard 有聽到聲音, text 聽到的文字, hit 對應 expect 的位置}
export async function listen({expect = null, lang = V.lang, ms = 9000, onText} = {}) {
  stopListen();
  V.listening = true; V.level = 0;
  if (V.mode === "asr" && SR) { closeMic(); const r = await asr({expect, lang, ms, onText}); if (r.ok || r.heard || r.stopped || V.mode === "asr") return r; }
  if (V.mode === "level") return loud({ms});
  return new Promise(res => { stopNow = () => { V.listening = false; res({ok: false, heard: false, text: "", hit: -1, stopped: true}); }; });   // off：等舉手
}
