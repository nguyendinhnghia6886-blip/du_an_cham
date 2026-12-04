import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const labels = [];
const regions = new Map();
const fills = new Set();
let polygon = null;
let origin = [0, 0];
const savedOrigins = [];
const ctx = new Proxy({
  save() { savedOrigins.push(origin); },
  restore() { origin = savedOrigins.pop(); },
  translate(x, y) { origin = [origin[0] + x, origin[1] + y]; },
  beginPath() { polygon = {}; },
  fill() {
    fills.add(this.fillStyle);
    if (['#79b9a3', '#e9b671'].includes(this.fillStyle)) regions.set(this.fillStyle, polygon);
  },
  stroke() {
    assert.notEqual(this.strokeStyle, '#526d7c', 'Nhãn tỉnh không dùng đường dẫn');
    polygon.stroked = true;
  },
  fillText(name, x, y) { labels.push({ name, x: x + origin[0], y: y + origin[1], align: this.textAlign }); },
}, { get: (obj, key) => obj[key] ?? (() => {}) });
const app = vm.createContext({ window: {}, TextEncoder, document: { createElement: () => ({
  getContext: () => ctx
}) } });
for (const file of ['presets', 'vn-map-data', 'vn34-map-data', 'vn-narration',
  'vn34-narration', 'vn-map', 'tts-shared', 'tts-manifest']) {
  vm.runInContext(fs.readFileSync(new URL(`../js/${file}.js`, import.meta.url), 'utf8'), app);
}
const {
  TouchAudioVnMap: map, TouchAudioVnData: { provinces: old }, TouchAudioVn34Data: provinces,
  TouchAudioVn34Narration: narration, TouchAudioTtsShared: tts, TouchAudioTtsManifest: manifest
} = app.window;
const seam = [57.9795, 49.792];
assert.equal(map.edgeAlong(...seam, ...seam), 'province');
map.setProvince('VN-03');
assert.equal(map.province.id, 'VN-03');
const oldSheet = map.sheetOf('VN-03');
map.selectEdition('vn34');
assert.equal(map.province, null);
assert.equal(map.provinceOfSheet(oldSheet), 'VN-03');
assert.equal(map.edgeAlong(...seam, ...seam), null);
for (const x of [57.7, 58.3]) assert.equal(map.poiAt(x, seam[1])?.id, 'VN34-08');
assert.equal(map.nearestFollow(66, 65).kind, 'province');

assert.equal(provinces.length, 34);
assert.equal(new Set(provinces.map(p => p.id)).size, 34);
assert.equal(new Set(provinces.flatMap(p => p.members)).size, 63);
map.drawTo(ctx, 1680, 2376);
let labelIndex = labels.findIndex(l => l.name === 'Hà');
const offsets = [-5, -2.5, 0, 2.5, 5];
for (const p of provinces) {
  const first = labels[labelIndex++];
  const rows = first.name === p.name ? [first] : [first, labels[labelIndex++]];
  assert.equal(rows.map(row => row.name).join(' '), p.name);
  for (const { x, y, align } of rows) {
    assert(x > 6 && x < 204 && y > 30 && y < 266, p.name);
    assert.equal(align, 'center', p.name);
    assert(offsets.some(dx => offsets.some(dy => map.provinceAt(x + dx, y + dy)?.id === p.id)), p.name);
  }
  if (p.name === 'Quảng Ngãi') assert.equal(map.provinceAt(first.x, first.y)?.id, p.id);
  for (const id of p.members) {
    const original = old.find(older => older.id === id);
    assert.equal(map.provinceAt(...map.toMm([original.x, original.y]))?.id, p.id);
  }
  const poi = map.poiAt(...map.toMm([p.x, p.y]));
  assert.equal(poi.id, p.id);
  assert.equal(poi.description_vi, narration[p.id].text);
  assert(narration[p.id].sources.length >= 2);
  for (const sentence of tts.splitSentences(poi.description_vi)) {
    const hash = tts.hashText(sentence);
    assert.equal(manifest[hash], sentence, p.name);
    assert(fs.statSync(new URL(`../audio/vi/${hash}.mp3`, import.meta.url)).size > 0, p.name);
  }
}
for (const color of ['#f3c46c', '#95bde6', '#b5cf9b', '#ecafa0', '#c7bce1']) assert(fills.has(color));
assert(!labels.some(l => /sáp nhập/i.test(l.name)), 'Màu tỉnh không phân loại sáp nhập');
for (const [name, id] of [['Quần đảo', 'hoang-sa'], ['Hoàng Sa', 'hoang-sa'], ['Quần đảo Trường Sa', 'truong-sa']]) {
  const { x, y } = labels.find(l => l.name === name);
  assert.equal(map.poiAt(x, y)?.id, id);
}
assert.equal(regions.size, 2);
assert([...regions.values()].every(path => !path.stroked), 'Vùng quần đảo dùng nền màu');
for (const [id, x, y] of [['hoang-sa', 132, 134], ['truong-sa', 151, 238]]) {
  const island = map.poiAt(x, y);
  assert.equal(island.id, id);
  assert.equal(map.poiAt(...island.polygon[0])?.id, id);
}
assert.equal(map.poiAt(155, 170), null);
map.selectEdition('vn63');
assert.equal(map.edgeAlong(...seam, ...seam), 'province');
map.setProvince('VN-03');
assert.equal(map.province.id, 'VN-03');
console.log('34 tỉnh: địa giới, nhãn, hai vùng màu, chuyển phiên bản và MP3 đều đạt');
