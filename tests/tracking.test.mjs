// Kiểm thử nhận mã góc, homography và đầu ngón trên ảnh tổng hợp: node tests/tracking.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
for (const f of ['homography', 'marker-detector', 'finger-detector'])
  vm.runInThisContext(fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'));
const HG = globalThis.TouchAudioHomography, MK = globalThis.TouchAudioMarkers, FG = globalThis.TouchAudioFinger;
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.283185 * rnd());
export const A4 = [{ x: 0, y: 0 }, { x: 210, y: 0 }, { x: 210, y: 297 }, { x: 0, y: 297 }];

// Ngón tay màu: hình con nhộng, đầu ngón (điểm chạm cách mép 4 mm) ở `tip`, thân chạy xuống dưới
function paper(x, y, sheet, tip, color) {
  if (tip) {
    const t = Math.max(0, Math.min(18, y - tip.y));
    if (Math.hypot(x - tip.x, y - tip.y - t) < 7 && y > tip.y - 4) {
      return color;
    }
  }
  if (x < 0 || y < 0 || x > 210 || y > 297) return [95, 75, 60];
  for (let c = 0; c < 4; c++) {
    const [ox, oy] = MK.ORIGINS_MM[c], k = MK.SIZE_MM / MK.CELLS;
    const cx = Math.floor((x - ox) / k), cy = Math.floor((y - oy) / k);
    if (cx >= 0 && cy >= 0 && cx < 7 && cy < 7) return MK.isBlackCell(sheet * 4 + c, cx, cy) ? [25, 25, 25] : [240, 240, 238];
  }
  if (x > 35 && x < 175 && y > 35 && y < 262) { // nền bản đồ nhiều chi tiết
    const n = Math.sin(x * 0.21 + y * 0.1) + Math.sin(y * 0.17 - x * 0.06);
    return n > 0.8 ? [155, 115, 70] : n > 0 ? [215, 185, 130] : Math.abs(n) < 0.05 ? [30, 30, 30] : [175, 208, 152];
  }
  return [240, 240, 238];
}
export function render(quad, { w = 1280, h = 720, sheet = 1, tip = null, color = [40, 90, 220], noise = 6, hide = -1 } = {}) {
  const inv = HG.find(quad, A4), d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = [0, 0, 0];
      for (const oy of [0.25, 0.75]) for (const ox of [0.25, 0.75]) {
        const p = HG.apply(inv, x + ox, y + oy);
        let c = paper(p.x, p.y, sheet, tip, color);
        if (hide >= 0) { const [a, b] = MK.ORIGINS_MM[hide]; if (p.x > a - 3 && p.x < a + 10 && p.y > b - 3 && p.y < b + 22) c = [200, 150, 120]; }
        s = s.map((v, i) => v + c[i] / 4);
      }
      const light = 0.65 + 0.4 * (x / w), i = (y * w + x) * 4; // ánh sáng không đều
      for (let k = 0; k < 3; k++) d[i + k] = s[k] * light + gauss() * noise;
      d[i + 3] = 255;
    }
  return d;
}
const q = (...a) => a.map(([x, y]) => ({ x, y }));
export const VIEWS = {
  'thẳng': q([395, 20], [885, 20], [885, 700], [395, 700]),
  'nghiêng': q([470, 40], [850, 60], [980, 690], [320, 650]),
  'xoay 90': q([1180, 40], [1180, 690], [110, 680], [130, 50]),
  'xoay 180': q([880, 690], [390, 700], [400, 25], [890, 20])
};
const inMm = (toMm, quad, x, y) => { const p = HG.apply(HG.find(A4, quad), x, y); return HG.apply(toMm, p.x, p.y); };

// 1. Homography giải đúng ma trận đã biết
{ const H = [1.2, 0.1, 30, -0.2, 0.9, 12, 0.0006, 0.0004, 1];
  const s = q([0, 0], [210, 0], [210, 297], [0, 297], [90, 140]), d = s.map(p => HG.apply(H, p.x, p.y));
  assert(HG.rms(HG.find(s, d), s, d) < 1e-6);
  assert.equal(HG.find(q([0, 0], [1, 1], [2, 2], [3, 3]), A4), null); }
// 2. Màu đỏ vòng qua 0/180
{ const f = { hueCenter: 0, hueWidth: 10, satMin: 120, valMin: 80 };
  assert(FG.matches(220, 30, 45, f) && FG.matches(220, 45, 30, f) && !FG.matches(40, 200, 40, f) && !FG.matches(40, 90, 220, f)); }

