// Synthesizes the Paisa brag soundtrack: 20s, 120 BPM, F major (Fâ€“Amâ€“Dmâ€“C). Writes music.wav.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SR = 44100, DUR = 20, N = SR * DUR, BEAT = 0.5;
const L = new Float32Array(N), R = new Float32Array(N);
const duck = new Float32Array(N).fill(1); // sidechain gain for pad + bass
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
let seed = 1234567;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
const lpA = (fc) => 1 - Math.exp((-2 * Math.PI * fc) / SR);
const S = (t) => Math.round(t * SR);

function addMono(buf, i, v) { if (i >= 0 && i < N) buf[i] += v; }
const STEMS = !!process.env.STEMS;
const FXL = new Float32Array(N), FXR = new Float32Array(N);
let OL = L, OR = R;
function put(i, v, pan = 0) { addMono(OL, i, v * (1 - pan) ); addMono(OR, i, v * (1 + pan)); }

// chords per 2s bar
const chords = [
  [53, 57, 60], [52, 57, 60], [53, 57, 62], [52, 55, 60],
  [53, 57, 60], [52, 57, 60], [53, 57, 62], [52, 55, 60],
  [53, 58, 62], [53, 57, 60],
];
const roots = [41, 45, 38, 36, 41, 45, 38, 36, 34, 41];
const barAt = (t) => Math.min(9, Math.floor(t / 2));

// ---- kick (and duck envelope) ----
function kick(t0, vol = 0.55) {
  const s0 = S(t0); let ph = 0;
  for (let i = 0; i < SR * 0.45; i++) {
    const t = i / SR, f = 45 + 85 * Math.exp(-t / 0.03);
    ph += (2 * Math.PI * f) / SR;
    put(s0 + i, Math.sin(ph) * Math.exp(-t / 0.16) * vol);
  }
  for (let i = 0; i < SR * 0.4; i++) { const k = s0 + i; if (k < N) duck[k] = Math.min(duck[k], 1 - 0.55 * Math.exp(-i / SR / 0.09)); }
}
// ---- noise hits ----
function noiseHit(t0, dec, vol, hp = 0.0, lp = 1, pan = 0, len = 0.3) {
  const s0 = S(t0); let lo = 0, y = 0; const a = lp;
  for (let i = 0; i < SR * len; i++) {
    const n = rnd(); lo += hp * (n - lo); const x = n - lo; y += a * (x - y);
    put(s0 + i, y * Math.exp(-(i / SR) / dec) * vol, pan);
  }
}
// ---- tonal blip / bell ----
function bell(t0, midi, vol, dec = 0.25, pan = 0) {
  const f = mtof(midi), s0 = S(t0);
  for (let i = 0; i < SR * dec * 5; i++) {
    const t = i / SR, e = Math.exp(-t / dec) * Math.min(1, t / 0.003);
    put(s0 + i, (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * 3 * f * t) * Math.exp(-t / (dec * 0.4))) * e * vol, pan);
  }
}

// ---- pad (sustained chords) ----
const pad = new Float32Array(N);
{
  const a = lpA(1100); const ys = [0, 0, 0];
  const phases = new Float64Array(6);
  for (let i = 0; i < N; i++) {
    const t = i / SR, b = barAt(t), ch = chords[b];
    let v = 0;
    for (let k = 0; k < 3; k++) {
      for (let d = 0; d < 2; d++) {
        const f = mtof(ch[k]) * (d ? 1.004 : 0.996);
        phases[k * 2 + d] = (phases[k * 2 + d] + f / SR) % 1;
        v += (phases[k * 2 + d] * 2 - 1) * 0.5;
      }
      ys[k] += a * (v - ys[k]); v = 0;
    }
    const sum = ys[0] + ys[1] + ys[2];
    const level = t < 2.5 ? 0.1 : t < 17 ? 0.05 : 0.08;
    const fadeIn = Math.min(1, t / 0.4);
    pad[i] = sum * level * fadeIn;
  }
}
// ---- bass: 8ths 2.5â€“17 ----
const bass = new Float32Array(N);
{
  const a = lpA(380); let y = 0, ph = 0;
  for (let i = S(2.5); i < S(17); i++) {
    const t = i / SR, step = Math.floor(t / 0.25), local = t - step * 0.25;
    const f = mtof(roots[barAt(t)]);
    ph = (ph + f / SR) % 1;
    const env = local < 0.2 ? Math.min(1, local / 0.005) : Math.max(0, 1 - (local - 0.2) / 0.03);
    y += a * ((ph * 2 - 1) - y);
    bass[i] = y * env * 0.32;
  }
}
// ---- pluck arp: 8ths 0â€“17 with ping-pong delay ----
const arpL = new Float32Array(N), arpR = new Float32Array(N);
{
  const pattern = [0, 1, 2, 4, 2, 1, 0, 3];
  for (let n = 0; n * 0.25 < 17; n++) {
    const t0 = n * 0.25, ch = chords[barAt(t0)];
    const tones = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[0] + 24, ch[1] + 24];
    const f = mtof(tones[pattern[n % 8]]), s0 = S(t0);
    const vol = (t0 < 2.5 ? 0.145 : 0.085) * (n % 2 ? 0.75 : 1);
    for (let i = 0; i < SR * 0.6; i++) {
      const t = i / SR, e = Math.exp(-t / 0.13) * Math.min(1, t / 0.002);
      const v = (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t / 0.05)) * e * vol;
      if (s0 + i < N) { arpL[s0 + i] += v; arpR[s0 + i] += v; }
    }
  }
  // ping-pong dotted-8th delay
  const D = S(0.375);
  for (let i = D; i < N; i++) { arpR[i] += arpL[i - D] * 0.28; arpL[i] += arpR[i - D] * 0.22; }
}

