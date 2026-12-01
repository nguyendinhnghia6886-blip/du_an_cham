/**
 * TÌM ĐẦU NGÓN TAY THEO MÀU - js/finger-detector.js
 * Lọc HSV (dải màu được phép vòng qua 0/180 -> dùng được bao ngón MÀU ĐỎ), lấy vùng liền lớn nhất,
 * rồi lấy ĐẦU NGÓN thay vì tâm vùng màu.
 */
(function (root) {
  'use strict';
  const HG = root.TouchAudioHomography;

  function hueDistance(a, b) { const d = Math.abs(a - b) % 180; return d > 90 ? 180 - d : d; }

  function matches(r, g, b, f) {
    const max = r > g ? (r > b ? r : b) : g > b ? g : b;
    if (max < f.valMin) return false;
    const d = max - (r < g ? (r < b ? r : b) : g < b ? g : b);
    if (d === 0 || d * 255 < f.satMin * max) return false;
    let hue = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hue *= 30; if (hue < 0) hue += 180;
    return hueDistance(hue, f.hueCenter) <= f.hueWidth;
  }

  /**
   * toMm: homography pixel->mm. Tay đưa vào từ mép DƯỚI tờ giấy, nên đầu ngón là phía y nhỏ nhất.
   * Trả về {x, y (mm), area (px)} hoặc null.
   */
  function find(rgba, w, h, f, toMm, step = 2) {
    const gw = Math.floor(w / step), gh = Math.floor(h / step), on = new Uint8Array(gw * gh);
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++) {
        const i = (y * step * w + x * step) * 4;
        if (matches(rgba[i], rgba[i + 1], rgba[i + 2], f)) on[y * gw + x] = 1;
      }
    let best = null;
    const stack = [];
    for (let s = 0; s < on.length; s++) {
      if (!on[s]) continue;
      const blob = []; on[s] = 0; stack.push(s);
      while (stack.length) {
        const i = stack.pop(), x = i % gw, y = (i / gw) | 0;
        blob.push(i);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= gw || Y >= gh) continue;
          const j = Y * gw + X;
          if (on[j]) { on[j] = 0; stack.push(j); }
        }
      }
      if (!best || blob.length > best.length) best = blob;
    }
    const area = best ? best.length * step * step : 0;
    if (!best || best.length < 20) return null;

    const P = best.map(i => HG.apply(toMm, (i % gw) * step + 0.5, ((i / gw) | 0) * step + 0.5));
    let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
    P.forEach(p => { mx += p.x; my += p.y; });
    mx /= P.length; my /= P.length;
    P.forEach(p => { xx += (p.x - mx) ** 2; xy += (p.x - mx) * (p.y - my); yy += (p.y - my) ** 2; });
    const th = 0.5 * Math.atan2(2 * xy, xx - yy), disc = Math.hypot(xx - yy, 2 * xy);
    const ratio = Math.sqrt((xx + yy + disc) / Math.max(1e-6, xx + yy - disc));
    // Vùng dài -> theo trục ngón; vùng tròn -> hướng thẳng lên trên
    let dx = 0, dy = -1;
    if (ratio > 1.4) { dx = Math.cos(th); dy = Math.sin(th); if (dy > 0) { dx = -dx; dy = -dy; } }
    const along = P.map(p => (p.x - mx) * dx + (p.y - my) * dy).sort((a, b) => a - b);
    const tip = along[Math.floor(along.length * 0.985)] - (f.tipInsetMm || 0);
    return { x: mx + dx * tip, y: my + dy * tip, area };
  }

  /** Bộ lọc One Euro: đứng yên thì mượt, di nhanh thì ít trễ. t tính bằng giây. */
  function createSmoother(minCut = 1.5, beta = 0.05) {
    let last = null;
    const alpha = (cut, dt) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
    return {
      reset() { last = null; },
      push(x, y, t) {
        if (!last || t - last.t > 0.3) { last = { x, y, dx: 0, dy: 0, t }; return { x, y }; }
        const dt = Math.max(0.004, t - last.t), ad = alpha(1, dt);
        const dx = last.dx + ad * ((x - last.x) / dt - last.dx), dy = last.dy + ad * ((y - last.y) / dt - last.dy);
        const a = alpha(minCut + beta * Math.hypot(dx, dy), dt);
        last = { x: last.x + a * (x - last.x), y: last.y + a * (y - last.y), dx, dy, t };
        return { x: last.x, y: last.y };
      }
    };
  }

  root.TouchAudioFinger = { find, matches, hueDistance, createSmoother };
})(typeof window !== 'undefined' ? window : globalThis);