const BLUE = { hueCenter: 112, hueWidth: 14, satMin: 130, valMin: 70, tipInsetMm: 4 };
const RED = { hueCenter: 0, hueWidth: 8, satMin: 170, valMin: 70, tipInsetMm: 4 };
let naiveMax = 0;
for (const [name, quad] of Object.entries(VIEWS)) {
  let worst = 0, worstTip = 0;
  for (const tip of [{ x: 60, y: 80 }, { x: 105, y: 150 }, { x: 150, y: 215 }]) {
    const img = render(quad, { tip });
    const m = MK.detect(img, 1280, 720), s = MK.solveSheet(m);
    assert(s && s.sheet === 1 && s.count === 4, `${name}: tìm được ${m.map(v => v.id)}`);
    for (let x = 5; x <= 205; x += 40) for (let y = 5; y <= 292; y += 41) {
      const p = inMm(s.toMm, quad, x, y); worst = Math.max(worst, Math.hypot(p.x - x, p.y - y));
      const im = HG.apply(HG.find(A4, quad), x, y); // công thức cũ: nội suy theo C1, C2, C3
      naiveMax = name === 'nghiêng' ? Math.max(naiveMax, Math.hypot((im.x - quad[0].x) / (quad[1].x - quad[0].x) * 210 - x, (im.y - quad[0].y) / (quad[3].y - quad[0].y) * 297 - y)) : naiveMax;
    }
    const f = FG.find(img, 1280, 720, BLUE, s.toMm);
    assert(f, `${name}: mất ngón`);
    worstTip = Math.max(worstTip, Math.hypot(f.x - tip.x, f.y - tip.y));
  }
  console.log(`${name.padEnd(9)} sai số tờ giấy ${worst.toFixed(2)} mm | đầu ngón ${worstTip.toFixed(2)} mm`);
  assert(worst < 0.8 && worstTip < 1.5, name);
}
console.log(`công thức cũ khi nghiêng: lệch tới ${naiveMax.toFixed(0)} mm`);
// 3. Tay che một mã vẫn chạy; che hai mã thì từ chối
for (let hide = 0; hide < 4; hide++) {
  const s = MK.solveSheet(MK.detect(render(VIEWS['nghiêng'], { hide }), 1280, 720));
  assert(s && s.count === 3);
  let e = 0; for (const p of A4) { const r = inMm(s.toMm, VIEWS['nghiêng'], p.x, p.y); e = Math.max(e, Math.hypot(r.x - p.x, r.y - p.y)); }
  console.log(`che mã ${hide}: góc lệch tối đa ${e.toFixed(2)} mm`); assert(e < 2.5);
}
{ const m = MK.detect(render(VIEWS['thẳng']), 1280, 720); assert.equal(MK.solveSheet(m.slice(0, 2)), null); }
// 4. Phân biệt cả 8 tờ
for (let sheet = 0; sheet < 8; sheet++) assert.equal(MK.solveSheet(MK.detect(render(VIEWS['nghiêng'], { sheet }), 1280, 720)).sheet, sheet);
// 4b. Mọi cặp mã (kể cả xoay) khác nhau >= 6 bit; tờ tỉnh đọc đúng số
{ const rot = c => { let o = 0; for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if ((c >> (y * 5 + x)) & 1) o |= 1 << (x * 5 + 4 - y); return o; };
  const pc = n => { let k = 0; while (n) { n &= n - 1; k++; } return k; };
  const C = MK.CODES, R = C.map(c => { const r = [c]; for (let i = 0; i < 3; i++) r.push(rot(r[i])); return r; });
  let m = 25; for (let i = 0; i < C.length; i++) for (let j = i; j < C.length; j++) for (let k = i === j ? 1 : 0; k < 4; k++) m = Math.min(m, pc(R[i][k] ^ C[j]));
  assert.equal(C.length, 284); assert(m >= 6, `khoảng cách ${m}`);
  for (let sheet = 8; sheet < 71; sheet += 3) assert.equal(MK.solveSheet(MK.detect(render(VIEWS['nghiêng'], { sheet }), 1280, 720))?.sheet, sheet); }
// 5. Ngón màu đỏ
{ const tip = { x: 100, y: 120 }, img = render(VIEWS['nghiêng'], { tip, color: [215, 25, 40] });
  const f = FG.find(img, 1280, 720, RED, MK.solveSheet(MK.detect(img, 1280, 720)).toMm);
  console.log('ngón đỏ lệch', Math.hypot(f.x - tip.x, f.y - tip.y).toFixed(2), 'mm'); assert(Math.hypot(f.x - tip.x, f.y - tip.y) < 1.5); }
// Tờ 63 tỉnh nghiêng: tọa độ ngón tay đã hiệu chuẩn đi vào cả hai vùng và ra biển.
{
  const app = vm.createContext({ window: {} });
  for (const file of ['presets', 'vn-map-data', 'vn-narration', 'vn-map']) {
    vm.runInContext(fs.readFileSync(new URL(`../js/${file}.js`, import.meta.url), 'utf8'), app);
  }
  const V = app.window.TouchAudioVnMap;
  for (const [x, y, expected] of [[132, 134, 'hoang-sa'], [151, 238, 'truong-sa'], [155, 170, null]]) {
    const frame = render(VIEWS['nghiêng'], { sheet: 4, tip: { x, y } });
    const solved = MK.solveSheet(MK.detect(frame, 1280, 720));
    assert.equal(solved?.sheet, 4);
    const tip = FG.find(frame, 1280, 720, BLUE, solved.toMm);
    assert(tip && Math.hypot(tip.x - x, tip.y - y) < 1.5);
    assert.equal(V.poiAt(tip.x, tip.y)?.id ?? null, expected);
  }
}
// 6. Ảnh nhiễu không sinh mã giả
{ let fake = 0; for (let k = 0; k < 10; k++) { const d = new Uint8ClampedArray(640 * 360 * 4); for (let y = 0; y < 360; y++) for (let x = 0; x < 640; x++) { const v = ((Math.imul((x >> 3) * 73856093 ^ (y >> 3) * 19349663 ^ k * 83492791, 2654435761) >>> 24) & 1) * 255, i = (y * 640 + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } fake += MK.detect(d, 640, 360).length; } assert.equal(fake, 0); }
{ const img = render(VIEWS['nghiêng']), t = performance.now(); for (let i = 0; i < 10; i++) MK.detect(img, 1280, 720); const a = performance.now(); for (let i = 0; i < 10; i++) FG.find(img, 1280, 720, BLUE, [1, 0, 0, 0, 1, 0, 0, 0, 1]); console.log(`thời gian: mã ${((a - t) / 10).toFixed(0)} ms, ngón ${((performance.now() - a) / 10).toFixed(0)} ms mỗi khung 1280x720`); }
console.log('TẤT CẢ ĐẠT');
