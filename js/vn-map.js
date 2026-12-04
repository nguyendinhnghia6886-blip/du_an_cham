/**
 * BẢN ĐỒ VIỆT NAM 63 và 34 tỉnh, thành - js/vn-map.js
 * Tra cứu theo HÌNH HỌC (mm trên A4): tỉnh, biên giới, độ cao. Không dùng Sobel.
 * Hai loại tờ: cả nước, hoặc một tỉnh phóng to. Mọi dữ liệu quy về hệ tọa độ gốc của bản đồ,
 * rồi sang mm bằng phép co giãn + dời (view).
 */
(function (root) {
  'use strict';
  const D = root.TouchAudioVnData;
  const PRESETS = root.TouchAudioPresets;
  const [LON0, LAT0, LON_K, SCALE] = D.projection;
  const project = ([lon, lat]) => [310 + (lon - LON0) * LON_K * SCALE, 438 - (lat - LAT0) * SCALE];
  const MAP_AREA = [6, 30, 198, 236];

  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  function convexHull(points) {
    const sorted = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = list => {
      const hull = [];
      for (const p of list) {
        while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
        hull.push(p);
      }
      return hull.slice(0, -1);
    };
    return [...half(sorted), ...half(sorted.reverse())];
  }

  const rings = d => d.split('M').slice(1).map(r => r.replace(/Z/g, '').trim().split(/\s+/).map(p => p.split(',').map(Number)));
  const bboxOf = list => {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    list.forEach(r => r.forEach(([x, y]) => { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }));
    return b;
  };
  const close = r => [...r, r[0]];
  const segments = (lines, kind) => lines.flatMap(l => l.slice(1).map((p, i) => ({ a: l[i], b: p, kind })));

  const readProvinces = rows => rows.map(({ shape, ...p }) => {
    const r = rings(shape);
    return { ...p, rings: r, box: bboxOf(r) };
  });
  const editions = { vn63: readProvinces(D.provinces), vn34: readProvinces(root.TouchAudioVn34Data || []) };
  let edition = 'vn63';
  let provinces = editions[edition];
  const border = D.landBorder.map(l => l.map(project));
  const gulf = [D.gulf.map(project)];
  // File gốc lưu bờ đảo theo lưới 50 x 49 đơn vị/độ
  const coasts = D.coasts.map(c => rings(c[2]).map(r => r.map(([x, y]) => project([(5028 + x) / 50, (1226 - y) / 49]))));
  const narration = { ...root.TouchAudioVnNarration, ...root.TouchAudioVn34Narration };
  const fixedSegments = [
    ...segments(coasts.flat().map(close), 'province'),
    ...segments(gulf, 'gulf'),
    ...segments(border, 'national')
  ];
  const RANK = { province: 1, gulf: 2, national: 3 };
  const REACH_MM = { province: 0.8, gulf: 1.2, national: 1.5 };

  // Tờ cả nước giữ cùng tỉ lệ ngang/dọc với bản đồ tổng hợp của nhóm (32,5 và 40,5 đơn vị/độ)
  const MM = 210 / 620;
  function nationalView() {
    const kx = (32.5 / (LON_K * SCALE)) * MM, ky = (40.5 / SCALE) * MM;
    return { kx, ky, bx: (27 + (LON0 - 100.5) * 32.5) * MM - 310 * kx, by: (54 + (24 - LAT0) * 40.5) * MM - 438 * ky + 8 }; // +8 mm: chừa dải mã góc, không cắt Hà Giang
  }
  // Tờ một tỉnh: phóng đều hai chiều, nằm gọn giữa 4 mã góc
  function provinceView(p) {
    const A = { x: 12, y: 42, w: 186, h: 218 }, [x0, y0, x1, y1] = p.box;
    const k = Math.min(A.w / (x1 - x0), A.h / (y1 - y0));
    return { kx: k, ky: k, bx: A.x + A.w / 2 - ((x0 + x1) / 2) * k, by: A.y + A.h / 2 - ((y0 + y1) / 2) * k };
  }

  const national = nationalView();
  // Hai milimét ở tờ cả nước, áp dụng trước khi biến đổi sang tờ phóng to.
  // Bao lồi của các điểm đảo được nới bằng một đa giác đều 12 cạnh.
  const archipelagos = D.coasts.map(([id, name], i) => {
    const padding = Array.from({ length: 12 }, (_, j) => {
      const angle = 2 * Math.PI * j / 12;
      return [2 * Math.cos(angle) / national.kx, 2 * Math.sin(angle) / national.ky];
    });
    const polygon = convexHull(convexHull(coasts[i].flat()).flatMap(([x, y]) =>
      padding.map(([dx, dy]) => [x + dx, y + dy])));
    const fullName = 'Quần đảo ' + name;
    return { id, name: fullName, polygon };
  });
  const regionNames = new Set(archipelagos.map(p => p.name));
  let current = null, view = national, segs = [], pois = [], regions = [], cache = null;
  const toMm = ([x, y]) => [x * view.kx + view.bx, y * view.ky + view.by];
  const fromMm = (x, y) => [(x - view.bx) / view.kx, (y - view.by) / view.ky];

  const provincePoi = p => ({
    id: p.id, name: p.name, category: 'Tỉnh, thành', valueLabel: p.members ? 'Tỉnh, thành' : 'Tỉnh', terrain: '—', slope: '—',
    extra: p.members ? 'Địa giới năm 2025' : 'Trước 2025',
    cadence: 'Xung Đơn • Tỉnh, thành', pwm: 70, dwellPattern: 'CLICK',
    description_vi: narration[p.id]?.text || `${p.name}.`, description_en: p.name
  });
  const provincePois = new Map(Object.values(editions).flat().map(p => [p.id, provincePoi(p)]));
  const editionSegments = Object.fromEntries(Object.entries(editions).map(([id, places]) =>
    [id, segments(places.flatMap(p => p.rings.map(close)), 'province')]));

  function selectEdition(id) {
    if (!editions[id]?.length || id === edition) return;
    edition = id;
    provinces = editions[id];
    coastal.clear();
    across.clear();
    setProvince(null);
  }

  function setProvince(id) {
    current = edition === 'vn63' ? provinces.find(p => p.id === id) || null : null;
    view = current ? provinceView(current) : national;
    const near = ([x, y]) => x > -60 && x < 270 && y > -60 && y < 357;
    segs = [...editionSegments[edition], ...fixedSegments]
      .map(s => ({ a: toMm(s.a), b: toMm(s.b), kind: s.kind })).filter(s => near(s.a) || near(s.b));
    pois = D.places.filter(pl => !regionNames.has(pl.name)).map(pl => {
      const [x, y] = toMm(project([pl.lon, pl.lat]));
      return { ...provincePoi(pl), id: 'VN ' + pl.name, category: 'Biển đảo', valueLabel: 'Đảo', x_mm: x, y_mm: y, radius_mm: current ? 4 : 3, description_vi: `${pl.name}. ${pl.text}` };
    }).filter(p => p.x_mm > 4 && p.x_mm < 206 && p.y_mm > 30 && p.y_mm < 264);
    const [left, top, width, height] = MAP_AREA;
    regions = archipelagos.map(p => {
      const polygon = p.polygon.map(toMm);
      const box = bboxOf([polygon]);
      return { ...provincePoi(p), polygon, box, category: 'Biển đảo', valueLabel: 'Quần đảo', extra: 'Biển Đông' };
    }).filter(({ box: [x0, y0, x1, y1] }) => x1 >= left && y1 >= top && x0 <= left + width && y0 <= top + height);
    cache = null;
    follow = null;
    if (edition === 'vn63') {
      PRESETS.vn63.title = current ? `Bản đồ ${current.name} phóng to` : 'Bản đồ Việt Nam 63 tỉnh, thành';
    }
    PRESETS[edition].pois = pois;
  }

  function provinceAt(mmX, mmY) {
    const [x, y] = fromMm(mmX, mmY);
    for (const p of provinces) {
      if (x < p.box[0] || x > p.box[2] || y < p.box[1] || y > p.box[3]) continue;
      let inside = false;
      for (const r of p.rings)
        for (let i = 0, j = r.length - 1; i < r.length; j = i++)
          if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
      if (inside) return p;
    }
    return null;
  }

  function segDist(x, y, s) {
    const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((x - s.a[0]) * dx + (y - s.a[1]) * dy) / l)) : 0;
    return Math.hypot(x - s.a[0] - t * dx, y - s.a[1] - t * dy);
  }

  /** Loại đường ngón tay chạm hoặc vừa băng qua khi đi từ (x0,y0) đến (x,y): national | gulf | province | null. */
  function edgeAlong(x0, y0, x, y) {
    const d = Math.hypot(x - x0, y - y0), n = d > 40 ? 0 : Math.ceil(d / 0.7);
    let best = null;
    const near = segs.filter(s => {
      const m = 2, ax = Math.min(x0, x) - m, bx = Math.max(x0, x) + m, ay = Math.min(y0, y) - m, by = Math.max(y0, y) + m;
      return Math.max(s.a[0], s.b[0]) >= ax && Math.min(s.a[0], s.b[0]) <= bx && Math.max(s.a[1], s.b[1]) >= ay && Math.min(s.a[1], s.b[1]) <= by;
    });
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n : 1, px = x0 + (x - x0) * t, py = y0 + (y - y0) * t;
      for (const s of near)
        if ((!best || RANK[s.kind] > RANK[best]) && segDist(px, py, s) <= REACH_MM[s.kind]) best = s.kind;
    }
    return best;
  }

  // ---- Độ cao: ảnh 5 bậc màu của bản đồ nhóm ----
  const LEVELS = [[173, 209, 153], [130, 176, 116], [218, 191, 126], [170, 123, 89], [117, 83, 66]];
  let raster = null;
  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      raster = { w: img.width, h: img.height, d: g.getImageData(0, 0, img.width, img.height).data };
    };
    img.src = D.elevation;
  }
  /** Bậc 0..4 (dưới 200 m ... từ 2.500 m), hoặc -1 nếu ngoài đất liền. */
  function levelAt(mmX, mmY) {
    if (!raster || !provinceAt(mmX, mmY)) return -1;
    const [x, y] = fromMm(mmX, mmY), [bx, by, bw, bh] = D.rasterBox;
    const px = Math.floor(((x - bx) / bw) * raster.w), py = Math.floor(((y - by) / bh) * raster.h);
    if (px < 0 || py < 0 || px >= raster.w || py >= raster.h) return -1;
    const i = (py * raster.w + px) * 4;
    let best = 0, bd = Infinity;
    LEVELS.forEach((c, k) => { const d = Math.hypot(raster.d[i] - c[0], raster.d[i + 1] - c[1], raster.d[i + 2] - c[2]); if (d < bd) { bd = d; best = k; } });
    return best;
  }

  // ---- Dò đường viền: tờ cả nước = biên giới đất liền + bờ biển; tờ tỉnh = viền của tỉnh đó ----
  const perimeter = r => close(r).slice(1).reduce((s, p, i) => s + Math.hypot(...[0, 1].map(k => p[k] - r[i][k])), 0);
  // Cạnh chỉ thuộc một tỉnh và không nằm trên biên giới = bờ biển
  const edgeKey = (a, b) => [a.join(), b.join()].sort().join('|');
  const edgeUses = Object.fromEntries(Object.entries(editionSegments).map(([id, edges]) => {
    const counts = new Map();
    edges.forEach(({ a, b }) => {
      const k = edgeKey(a, b); counts.set(k, (counts.get(k) || 0) + 1);
    });
    return [id, counts];
  }));
  const borderSegs = segments(border, 'national');
  const coastal = new Map();
  function isCoast(a, b) {
    const k = edgeKey(a, b);
    if (!coastal.has(k)) {
      const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
      coastal.set(k, edgeUses[edition].get(k) === 1 && !borderSegs.some(s => segDist(x, y, s) < 1));
    }
    return coastal.get(k);
  }
  const COASTAL = new Set(['Quảng Ninh', 'Hải Phòng', 'Thái Bình', 'Nam Định', 'Ninh Bình', 'Thanh Hóa', 'Nghệ An', 'Hà Tĩnh',
    'Quảng Bình', 'Quảng Trị', 'Thừa Thiên Huế', 'Đà Nẵng', 'Quảng Nam', 'Quảng Ngãi', 'Bình Định', 'Phú Yên', 'Khánh Hòa',
    'Ninh Thuận', 'Bình Thuận', 'Bà Rịa - Vũng Tàu', 'TP. Hồ Chí Minh', 'Tiền Giang', 'Bến Tre', 'Trà Vinh', 'Sóc Trăng',
    'Bạc Liêu', 'Cà Mau', 'Kiên Giang']);
  const coastIds = new Set(editions.vn63.filter(p => COASTAL.has(p.name)).map(p => p.id));
  const onCoast = p => p.members ? p.members.some(id => coastIds.has(id)) : coastIds.has(p.id);
  const KM = SCALE / 110.7; // đơn vị bản đồ trên mỗi km
  const provinceAtBase = (x, y) => provinceAt(...toMm([x, y]));
  // Dữ liệu chừa trống lòng sông lớn: nhìn thẳng ra ngoài xem bờ bên kia có tỉnh nào không
  const across = new Map();
  function acrossWater(owner, a, b) {
    const k = owner.id + edgeKey(a, b);
    if (across.has(k)) return across.get(k);
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = -(b[1] - a[1]) / l, uy = (b[0] - a[0]) / l;
    const out = provinceAtBase(x + ux * 0.1, y + uy * 0.1) === owner ? -1 : 1;
    const reach = onCoast(owner) ? 6 : 20;
    let found = null;
    for (let d = 0.5; d <= reach && !found; d += 0.5) {
      const q = provinceAtBase(x + out * ux * d * KM, y + out * uy * d * KM);
      if (q === owner && edition === 'vn63') break;
      found = q;
    }
    across.set(k, found);
    return found;
  }
  let follow = null;
  function followSegs() {
    if (follow) return follow;
    const list = [];
    const shared = new Set();
    const add = (a, b, kind, other = null) => list.push({ a: toMm(a), b: toMm(b), kind, other });
    (current ? [current] : provinces).forEach(p => p.rings.forEach(r => {
      // Tờ tỉnh: dò phần đất chính và đảo lớn (vd. Phú Quốc); bỏ đảo nhỏ để hình không bị rối
      if (current ? perimeter(r) < 0.25 * Math.max(...p.rings.map(perimeter)) : perimeter(r) * view.ky < 25) return;
      close(r).slice(1).forEach((b, i) => {
        if (a2(r[i], b)) return;
        const coast = isCoast(r[i], b);
        const other = coast || edition === 'vn34' ? acrossWater(p, r[i], b) : null;
        const sea = coast && !other && onCoast(p);
        if (current) add(r[i], b, sea ? 'coast' : 'province', other);
        else if (sea) add(r[i], b, 'coast');
        else if (edition === 'vn34' && other && other !== p) {
          const key = edgeKey(r[i], b);
          if (!shared.has(key)) {
            add(r[i], b, 'province', other);
            shared.add(key);
          }
        }
      });
    }));
    if (!current) borderSegs.forEach(s => add(s.a, s.b, 'national'));
    return (follow = list);
  }
  const a2 = (a, b) => a[0] === b[0] && a[1] === b[1];

  function nearestFollow(x, y) {
    let best = null, bd = Infinity;
    for (const s of followSegs()) {
      const d = segDist(x, y, s);
      if (d < bd) { bd = d; best = s; }
    }
    if (!best) return null;
    const dx = best.b[0] - best.a[0], dy = best.b[1] - best.a[1], l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((x - best.a[0]) * dx + (y - best.a[1]) * dy) / l)) : 0;
    return { x: best.a[0] + dx * t, y: best.a[1] + dy * t, dist: bd, kind: best.kind, other: best.other, dx, dy };
  }
  /** Các điểm cách nhau ~1 mm dọc viền, để tính đã dò được bao nhiêu phần. */
  function followMarks() {
    const out = [];
    let carry = 0;
    followSegs().forEach(s => {
      const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
      let t = carry;
      for (; t < len; t += 1) out.push([s.a[0] + ((s.b[0] - s.a[0]) * t) / len, s.a[1] + ((s.b[1] - s.a[1]) * t) / len]);
      carry = t - len;
    });
    return out;
  }
  // Nước láng giềng theo vị trí: ngã ba biên giới Lào–Trung ~22,40°B; Lào–Campuchia ~14,69°B
  function country(x, y) {
    const [px, py] = fromMm(x, y), lon = LON0 + (px - 310) / (LON_K * SCALE), lat = LAT0 - (py - 438) / SCALE;
    if (lat < 14.69) return 'Campuchia';
    return lat > 22.4 || (lon > 105 && lat > 21) ? 'Trung Quốc' : 'Lào';
  }
  /** Câu đọc cho đoạn viền đang chạm: giáp tỉnh / nước nào. */
  function followLabel(n) {
    if (n.kind === 'coast') return 'Giáp biển.';
    if (n.kind === 'national') return `Giáp ${country(n.x, n.y)}.`;
    if (n.other) return `Giáp ${n.other.name}.`;
    const l = Math.hypot(n.dx, n.dy) || 1, ox = -n.dy / l, oy = n.dx / l;
    for (const k of [0.5, 1.5]) {
      const sides = [provinceAt(n.x + ox * k, n.y + oy * k), provinceAt(n.x - ox * k, n.y - oy * k)];
      if (sides.includes(current)) {
        const other = sides.find(p => p !== current);
        if (other) return `Giáp ${other.name}.`;
        if (sides.filter(p => p === current).length === 1) {
          const q = [(n.x - view.bx) / view.kx, (n.y - view.by) / view.ky];
          return borderSegs.some(s => segDist(q[0], q[1], s) < 1.2) ? `Giáp ${country(n.x, n.y)}.` : '';
        }
      }
    }
    return '';
  }

  /** Điểm mốc dưới ngón tay: đảo trước, rồi tới tỉnh. */
  function poiAt(x, y) {
    const isl = pois.find(p => Math.hypot(x - p.x_mm, y - p.y_mm) <= p.radius_mm);
    if (isl) return isl;
    const p = provinceAt(x, y);
    if (p) return provincePois.get(p.id);
    const [left, top, width, height] = MAP_AREA;
    if (x < left || y < top || x > left + width || y > top + height) return null;
    const point = [x, y];
    return regions.find(({ polygon, box: [x0, y0, x1, y1] }) =>
      x >= x0 && x <= x1 && y >= y0 && y <= y1 &&
      polygon.every((a, i) => cross(a, polygon[(i + 1) % polygon.length], point) >= -1e-7)) || null;
  }

  // ---- Vẽ ----
  const TONES = ['#cbd7e2', '#d5dfe7', '#c6d3df', '#d8e1e8'];
  const VN34_TONES = ['#f3c46c', '#95bde6', '#b5cf9b', '#ecafa0', '#c7bce1'];
  // Màu giúp phân biệt các vùng kề nhau, theo mã tỉnh.
  const VN34_TONE_BY_CODE = {
    '01': 2, '04': 3, '08': 4, '11': 4, '12': 0, '14': 2, '15': 1, '19': 1, '20': 0,
    '22': 2, '24': 3, '25': 0, '31': 0, '33': 4, '37': 1, '38': 3, '40': 1, '42': 2,
    '44': 3, '46': 4, '48': 0, '51': 1, '52': 2, '56': 0, '66': 3, '68': 4, '75': 2,
    '79': 1, '80': 3, '82': 4, '86': 2, '91': 1, '92': 0, '96': 3
  };
  const ISLAND_TONES = { 'hoang-sa': '#79b9a3', 'truong-sa': '#e9b671' };
  // Nhãn trực tiếp trên hoặc sát địa giới: x, đường chân chữ y, cỡ chữ,
  // tỷ lệ ngang và số từ ở dòng đầu (nếu cần xuống dòng).
  const INSET_LABELS = {
    '01': [66.5, 67.18, 2.55, 0.9, 1], '04': [71.74, 44.37, 2.9, 0.85],
    '08': [59.06, 45.58, 3.15, 0.8, 1], '11': [39.16, 57.04, 2.75, 0.8, 1],
    '12': [39.83, 50.5, 2.6, 0.74], '14': [49.14, 65.34],
    '15': [50.25, 54.6], '19': [66.23, 52.69, 2.6, 0.86, 1],
    '20': [75.52, 54.9, 2.65, 0.86, 1], '22': [85.1, 59.78, 2.75, 0.88, 1],
    '24': [74.92, 62.6, 2.55, 0.86, 1], '25': [59.8, 63.99, 2.45, 0.78, 1],
    '31': [81.92, 69.43, 2.85, 0.9], '33': [76.94, 74.32, 2.75, 0.84],
    '37': [68.72, 76.54, 2.6, 0.86, 1], '38': [64.84, 82.55, 3.15, 0.8, 1],
    '40': [57.2, 91.88], '42': [65.15, 104.57, 2.5, 0.74],
    '44': [78.81, 123.82, 2.45, 0.72, 1], '46': [85.78, 132.93, 3.35, 0.9],
    '48': [90.74, 141.58, 3.35, 0.74], '51': [91.22, 153.66, 3.35, 0.74, 1],
    '52': [95.49, 167.11], '56': [103.26, 187.52, 2.75, 0.88, 1],
    '66': [96.56, 180.8, 3.35, 0.9],
    '68': [91.82, 192.21, 3.35, 0.8], '75': [79.42, 195.64, 3.35, 0.9, 1],
    '79': [79.13, 205.14, 2.68, 0.87, 2], '80': [71.03, 198.66, 2.45, 0.78, 1],
    '82': [66.15, 210.15, 2.6, 0.85, 1], '86': [73.48, 218.68, 2.65, 0.83, 1],
    '91': [57.39, 216.27, 2.75, 0.86, 1], '92': [67.34, 222.82, 2.5, 0.74, 1],
    '96': [59.81, 229.27, 3.15, 0.8, 1]
  };
  const ISLAND_LABELS = {
    'hoang-sa': [135.5, 130.1, 2.95, 0.85, 2],
    'truong-sa': [171, 217, 3.35]
  };
  /** ctx phải được scale để 1 đơn vị = 1 mm. */
  function draw(ctx) {
    const isVn34 = edition === 'vn34';
    const borderColor = isVn34 ? '#87694d' : '#a33950';
    const provinceBorderColor = isVn34 ? '#626e68' : '#667c8b';
    const trace = r => r.forEach((p, i) => { const [x, y] = toMm(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    const line = (list, color, width, dash = []) => {
      ctx.beginPath(); list.forEach(trace);
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
    };
    const text = (t, x, y, size, align = 'center', color = '#16354b', halo = 1) => {
      ctx.font = `600 ${size}px system-ui, sans-serif`; ctx.textAlign = align;
      ctx.lineJoin = 'round'; ctx.lineWidth = halo; ctx.strokeStyle = '#fff'; ctx.strokeText(t, x, y);
      ctx.fillStyle = color; ctx.fillText(t, x, y);
    };
    const insetLabel = (name, [x, y, size = 3.35, width = 1, firstLine]) => {
      const words = name.split(' ');
      const rows = firstLine ? [words.slice(0, firstLine).join(' '), words.slice(firstLine).join(' ')] : [name];
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(width, 1);
      rows.forEach((row, i) => text(row, 0, i * size * 1.02, size, 'center', '#16354b', 0.72));
      ctx.restore();
    };
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 210, 297);
    // Chừa dải trên/dưới cho mã góc, tiêu đề và chú giải
    const AREA = MAP_AREA;
    ctx.save(); ctx.beginPath(); ctx.rect(...AREA); ctx.clip();
    ctx.fillStyle = isVn34 ? '#fcf3df' : '#e4f1f8'; ctx.fillRect(...AREA);
    regions.forEach(({ id, polygon }) => {
      ctx.beginPath(); polygon.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
      ctx.fillStyle = isVn34 ? ISLAND_TONES[id] : '#c8e6e4'; ctx.fill();
      if (!isVn34) {
        ctx.strokeStyle = '#17675e'; ctx.lineWidth = 0.55; ctx.setLineDash([2, 1.2]); ctx.stroke(); ctx.setLineDash([]);
      }
    });
    provinces.forEach((p, i) => {
      ctx.beginPath(); p.rings.forEach(r => { trace(r); ctx.closePath(); });
      if (isVn34) ctx.fillStyle = VN34_TONES[VN34_TONE_BY_CODE[p.id.slice(-2)]];
      else ctx.fillStyle = current ? (p === current ? '#bfe3d9' : '#eef1f3') : TONES[i % 4];
      ctx.fill('evenodd');
      ctx.strokeStyle = provinceBorderColor; ctx.lineWidth = current ? (p === current ? 0.9 : 0.4) : 0.3; ctx.stroke();
    });
    coasts.forEach(c => { ctx.beginPath(); c.forEach(r => { trace(r); ctx.closePath(); }); ctx.fillStyle = '#1b675e'; ctx.fill('evenodd'); ctx.strokeStyle = '#153f48'; ctx.lineWidth = 0.25; ctx.stroke(); });
    line(gulf, '#2758a5', 0.7, [2, 1.2]);
    line(border, borderColor, isVn34 ? 0.44 : current ? 1.2 : 0.8);
    if (!current) text('BIỂN ĐÔNG', ...toMm(project([112.1, 13.2])), 6.5);
    else provinces.forEach(p => {
      const [x, y] = toMm([p.x, p.y]);
      if (x > 15 && x < 195 && y > 36 && y < 260) text(p.name, x, y, p === current ? 6 : 4, 'center', p === current ? '#163f37' : '#6b7c86');
    });
    pois.forEach(p => {
      ctx.beginPath(); ctx.arc(p.x_mm, p.y_mm, 1.3, 0, 7); ctx.fillStyle = '#1b675e'; ctx.fill();
      if (isVn34 && p.name === 'Cát Bà') return;
      const left = p.x_mm > 150 || p.name === 'Cát Bà' || (isVn34 && p.name === 'Phú Quốc');
      text(p.name, p.x_mm + (left ? -2 : 2), p.y_mm - 1.5, 3.4, left ? 'right' : 'left');
    });
    regions.forEach(({ id, name, box: [x0, y0, x1, y1] }) => {
      if (isVn34) {
        insetLabel(name, ISLAND_LABELS[id]);
        return;
      }
      const x = (Math.max(x0, 6) + Math.min(x1, 204)) / 2;
      const y = y0 >= 36 ? y0 - 2.2 : (30 + Math.min(266, y1)) / 2;
      text(name, Math.max(29, Math.min(181, x)), y, 3.5);
    });
    if (isVn34) provinces.forEach(p => insetLabel(p.name, INSET_LABELS[p.id.slice(-2)]));
    ctx.restore();
    text(PRESETS[edition].title, 105, 18, 7);
    text(isVn34 ? 'Địa giới năm 2025 đã giản lược, dùng cho học tập' :
      'Ranh giới trước sắp xếp 2025, đã giản lược, dùng cho học tập', 105, 25, 3.2, 'center', '#4a646c');
    [[borderColor, 'Biên giới đất liền'], ['#2758a5', 'Phân định Vịnh Bắc Bộ'], [provinceBorderColor, 'Ranh giới tỉnh, bờ biển']].forEach(([c, t], i) => {
      ctx.fillStyle = c; ctx.fillRect(42 + i * 46, 273, 6, 1.6); text(t, 50 + i * 46, 275, 3, 'left');
    });
    if (isVn34) {
      ctx.fillStyle = ISLAND_TONES['hoang-sa']; ctx.fillRect(72, 278.7, 3.5, 2.2);
      ctx.fillStyle = ISLAND_TONES['truong-sa']; ctx.fillRect(76.3, 278.7, 3.5, 2.2);
    } else {
      line([[[72, 280], [80, 280]].map(([x, y]) => fromMm(x, y))], '#17675e', 0.55, [2, 1.2]);
    }
    text('Vùng nhận diện quần đảo trên bản đồ học tập', 83, 281, 3, 'left', '#17675e');
    text(edition === 'vn34' ? 'Natural Earth · GeoVN · Mapzen · Nghị quyết 202/2025/QH15' :
      'Natural Earth · GeoVN · Mapzen', 105, 286, 3, 'center', '#4a646c');
  }

  /** Vẽ lên canvas bất kỳ (trải kín 210 x 297 mm). */
  function drawTo(ctx, w, h) {
    if (!cache) {
      cache = document.createElement('canvas');
      cache.width = 1680; cache.height = 2376; // 8 điểm/mm
      const c = cache.getContext('2d');
      c.scale(8, 8); draw(c);
    }
    ctx.drawImage(cache, 0, 0, w, h);
  }

  PRESETS.vn63 = {
    id: 'vn63', a4: true, title: '', subject: 'Địa lý Việt Nam', badge: 'ĐỊA LÝ • VIỆT NAM',
    scaleLabel: 'Độ cao 5 bậc', bgUrl: '', summary_vi: 'Bản đồ Việt Nam 63 tỉnh, thành trước sắp xếp năm 2025.',
    metaLabels: ['Địa hình', 'Độ dốc', 'Địa giới'], pois: []
  };
  PRESETS.vn34 = {
    ...PRESETS.vn63, id: 'vn34', title: 'Bản đồ Việt Nam 34 tỉnh, thành',
    summary_vi: 'Bản đồ Việt Nam 34 tỉnh, thành sau sắp xếp năm 2025.', pois: []
  };
  root.TouchAudioVnMap = {
    selectEdition, setProvince, nearestFollow, followMarks, followLabel, followKey: () => current?.id || (edition === 'vn34' ? 'VN34' : 'VN'),
    provinceAt, edgeAlong, levelAt, poiAt, drawTo, toMm, project,
    get province() { return current; },
    // Mỗi tỉnh một số tờ cố định (theo thứ tự trong dữ liệu)
    sheetOf: id => 8 + editions.vn63.findIndex(p => p.id === id),
    provinceOfSheet: n => (n >= 8 && editions.vn63[n - 8] ? editions.vn63[n - 8].id : null),
    list: editions.vn63.map(p => ({ id: p.id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    speech: () => [...editions.vn63.map(p => `${p.name}.`), ...Array.from(provincePois.values(), p => p.description_vi),
      ...archipelagos.map(p => provincePoi(p).description_vi),
      ...D.places.map(p => `${p.name}. ${p.text}`),
      ...editions.vn63.map(p => `Bản đồ ${p.name} phóng to.`), ...Object.values(editions).flat().map(p => `Giáp ${p.name}.`),
      'Giáp Trung Quốc.', 'Giáp Lào.', 'Giáp Campuchia.', 'Giáp biển.', 'Đã dò gần hết đường viền.',
      'Đã bật dò đường viền.', 'Đã tắt dò đường viền.', 'Bản đồ Việt Nam 63 tỉnh, thành.',
      PRESETS.vn63.summary_vi, 'Bản đồ Việt Nam 34 tỉnh, thành.', PRESETS.vn34.summary_vi]
  };
  setProvince(null);
})(typeof window !== 'undefined' ? window : globalThis);
