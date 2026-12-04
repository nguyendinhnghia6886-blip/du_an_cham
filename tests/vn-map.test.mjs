// Kiểm thử bản đồ 63 tỉnh: node tests/vn-map.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
for (const f of ['presets', 'vn-map-data', 'vn-narration', 'vn-map', 'tts-shared', 'tts-manifest']) {
  globalThis.window = globalThis;
  vm.runInThisContext(fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'));
}
const V = globalThis.TouchAudioVnMap, mm = (lon, lat) => V.toMm(V.project([lon, lat]));
const lessons = globalThis.TouchAudioVnNarration;
assert.equal(Object.keys(lessons).length, 65);
const { splitSentences, hashText } = globalThis.TouchAudioTtsShared;
for (const [id, { text, sources }] of Object.entries(lessons)) {
  const sentences = splitSentences(text);
  assert(sentences.length >= 3 && sentences.length <= 5, id);
  assert(sources.length > 0 && sources.every(url => new URL(url).protocol === 'https:'), id);
  for (const sentence of sentences) {
    const hash = hashText(sentence);
    assert.equal(globalThis.TouchAudioTtsManifest[hash], sentence, id);
    assert(fs.statSync(new URL(`../audio/vi/${hash}.mp3`, import.meta.url)).size > 0, id);
  }
}
for (const { id, name } of V.list) {
  const { text } = lessons[id];
  assert(text.startsWith(name.replace('TP.', 'Thành phố').replace(' - ', ' – ')), name);
  assert(text.length > 270, name);
  assert(V.speech().includes(text), name);
}
// Cần Thơ: ranh giới nguồn lệch ~13 km ở trung tâm thành phố nên lấy điểm phía bắc
const CITY = [['Hà Nội', 105.85, 21.03], ['Nghệ An', 105.1, 19.2], ['Lào Cai', 103.95, 22.35], ['Đắk Lắk', 108.05, 12.67], ['TP. Hồ Chí Minh', 106.66, 10.8], ['Cần Thơ', 105.5, 10.2], ['Quảng Ninh', 107.3, 21.25]];
for (const [n, lo, la] of CITY) assert.equal(V.provinceAt(...mm(lo, la))?.name, n);
assert.equal(V.provinceAt(...mm(111, 13)), null);
// Mọi đảo có tên đều nằm trên tờ cả nước, chạm vào thì nhận đúng
for (const p of globalThis.TouchAudioVnData.places) assert.equal(V.poiAt(...mm(p.lon, p.lat))?.name, p.name);
for (const [id, lon, lat] of [['hoang-sa', 112.1, 16.5], ['truong-sa', 114, 9.8]]) {
  const [cx, cy] = mm(lon, lat);
  const region = V.poiAt(cx, cy);
  assert.equal(region.id, id);
  assert.equal(region.description_vi, lessons[id].text);
  // Các điểm giữa đảo, giữa viền và ngay ngoài viền, vượt xa bán kính điểm cũ.
  for (const [i, [x, y]] of region.polygon.entries()) {
    const [nx, ny] = region.polygon[(i + 1) % region.polygon.length];
    const mx = (x + nx) / 2, my = (y + ny) / 2;
    assert.equal(V.poiAt(mx, my)?.id, id);
    assert.equal(V.poiAt((cx + mx) / 2, (cy + my) / 2)?.id, id);
    assert.equal(V.poiAt(mx + (mx - cx) / 20, my + (my - cy) / 20), null);
  }
}
// Toàn bộ đất liền và bờ đảo nằm trong vùng in (không bị cắt)
for (const p of globalThis.TouchAudioVnData.provinces) for (const q of p.shape.match(/-?[\d.]+,-?[\d.]+/g)) {
  const [x, y] = V.toMm(q.split(',').map(Number));
  assert(x > 6 && x < 204 && y > 30.5 && y < 266, `${p.name} bị cắt: ${x}, ${y}`);
}
// Băng qua biên giới nhanh vẫn phát hiện; giữa biển và giữa tỉnh thì không
assert.equal(V.edgeAlong(...mm(104.6, 19.0), ...mm(103.4, 18.9)), 'national');
assert.equal(V.edgeAlong(...mm(111, 13), ...mm(111.2, 13)), null);
const G = globalThis.TouchAudioVnData.gulf[9];
assert.equal(V.edgeAlong(...mm(...G), ...mm(...G)), 'gulf');
// Mọi tỉnh phóng to: nằm trọn trong vùng in, không chạm mã góc, tâm vẫn tra ra đúng tỉnh
let min = Infinity;
for (const { id, name } of V.list) {
  V.setProvince(id);
  const p = V.province, a = V.toMm([p.box[0], p.box[1]]), b = V.toMm([p.box[2], p.box[3]]);
  assert(a[0] >= 11.9 && a[1] >= 41.9 && b[0] <= 198.1 && b[1] <= 260.1, name);
  const [cx, cy] = V.toMm([p.x, p.y]); assert.equal(V.provinceAt(cx, cy)?.name, name);
  assert.equal(V.poiAt(cx, cy)?.description_vi, lessons[id].text);
  min = Math.min(min, Math.max(b[0] - a[0], b[1] - a[1]));
}
const km = id => { V.setProvince(id); const a = mm(105, 21), b = mm(105, 22); return 110.7 / Math.abs(a[1] - b[1]); };
console.log(`km trên mỗi mm: cả nước ${km(null).toFixed(2)}, Hà Nội ${km('VN-HN').toFixed(2)}, Nghệ An ${km('VN-22').toFixed(2)}; cạnh dài nhỏ nhất ${min.toFixed(0)} mm`);
V.setProvince(null);
const names = [];
const fills = new Set();
const archipelagoPaths = [];
let path;
const drawContext = new Proxy({
  fillText(text) { names.push(text); },
  beginPath() { path = {}; },
  fill() {
    fills.add(this.fillStyle);
    if (this.fillStyle === '#c8e6e4') archipelagoPaths.push(path);
  },
  setLineDash(dash) { this.dash = dash; },
  stroke() { path.dash = this.dash; }
}, { get: (obj, key) => obj[key] ?? (() => {}) });
globalThis.document = { createElement: () => ({ getContext: () => drawContext }) };
V.drawTo(drawContext, 1680, 2376);
assert(names.includes('Quần đảo Hoàng Sa') && names.includes('Quần đảo Trường Sa'));
assert(!names.includes('Hà Nội') && !names.includes('An'));
assert.equal(archipelagoPaths.length, 2);
for (const path of archipelagoPaths) assert.deepEqual(Array.from(path.dash), [2, 1.2]);
for (const color of ['#cbd7e2', '#d5dfe7', '#c6d3df', '#d8e1e8']) assert(fills.has(color));

const t = performance.now(); for (let i = 0; i < 200; i++) { V.edgeAlong(60, 60, 62, 61); V.poiAt(60 + i / 10, 60); }
console.log(`tra cứu ${((performance.now() - t) / 200).toFixed(2)} ms mỗi khung`);
console.log('TẤT CẢ ĐẠT');
