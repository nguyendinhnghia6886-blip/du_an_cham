/**
 * NHẬN MÃ GÓC KIỂU ARUCO - js/marker-detector.js
 * Bộ mã 5x5 RIÊNG của dự án (không trùng từ điển ArUco của OpenCV), khoảng cách Hamming >= 6
 * kể cả khi xoay. Tờ 0-7: bài học; tờ 8-70: mỗi tỉnh một tờ. id = soTo * 4 + goc (goc: 0 trên-trái, 1 trên-phải, 2 dưới-trái, 3 dưới-phải).
 */
(function (root) {
  'use strict';
  const HG = root.TouchAudioHomography;

  const CODES = [
    32909027, 6379190, 5124685, 1803079, 1984190, 33313946, 8769933, 11527894, 2664924, 1973330, 3359600,
    18283336, 7367049, 5252023, 29145400, 431656, 12715418, 20252447, 23017366, 16398980, 22028025, 24285108,
    23544540, 24906257, 15130941, 2595678, 15716900, 7796598, 12928705, 15540414, 7679474, 18904433, 22560531,
    33459342, 26059417, 674230, 21811615, 9976864, 10237038, 2545574, 10287505, 30663591, 21712884, 10689621,
    1467617, 22236676, 15293933, 22328060, 6980441, 4017785, 28683392, 10127826, 28988482, 24169915, 22748357,
    12182820, 28999530, 11791969, 13714092, 1637678, 29879828, 11590291, 20558044, 18551762, 14591017, 19795332,
    11133056, 25016971, 28596029, 6968587, 27300782, 25097668, 17788359, 5023772, 10520795, 31079163, 24305876,
    6438752, 5329809, 2259387, 22716268, 1224753, 8401023, 29547729, 8407941, 20566673, 1858468, 7620368,
    5963835, 30594997, 27864775, 23594330, 24793110, 6719210, 28150226, 32354036, 30987538, 2359887, 6027859,
    18880443, 19995472, 1500467, 14458405, 8222203, 8675802, 18694787, 1616717, 22363733, 19683670, 6672500,
    15125001, 12488576, 31040791, 17433644, 8168587, 29126196, 2323401, 18084196, 16686648, 404004, 18205477,
    13700834, 27167933, 18913689, 28742504, 20728794, 3740079, 28133481, 10662425, 14426953, 23162027, 15609378,
    26741350, 4728716, 31495819, 16860275, 12648947, 15483820, 28222688, 23679833, 21214936, 25780508, 1192654,
    15586906, 14057057, 6915523, 1046711, 20609200, 27360358, 19836241, 22516523, 23466994, 13675644, 12094775,
    20842627, 8573095, 2421239, 32191890, 7717630, 23518458, 30178886, 14184630, 26389332, 31041784, 7775163,
    7092549, 31426055, 32452639, 18840174, 11923872, 27186738, 10702297, 12365646, 16618391, 15069129, 8861607,
    32227928, 16216172, 10630061, 20835653, 29240025, 17177975, 28572995, 8165353, 15846712, 26029555, 10856225,
    8617294, 8114619, 9871788, 6787949, 11281395, 6327993, 2298743, 33131377, 8577386, 14130523, 15046213,
    31435891, 9913626, 16217298, 9841864, 3666640, 3609838, 2509097, 33051204, 22519684, 5074912, 2241074,
    8624811, 17055040, 14837063, 17661997, 12188520, 11099657, 28379587, 12072406, 32045961, 27638373, 31881750,
    3428036, 24525572, 33233670, 11905877, 11044200, 1599088, 8126286, 25981396, 6074772, 16376557, 252126,
    23589609, 1058332, 4985177, 15855654, 27174237, 3069155, 147333, 2895055, 11078407, 16146563, 7631968,
    15477628, 21368782, 27664128, 10507896, 22806632, 24673137, 5989239, 26903749, 27777735, 32451035, 25778322,
    15379361, 4513198, 24324086, 19516926, 9056917, 3438716, 1175293, 5855292, 18058348, 28012016, 23062194,
    30704362, 4146825, 122372, 27598536, 11575678, 32435184, 9187768, 18883411, 10769859, 19804822, 4309639,
    12774104, 31139311, 27387573, 11418153, 23036057, 15753180, 8843969, 8066969, 33011817
  ];
  const N = 5, CELLS = 7, MAX_FIX = 1; // sửa 1 bit đọc sai; cao hơn dễ nhận nhầm họa tiết bản đồ thành mã
  // Vị trí in trên giấy A4 dọc (mm): mã 18 mm, cách mép 8 mm
  const SIZE_MM = 18;
  const ORIGINS_MM = [[8, 8], [184, 8], [8, 271], [184, 271]];

  const bitAt = (code, x, y) => (code >> (y * N + x)) & 1;
  function rotate(code) {
    let o = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (bitAt(code, x, y)) o |= 1 << (x * N + N - 1 - y);
    return o;
  }
  function popcount(n) { let k = 0; while (n) { n &= n - 1; k++; } return k; }
  const ROTATED = CODES.map(c => { const r = [c]; for (let i = 0; i < 3; i++) r.push(rotate(r[i])); return r; });

  /** 4 đỉnh của mã (trên-trái, trên-phải, dưới-phải, dưới-trái) theo mm. */
  function markerCornersMm(corner) {
    const [x, y] = ORIGINS_MM[corner], s = SIZE_MM;
    return [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }];
  }
  /** Ô (cx, cy) trong lưới 7x7 có màu đen không (dùng để in). */
  function isBlackCell(id, cx, cy) {
    if (cx === 0 || cy === 0 || cx === CELLS - 1 || cy === CELLS - 1) return true;
    return !bitAt(CODES[id], cx - 1, cy - 1);
  }

  const UNIT = [{ x: 0, y: 0 }, { x: CELLS, y: 0 }, { x: CELLS, y: CELLS }, { x: 0, y: CELLS }];

  function sample(g, w, h, x, y) {
    x -= 0.5; y -= 0.5;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) return 255;
    const fx = x - x0, fy = y - y0, i = y0 * w + x0;
    return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + w] * (1 - fx) + g[i + w + 1] * fx) * fy;
  }

  // Chỉnh đỉnh dưới mức pixel: mỗi cạnh tìm chỗ sáng/tối đổi mạnh nhất, khớp đường thẳng, lấy giao điểm
  function refine(g, w, h, q) {
    const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4, cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
    const lines = [];
    for (let s = 0; s < 4; s++) {
      const a = q[s], b = q[(s + 1) % 4], len = Math.hypot(b.x - a.x, b.y - a.y);
      let nx = (b.y - a.y) / len, ny = (a.x - b.x) / len;
      if ((a.x - cx) * nx + (a.y - cy) * ny < 0) { nx = -nx; ny = -ny; }
      const R = Math.max(2, Math.min(4, len / CELLS * 0.7));
      const pts = [];
      for (let k = 0; k < 16; k++) {
        const t = 0.12 + (0.76 * k) / 15, px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t;
        const step = 0.25, gr = [];
        for (let o = -R; o <= R; o += step)
          gr.push(sample(g, w, h, px + nx * (o + 0.5), py + ny * (o + 0.5)) - sample(g, w, h, px + nx * (o - 0.5), py + ny * (o - 0.5)));
        let m = 0;
        for (let i = 1; i < gr.length; i++) if (gr[i] > gr[m]) m = i;
        if (gr[m] < 12) continue;
        let sw = 0, so = 0;
        for (let i = Math.max(0, m - 5); i <= Math.min(gr.length - 1, m + 5); i++)
          if (gr[i] > 0) { sw += gr[i]; so += gr[i] * (-R + i * step); }
        pts.push({ x: px + nx * (so / sw), y: py + ny * (so / sw) });
      }
      const fit = P => {
        let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
        P.forEach(p => { mx += p.x; my += p.y; });
        mx /= P.length; my /= P.length;
        P.forEach(p => { xx += (p.x - mx) ** 2; xy += (p.x - mx) * (p.y - my); yy += (p.y - my) ** 2; });
        const th = 0.5 * Math.atan2(2 * xy, xx - yy);
        return { x: mx, y: my, dx: Math.cos(th), dy: Math.sin(th) };
      };
      if (pts.length < 8) return null;
      let L = fit(pts);
      const dist = p => Math.abs((p.x - L.x) * L.dy - (p.y - L.y) * L.dx);
      const med = pts.map(dist).sort((u, v) => u - v)[pts.length >> 1];
      const good = pts.filter(p => dist(p) <= Math.max(0.4, 2.5 * med));
      if (good.length < 8) return null;
      L = fit(good);
      if (good.reduce((m, p) => m + dist(p), 0) / good.length > 1) return null; // cạnh không thẳng
      lines.push(L);
    }
    const out = [];
    for (let i = 0; i < 4; i++) {
      const A = lines[(i + 3) % 4], B = lines[i], det = A.dx * B.dy - A.dy * B.dx;
      if (Math.abs(det) < 0.2) return null;
      const t = ((B.x - A.x) * B.dy - (B.y - A.y) * B.dx) / det;
      const p = { x: A.x + A.dx * t, y: A.y + A.dy * t };
      if (Math.hypot(p.x - q[i].x, p.y - q[i].y) > 6) return null;
      out.push(p);
    }
    return out;
  }

  function decode(g, w, h, quad) {
    const H = HG.find(UNIT, quad);
    if (!H) return null;
    const v = [];
    for (let y = 0; y < CELLS; y++)
      for (let x = 0; x < CELLS; x++) {
        let s = 0;
        for (const dy of [0.35, 0.5, 0.65]) for (const dx of [0.35, 0.5, 0.65]) {
          const p = HG.apply(H, x + dx, y + dy);
          s += sample(g, w, h, p.x, p.y);
        }
        v.push(s / 9);
      }
    const lo = Math.min(...v), hi = Math.max(...v);
    if (hi - lo < 35) return null;
    const mid = (lo + hi) / 2;
    let code = 0, badBorder = 0;
    for (let y = 0; y < CELLS; y++)
      for (let x = 0; x < CELLS; x++) {
        const white = v[y * CELLS + x] > mid;
        if (x === 0 || y === 0 || x === CELLS - 1 || y === CELLS - 1) { if (white) badBorder++; }
        else if (white) code |= 1 << ((y - 1) * N + x - 1);
      }
    if (badBorder > 1) return null;
    for (let id = 0; id < CODES.length; id++)
      for (let r = 0; r < 4; r++)
        if (popcount(ROTATED[id][r] ^ code) <= MAX_FIX)
          // ảnh bị xoay r lần 90 độ theo chiều kim đồng hồ -> đỉnh trên-trái thật nằm ở vị trí r
          return { id, corners: [0, 1, 2, 3].map(i => quad[(i + r) % 4]) };
    return null;
  }

  function toGray(rgba, w, h) {
    const g = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    return g;
  }

  /** Tìm mọi mã trong ảnh RGBA. Trả về [{id, corners:[4 đỉnh pixel]}]. */
  function detect(rgba, w, h) {
    const g = toGray(rgba, w, h);
    const W1 = w + 1, I = new Uint32Array(W1 * (h + 1));
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let x = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + s; }
    }
    const R = Math.max(8, Math.round(w / 64));
    const dark = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1);
        const sum = I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0];
        if (g[y * w + x] < sum / ((y1 - y0) * (x1 - x0)) - 8) dark[y * w + x] = 1;
      }
    }
    const stack = new Int32Array(w * h), found = new Map();
    const minS = Math.max(12, w / 100), maxS = w / 4;
    for (let start = 0; start < dark.length; start++) {
      if (!dark[start]) continue;
      let n = 0, sp = 0, minx = w, maxx = 0, miny = h, maxy = 0;
      stack[sp++] = start; dark[start] = 0;
      const px = [];
      while (sp) {
        const i = stack[--sp], x = i % w, y = (i / w) | 0;
        n++; px.push(i);
        if (x < minx) minx = x; if (x > maxx) maxx = x;
        if (y < miny) miny = y; if (y > maxy) maxy = y;
        if (x > 0 && dark[i - 1]) { dark[i - 1] = 0; stack[sp++] = i - 1; }
        if (x < w - 1 && dark[i + 1]) { dark[i + 1] = 0; stack[sp++] = i + 1; }
        if (y > 0 && dark[i - w]) { dark[i - w] = 0; stack[sp++] = i - w; }
        if (y < h - 1 && dark[i + w]) { dark[i + w] = 0; stack[sp++] = i + w; }
      }
      const bw = maxx - minx + 1, bh = maxy - miny + 1;
      if (bw < minS || bh < minS || bw > maxS || bh > maxS || n < bw * bh * 0.12) continue;
      const mx = (minx + maxx) / 2, my = (miny + maxy) / 2;
      const P = i => ({ x: (i % w) + 0.5, y: ((i / w) | 0) + 0.5 });
      const far = fn => { let best = -Infinity, bi = 0; for (const i of px) { const d = fn(i % w, (i / w) | 0); if (d > best) { best = d; bi = i; } } return P(bi); };
      const a = far((x, y) => (x - mx) ** 2 + (y - my) ** 2);
      const c = far((x, y) => (x - a.x) ** 2 + (y - a.y) ** 2);
      const side = (x, y) => (c.x - a.x) * (y - a.y) - (c.y - a.y) * (x - a.x);
      const b = far(side), d = far((x, y) => -side(x, y));
      let quad = [a, d, c, b]; // theo chiều kim đồng hồ trong hệ ảnh (y hướng xuống)
      let area = 0;
      quad.forEach((p, k) => { const q = quad[(k + 1) % 4]; area += p.x * q.y - q.x * p.y; });
      area /= 2;
      if (area < 0) { quad.reverse(); area = -area; }
      if (area < minS * minS * 0.5) continue;
      const sides = quad.map((p, k) => Math.hypot(p.x - quad[(k + 1) % 4].x, p.y - quad[(k + 1) % 4].y));
      if (Math.max(...sides) > 3 * Math.min(...sides)) continue;
      quad = refine(g, w, h, quad);
      if (!quad) continue;
      const m = decode(g, w, h, quad);
      if (!m) continue;
      found.set(m.id, found.has(m.id) ? null : m); // trùng mã -> không tin
    }
    return [...found.values()].filter(Boolean);
  }

  /**
   * Từ các mã tìm được -> homography ảnh->mm. Cần >= 3 mã của cùng một tờ:
   * 1-2 mã ở một phía sẽ ngoại suy sai ở đầu kia tờ giấy.
   */
  function solveSheet(markers) {
    const groups = {};
    markers.forEach(m => (groups[m.id >> 2] = groups[m.id >> 2] || []).push(m));
    const best = Object.entries(groups).sort((a, b) => b[1].length - a[1].length)[0];
    if (!best || best[1].length < 3) return null;
    const img = [], mm = [];
    best[1].forEach(m => { img.push(...m.corners); mm.push(...markerCornersMm(m.id & 3)); });
    const toMm = HG.find(img, mm);
    if (!toMm) return null;
    const rmsMm = HG.rms(toMm, img, mm);
    if (rmsMm > 2.5) return null; // các mã không khớp một tờ giấy phẳng
    return { sheet: Number(best[0]), count: best[1].length, toMm, rmsMm };
  }

  root.TouchAudioMarkers = { CODES, CELLS, SIZE_MM, ORIGINS_MM, markerCornersMm, isBlackCell, detect, solveSheet };
})(typeof window !== 'undefined' ? window : globalThis);
