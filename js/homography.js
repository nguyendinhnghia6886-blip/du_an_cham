/**
 * BIẾN ĐỔI PHỐI CẢNH (HOMOGRAPHY) THẬT - js/homography.js
 * Bình phương tối thiểu từ >= 4 cặp điểm, chuẩn hóa Hartley. Dùng được ở trình duyệt và Node.
 */
(function (root) {
  'use strict';

  function apply(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    return { x: (H[0] * x + H[1] * y + H[2]) / w, y: (H[3] * x + H[4] * y + H[5]) / w };
  }

  function mul(A, B) {
    const C = new Array(9);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[c + 3] + A[r * 3 + 2] * B[c + 6];
    return C;
  }

  function invert(m) {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
    const det = a * A + b * B + c * C;
    if (!isFinite(det) || Math.abs(det) < 1e-18) return null;
    return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / det);
  }

  function normalizer(pts) {
    let mx = 0, my = 0, d = 0;
    pts.forEach(p => { mx += p.x; my += p.y; });
    mx /= pts.length; my /= pts.length;
    pts.forEach(p => { d += Math.hypot(p.x - mx, p.y - my); });
    const s = (Math.SQRT2 * pts.length) / (d || 1);
    return [s, 0, -s * mx, 0, s, -s * my, 0, 0, 1];
  }

  // Giải hệ 8x8 bằng khử Gauss có chọn trụ
  function solve8(A, b) {
    const n = 8;
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      if (Math.abs(A[p][i]) < 1e-10) return null;
      [A[i], A[p]] = [A[p], A[i]];
      [b[i], b[p]] = [b[p], b[i]];
      for (let r = i + 1; r < n; r++) {
        const k = A[r][i] / A[i][i];
        for (let c = i; c < n; c++) A[r][c] -= k * A[i][c];
        b[r] -= k * b[i];
      }
    }
    for (let i = n - 1; i >= 0; i--) {
      for (let c = i + 1; c < n; c++) b[i] -= A[i][c] * b[c];
      b[i] /= A[i][i];
    }
    return b;
  }

  /** Trả về ma trận H (9 số) biến src -> dst, hoặc null nếu các điểm suy biến. */
  function find(src, dst) {
    if (src.length < 4 || src.length !== dst.length) return null;
    const Ts = normalizer(src), Td = normalizer(dst);
    const A = Array.from({ length: 8 }, () => new Array(8).fill(0));
    const b = new Array(8).fill(0);
    const add = (row, v) => {
      for (let i = 0; i < 8; i++) {
        b[i] += row[i] * v;
        for (let j = 0; j < 8; j++) A[i][j] += row[i] * row[j];
      }
    };
    src.forEach((p, k) => {
      const s = apply(Ts, p.x, p.y), d = apply(Td, dst[k].x, dst[k].y);
      add([s.x, s.y, 1, 0, 0, 0, -s.x * d.x, -s.y * d.x], d.x);
      add([0, 0, 0, s.x, s.y, 1, -s.x * d.y, -s.y * d.y], d.y);
    });
    const h = solve8(A, b);
    if (!h || !h.every(isFinite)) return null;
    const H = mul(invert(Td), mul([...h, 1], Ts));
    return invert(H) ? H : null;
  }

  /** Sai số RMS (đơn vị của dst) khi chiếu src qua H. */
  function rms(H, src, dst) {
    let s = 0;
    src.forEach((p, i) => {
      const q = apply(H, p.x, p.y);
      s += (q.x - dst[i].x) ** 2 + (q.y - dst[i].y) ** 2;
    });
    return Math.sqrt(s / src.length);
  }

  root.TouchAudioHomography = { find, apply, invert, mul, rms };
})(typeof window !== 'undefined' ? window : globalThis);
