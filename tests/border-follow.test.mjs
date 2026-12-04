// Kiểm thử chế độ dò đường viền: node tests/border-follow.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
globalThis.window = globalThis;
for (const f of ['presets', 'vn-map-data', 'vn-narration', 'vn-map', 'border-follow'])
  vm.runInThisContext(fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'));
const V = globalThis.TouchAudioVnMap, B = globalThis.TouchAudioBorder;

// 1. Kiểu rung: gần mạnh và dày, xa yếu và thưa, xa hẳn thì im
const seq = [2.5, 4, 6, 8].map(d => B.feel(false, d, 'province'));
for (let i = 1; i < seq.length; i++) assert(seq[i].pwm < seq[i - 1].pwm && seq[i].every > seq[i - 1].every);
assert.equal(B.feel(false, 9, 'province').pwm, 0);
const line = B.feel(true, 0, 'province');
assert(line.dur > line.every, 'trên viền phải rung liền, không đứt quãng');
assert(B.cue(5, 0, 5).pan === 1 && B.cue(-5, 0, 5).pan === -1 && B.cue(0, -5, 5).freq > B.cue(0, 5, 5).freq);

// 2. Hà Nội: chỉ theo viền Hà Nội, đọc đúng tên tỉnh giáp ranh, không có đoạn biển hay biên giới
V.setProvince('VN-HN');
const labels = new Map();
for (const [x, y] of V.followMarks()) { const l = V.followLabel(V.nearestFollow(x, y)); labels.set(l, (labels.get(l) || 0) + 1); }
console.log('Hà Nội:', [...labels].map(([l, n]) => `${l || '(trống)'} ${n} mm`).join(' '));
for (const n of ['Vĩnh Phúc', 'Hòa Bình', 'Hưng Yên', 'Hà Nam', 'Phú Thọ', 'Thái Nguyên', 'Bắc Ninh']) assert(labels.has(`Giáp ${n}.`), n);
assert(![...labels.keys()].some(l => /biển|Lào|Trung|Campuchia/.test(l)));
// Tỉnh biên giới / ven biển
const set = id => { V.setProvince(id); return new Set(V.followMarks().map(([x, y]) => V.followLabel(V.nearestFollow(x, y)))); };
const byName = n => V.list.find(p => p.name === n).id;
for (const [n, want] of [['Nghệ An', ['Giáp Lào.', 'Giáp biển.']], ['Lào Cai', ['Giáp Trung Quốc.']], ['Tây Ninh', ['Giáp Campuchia.']], ['Điện Biên', ['Giáp Lào.', 'Giáp Trung Quốc.']], ['Kon Tum', ['Giáp Lào.', 'Giáp Campuchia.']]]) {
  const s = set(byName(n)); for (const w of want) assert(s.has(w), `${n} thiếu ${w}: ${[...s]}`);
}
assert(!set(byName('Hà Giang')).has('Giáp Lào.'));
{ const s = set(null); for (const w of ['Giáp Trung Quốc.', 'Giáp Lào.', 'Giáp Campuchia.', 'Giáp biển.']) assert(s.has(w), w); }

// 3. Người dùng ảo chỉ dựa vào rung và tiếng bíp (trễ phản xạ 250 ms, đoán hướng lệch ngẫu nhiên)
let seed = 3; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
function walk(id, speed, secs, noise = 0.44) {
  V.setProvince(id);
  const F = B.createFollower(V); F.reset();
  let [x, y] = F.marks().length ? [F.marks()[0].x, F.marks()[0].y] : [0, 0];
  let hx = 1, hy = 0, pct = 0, on = 0, n = 0, worst = 0; const q = []; let lastCue = null;
  for (let t = 0; t < secs * 1000; t += 33) {
    const r = F.step(x, y, t);
    if (r.cue) lastCue = r.cue;
    q.push({ on: r.on, cue: lastCue });
    const s = q.length > 8 ? q[q.length - 8] : q[0];           // phản xạ trễ ~250 ms
    if (s.cue) { // đi theo hướng nghe được: ngang từ hai tai, dọc từ cao độ, kèm sai số cảm nhận
      const a = Math.atan2(-Math.log2(s.cue.freq / 560), s.cue.pan) + (rnd() - 0.5) * 2 * noise;
      hx = hx * 0.85 + Math.cos(a) * 0.15; hy = hy * 0.85 + Math.sin(a) * 0.15;
    }
    const l = Math.hypot(hx, hy) || 1; hx /= l; hy /= l;
    x += (hx * speed * 33) / 1000; y += (hy * speed * 33) / 1000;
    n++; if (r.on) on++; worst = Math.max(worst, r.dist); pct = r.percent;
  }
  return { pct, on: Math.round((on / n) * 100), worst };
}
const runs = [['VN-HN', 8, 0.44], ['VN-HN', 15, 0.44], ['VN-HN', 30, 0.44], ['VN-HN', 8, 0.79], [byName('Nghệ An'), 8, 0.44], [byName('Vĩnh Phúc'), 8, 0.44]];
for (const [id, speed, noise] of runs) {
  V.setProvince(id);
  const w = walk(id, speed, 2000 / speed, noise); // quãng đường 2 m
  console.log(`${V.province.name}, ${speed} mm/giây, nghe hướng lệch ±${Math.round(noise * 57.3)}°: dò ${w.pct}%, ${w.on}% thời gian trên viền, lệch xa nhất ${w.worst.toFixed(0)} mm`);
  if (speed === 8) assert(w.pct >= 95, 'đi chậm mà vẫn không dò hết viền');
}
// 4. Cả 63 tỉnh: đi chậm thì dò hết viền; chỉ tỉnh ven biển / biên giới mới đọc "Giáp biển" / nước đó
{
  const SEA = 'Quảng Ninh,Hải Phòng,Thái Bình,Nam Định,Ninh Bình,Thanh Hóa,Nghệ An,Hà Tĩnh,Quảng Bình,Quảng Trị,Thừa Thiên Huế,Đà Nẵng,Quảng Nam,Quảng Ngãi,Bình Định,Phú Yên,Khánh Hòa,Ninh Thuận,Bình Thuận,Bà Rịa - Vũng Tàu,TP. Hồ Chí Minh,Tiền Giang,Bến Tre,Trà Vinh,Sóc Trăng,Bạc Liêu,Cà Mau,Kiên Giang'.split(',');
  const CN = 'Quảng Ninh,Lạng Sơn,Cao Bằng,Hà Giang,Lào Cai,Lai Châu,Điện Biên'.split(',');
  const LA = 'Điện Biên,Sơn La,Thanh Hóa,Nghệ An,Hà Tĩnh,Quảng Bình,Quảng Trị,Thừa Thiên Huế,Quảng Nam,Kon Tum'.split(',');
  const KH = 'Kon Tum,Gia Lai,Đắk Lắk,Đắk Nông,Bình Phước,Tây Ninh,Long An,Đồng Tháp,An Giang,Kiên Giang'.split(',');
  let min = 100; const onPct = [];
  for (const { id, name } of V.list) {
    V.setProvince(id);
    const marks = V.followMarks(), labels = new Set(marks.map(m => V.followLabel(V.nearestFollow(...m))));
    for (const [l, s] of [['Giáp biển.', SEA], ['Giáp Trung Quốc.', CN], ['Giáp Lào.', LA], ['Giáp Campuchia.', KH]]) assert.equal(labels.has(l), s.includes(name), `${name} ${l}`);
    assert.equal(V.provinceOfSheet(V.sheetOf(id)), id);
    const w = walk(id, 8, (marks.length * 2.2) / 8);
    assert(w.pct >= 95, `${name}: chỉ dò được ${w.pct}%`);
    min = Math.min(min, w.pct); onPct.push(w.on);
  }
  console.log(`63 tỉnh: tỉnh kém nhất dò ${min}%, thời gian trên viền ${Math.min(...onPct)}-${Math.max(...onPct)}%`);
}
V.setProvince(null); V.nearestFollow(50, 50);
const t = performance.now(); for (let i = 0; i < 100; i++) V.nearestFollow(60 + i / 10, 80);
console.log(`cả nước: ${((performance.now() - t) / 100).toFixed(2)} ms mỗi khung`);
console.log('TẤT CẢ ĐẠT');
