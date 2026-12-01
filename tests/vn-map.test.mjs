// Kiểm thử bản đồ 63 tỉnh: node tests/vn-map.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
for (const f of ['presets', 'vn-map-data', 'vn-map']) {
  globalThis.window = globalThis;
  vm.runInThisContext(fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'));
}
const V = globalThis.TouchAudioVnMap, mm = (lon, lat) => V.toMm(V.project([lon, lat]));
// Cần Thơ: ranh giới nguồn lệch ~13 km ở trung tâm thành phố nên lấy điểm phía bắc
const CITY = [['Hà Nội', 105.85, 21.03], ['Nghệ An', 105.1, 19.2], ['Lào Cai', 103.95, 22.35], ['Đắk Lắk', 108.05, 12.67], ['TP. Hồ Chí Minh', 106.66, 10.8], ['Cần Thơ', 105.5, 10.2], ['Quảng Ninh', 107.3, 21.25]];
for (const [n, lo, la] of CITY) assert.equal(V.provinceAt(...mm(lo, la))?.name, n);
assert.equal(V.provinceAt(...mm(111, 13)), null);
// Mọi đảo có tên đều nằm trên tờ cả nước, chạm vào thì nhận đúng
for (const p of globalThis.TouchAudioVnData.places) assert.equal(V.poiAt(...mm(p.lon, p.lat))?.name, p.name);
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
  min = Math.min(min, Math.max(b[0] - a[0], b[1] - a[1]));
}
const km = id => { V.setProvince(id); const a = mm(105, 21), b = mm(105, 22); return 110.7 / Math.abs(a[1] - b[1]); };
console.log(`km trên mỗi mm: cả nước ${km(null).toFixed(2)}, Hà Nội ${km('VN-HN').toFixed(2)}, Nghệ An ${km('VN-22').toFixed(2)}; cạnh dài nhỏ nhất ${min.toFixed(0)} mm`);
V.setProvince(null);
const t = performance.now(); for (let i = 0; i < 200; i++) { V.edgeAlong(60, 60, 62, 61); V.poiAt(60 + i / 10, 60); }
console.log(`tra cứu ${((performance.now() - t) / 200).toFixed(2)} ms mỗi khung`);
console.log('TẤT CẢ ĐẠT');