// ---- drums ----
for (let t = 2.5; t < 17 - 1e-9; t += BEAT) kick(t);
for (let t = 3.5; t < 17 - 1e-9; t += 2 * BEAT) noiseHit(t, 0.09, 0.16, 0.25, 0.6, 0, 0.25);
for (let t = 2.75; t < 17; t += BEAT) noiseHit(t, 0.025, 0.06, 0.85, 1, 0.25, 0.08);

// ---- sfx ----
if (STEMS) { OL = FXL; OR = FXR; }
// whooshes into each cut
for (const c of STEMS ? [2.5, 5.0, 9.0, 13.0, 15.0, 17.0] : [2.5, 5.0, 9.0, 13.0, 17.0]) {
  const s0 = S(c - 0.5); let lo = 0, y = 0;
  for (let i = 0; i < SR * 0.65; i++) {
    const t = i / SR, p = Math.min(1, t / 0.5);
    const env = t < 0.5 ? p * p : Math.exp(-(t - 0.5) / 0.05);
    const n = rnd(); lo += 0.3 * (n - lo); y += lpA(600 + 5000 * p) * ((n - lo) - y);
    put(s0 + i, y * env * 0.11, Math.sin(t * 6) * 0.3);
  }
}
bell(0.5, 84, 0.09, 0.3, -0.1);  // SMS ping: C6, F6
bell(0.62, 89, 0.08, 0.35, 0.1);
bell(3.5, 81, 0.05, 0.2);        // toast highlight
[[5.75, 84], [6.25, 81], [6.75, 84], [7.25, 89], [7.5, 88]].forEach(([t, m]) => bell(t, m, 0.055, 0.06));
bell(8.0, 89, 0.06, 0.15); bell(8.06, 96, 0.04, 0.15); // logged pop
// outro hit
kick(17.0, 0.7);
noiseHit(17.0, 1.1, 0.05, 0.7, 0.5, 0, 2.5);
[53, 57, 60, 65, 69, 72].forEach((m, k) => bell(17.0 + k * 0.02, m, 0.045, 0.9, (k - 2.5) * 0.08));

// ---- vertical + voiceover mix ----
if (STEMS) {
  const { readFileSync } = await import("node:fs");
  const VO_AT = [0.05, 2.7, 5.3, 9.25, 13.1, 15.55, 17.55];
  const vo = new Float32Array(N), spans = [];
  VO_AT.forEach((at, k) => {
    const b = readFileSync(fileURLToPath(new URL(`./vo/l${k}-44k.wav`, import.meta.url)));
    let p = 12; while (b.toString("ascii", p, p + 4) !== "data") p += 8 + b.readUInt32LE(p + 4);
    const n = b.readUInt32LE(p + 4) / 2, s0 = S(at);
    for (let i = 0; i < n; i++) if (s0 + i < N) vo[s0 + i] += b.readInt16LE(p + 8 + i * 2) / 32768;
    spans.push([at, at + n / SR]);
  });
  // music ducks to 0.15 while a line plays, with short ramps
  const DUCK = 0.15, RA = 0.12, RR = 0.3;
  let peak2 = 0; const outL = new Float32Array(N), outR = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = i / SR; let d = 0;
    for (const [a, b] of spans) d = Math.max(d, clampv((t - (a - RA)) / RA) * clampv(((b + RR) - t) / RR));
    const mg = 1 - (1 - DUCK) * d;
    const fade = t > 19.0 ? Math.max(0, 1 - (t - 19.0) / 1.0) : 1;
    const bed = (pad[i] + bass[i]) * duck[i];
    const mL = (L[i] + bed + arpL[i]) * fade * mg * 0.62, mR = (R[i] + bed + arpR[i]) * fade * mg * 0.62;
    let l = mL + FXL[i] * 0.55 * fade + vo[i] * 1.0, r = mR + FXR[i] * 0.55 * fade + vo[i] * 1.0;
    l = Math.tanh(l * 1.1) / Math.tanh(1.1); r = Math.tanh(r * 1.1) / Math.tanh(1.1);
    outL[i] = l; outR[i] = r; peak2 = Math.max(peak2, Math.abs(l), Math.abs(r));
  }
  for (let i = 0; i < N; i++) { L[i] = outL[i]; R[i] = outR[i]; }
  var OUTNAME = "audio-v.wav", PEAKV = peak2;
}
function clampv(x) { return Math.min(1, Math.max(0, x)); }
// ---- mix ----
if (!STEMS) {
var peak = 0;
for (let i = 0; i < N; i++) {
  const t = i / SR, fade = t > 19.0 ? Math.max(0, 1 - (t - 19.0) / 1.0) : 1;
  const bed = (pad[i] + bass[i]) * duck[i];
  let l = (L[i] + bed + arpL[i]) * fade, r = (R[i] + bed + arpR[i]) * fade;
  l = Math.tanh(l * 1.2) / Math.tanh(1.2); r = Math.tanh(r * 1.2) / Math.tanh(1.2);
  L[i] = l; R[i] = r; peak = Math.max(peak, Math.abs(l), Math.abs(r));
}
}
const g = STEMS ? 0.89 / PEAKV : 0.66 / peak;
const buf = Buffer.alloc(44 + N * 4);
buf.write("RIFF", 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write("WAVE", 8);
buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
buf.write("data", 36); buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * g)) * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * g)) * 32767), 46 + i * 4);
}
const outName = STEMS ? OUTNAME : "music.wav";
writeFileSync(fileURLToPath(new URL("./" + outName, import.meta.url)), buf);
console.log(outName, "written");
