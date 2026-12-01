/**
 * DÒ ĐƯỜNG VIỀN BẰNG RUNG - js/border-follow.js
 * Đúng trên viền: rung liền. Lệch ra: rung từng nhịp, càng xa càng thưa và yếu. Xa hơn: ngừng rung.
 * Tiếng bíp CHỈ HƯỚNG cần đưa tay tới: tai trái/phải = sang trái/phải; cao/thấp = lên/xuống.
 * Trên viền: hướng tới đoạn phía trước chưa dò. Lệch ra: hướng quay lại viền. Nên đeo tai nghe.
 * Chỉ dùng kiểu BUZZ/CLICK (không chặn firmware) nên KHÔNG cần nạp lại Arduino.
 */
(function (root) {
  'use strict';
  const ON_MM = 2, OFF_MM = 3, NEAR_MM = 8; // vào viền < 2 mm, rời viền > 3 mm để khỏi chập chờn

  /** Kiểu rung theo khoảng cách. every: ms giữa hai lệnh; pwm 0 = không rung. */
  function feel(on, dist, kind) {
    if (on) {
      if (kind === 'coast') return { pwm: 75, dur: 70, every: 150 };  // bờ biển: rung lăn tăn
      return { pwm: 100, dur: 200, every: 120 };                       // biên giới: rung liền
    }
    if (dist > NEAR_MM) return { pwm: 0, dur: 0, every: 1200 };
    const t = Math.max(0, (dist - ON_MM) / (NEAR_MM - ON_MM));
    return { pwm: Math.round(85 - 25 * t), dur: 60, every: Math.round(260 + 440 * t) };
  }

  const CUE_MS = 180;

  /** Tiếng chỉ hướng (dx, dy): trái/phải theo tai, lên/xuống theo cao độ liên tục 280-1120 Hz. */
  function cue(dx, dy, dist) {
    const ux = dx / (dist || 1), uy = dy / (dist || 1);
    return { pan: Math.max(-1, Math.min(1, ux)), freq: Math.round(560 * 2 ** -uy) };
  }

  function createFollower(map) {
    let on = false, next = 0, nextCue = 0, prev = null, hx = 0, hy = 0, key = null, marks = [], seen = 0, label = '', labelSince = 0, spoken = '', done = false;
    function reset() {
      key = map.followKey();
      marks = map.followMarks().map(([x, y]) => ({ x, y, hit: false }));
      on = false; next = 0; nextCue = 0; prev = null; hx = hy = 0; seen = 0; label = spoken = ''; done = false;
    }
    // Điểm nên hướng tới: đoạn viền gần phía trước chưa dò, ưu tiên cùng hướng tay đang đi
    function target(x, y, n) {
      let best = null, score = -Infinity;
      const reach = Math.max(8, n.dist + 4);
      for (const m of marks) {
        if (m.hit) continue;
        const dx = m.x - x, dy = m.y - y, d = Math.hypot(dx, dy);
        if (d > reach || d < 2.5) continue;
        const s = -d + 2.5 * ((dx * hx + dy * hy) / d);
        if (s > score) { score = s; best = m; }
      }
      if (best) return best;
      if (n.dist > ON_MM) return n;
      // Quanh đây dò hết rồi: chỉ tới đoạn chưa dò gần nhất, dù ở xa
      let d0 = Infinity;
      for (const m of marks) if (!m.hit) { const d = Math.hypot(m.x - x, m.y - y); if (d < d0) { d0 = d; best = m; } }
      return best;
    }
    /** Trả về {on, dist, kind, percent, pulse?, cue?, say?}; pulse/cue chỉ có ở thời điểm cần phát. */
    function step(x, y, now) {
      if (key !== map.followKey()) reset();
      const n = map.nearestFollow(x, y);
      if (!n) return null;
      if (prev) { hx = hx * 0.85 + (x - prev.x); hy = hy * 0.85 + (y - prev.y); const l = Math.hypot(hx, hy); if (l > 1) { hx /= l; hy /= l; } }
      prev = { x, y };
      on = n.dist <= (on ? OFF_MM : ON_MM);
      const out = { on, dist: n.dist, kind: n.kind };
      if (on) {
        for (const m of marks) if (!m.hit && Math.hypot(m.x - x, m.y - y) <= OFF_MM + 0.5) { m.hit = true; seen++; }
        const l = map.followLabel(n);
        if (l !== label) { label = l; labelSince = now; }
        // Chỉ đọc khi đã ở yên trên đoạn đó một lúc, để không đọc liên tục ở ngã ba ranh giới
        else if (l && l !== spoken && now - labelSince > 500) { spoken = l; out.say = l; }
      }
      out.percent = marks.length ? Math.round((seen / marks.length) * 100) : 0;
      if (!done && out.percent >= 95) { done = true; out.say = 'Đã dò gần hết đường viền.'; }
      const f = feel(on, n.dist, n.kind);
      if (now >= next) {
        next = now + f.every;
        if (f.pwm) out.pulse = f;
      } else if (now + f.every < next) next = now + f.every; // lại gần viền -> không chờ nhịp thưa cũ
      if (now >= nextCue) {
        nextCue = now + (n.dist > NEAR_MM ? 700 : CUE_MS);
        const g = target(x, y, n);
        if (g) out.cue = cue(g.x - x, g.y - y, Math.hypot(g.x - x, g.y - y));
      }
      return out;
    }
    return { step, reset, marks: () => marks };
  }

  root.TouchAudioBorder = { feel, cue, createFollower, ON_MM, OFF_MM, NEAR_MM };
})(typeof window !== 'undefined' ? window : globalThis);
