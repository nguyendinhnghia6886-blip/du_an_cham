/**
 * ============================================================================
 * MODULE 5: XỬ LÝ BẢN ĐỒ ĐA LỚP & VẼ BÀN LÀM VIỆC (js/map-layers.js)
 * Quản lý 3 lớp dữ liệu: Lớp RGB gốc, Lớp Biên nhị phân Sobel 50ms, Lớp Độ xám
 * ============================================================================
 */

(function () {
  'use strict';

  const state = window.TouchAudioState;
  const PRESETS = window.TouchAudioPresets;
  const { MAP_W, MAP_H, rgbCanvas, rgbCtx, binaryCanvas, binaryCtx, grayCanvas, grayCtx } =
    window.TouchAudioCanvases;

  function mmToCanvas(x_mm, y_mm) {
    return {
      x: (x_mm / 210) * MAP_W,
      y: (y_mm / 297) * MAP_H
    };
  }

  function buildPresetLayers(presetId) {
    const preset = PRESETS[presetId] || PRESETS.himalaya;

    rgbCtx.clearRect(0, 0, MAP_W, MAP_H);
    binaryCtx.fillStyle = '#060e20';
    binaryCtx.fillRect(0, 0, MAP_W, MAP_H);
    grayCtx.fillStyle = '#101010';
    grayCtx.fillRect(0, 0, MAP_W, MAP_H);

    if (preset.a4) {
      // Bản đồ 63 tỉnh tra cứu bằng hình học; các lớp này chỉ để xem ở trang Phân tích
      window.TouchAudioVnMap.drawTo(rgbCtx, MAP_W, MAP_H);
      computeSobelAndGrayscaleFromRgb();
      return;
    }

    if (state.customImage && presetId === 'custom') {
      rgbCtx.drawImage(state.customImage, 0, 0, MAP_W, MAP_H);
      computeSobelAndGrayscaleFromRgb();
      return;
    }

    if (presetId === 'himalaya') {
      drawHimalayaLayers(preset);
    } else if (presetId === 'vietnam') {
      drawVietnamLayers(preset);
    } else if (presetId === 'math_cubic') {
      drawMathCubicLayers();
    } else if (presetId === 'physics_circuit') {
      drawPhysicsCircuitLayers();
    }

    if (window.TouchAudioCharts) {
      window.TouchAudioCharts.renderInspectorCanvases();
    }
  }

  function drawHimalayaLayers(preset) {
    const bgGrad = grayCtx.createLinearGradient(0, 0, 0, MAP_H);
    bgGrad.addColorStop(0, '#888888');
    bgGrad.addColorStop(0.55, '#b0b0b0');
    bgGrad.addColorStop(1, '#222222');
    grayCtx.fillStyle = bgGrad;
    grayCtx.fillRect(0, 0, MAP_W, MAP_H);

    preset.pois.forEach(p => {
      const pt = mmToCanvas(p.x_mm, p.y_mm);
      const rad = (p.radius_mm / 210) * MAP_W * 2.8;
      const g = grayCtx.createRadialGradient(pt.x, pt.y, 2, pt.x, pt.y, rad);
      const v = Math.round(p.elevationNorm * 255);
      g.addColorStop(0, `rgb(${v},${v},${v})`);
      g.addColorStop(1, 'rgba(40,40,40,0)');
      grayCtx.fillStyle = g;
      grayCtx.beginPath();
      grayCtx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
      grayCtx.fill();
    });

    const rgbGrad = rgbCtx.createLinearGradient(0, 0, MAP_W, MAP_H);
    rgbGrad.addColorStop(0, '#09192f');
    rgbGrad.addColorStop(0.5, '#102542');
    rgbGrad.addColorStop(1, '#071224');
    rgbCtx.fillStyle = rgbGrad;
    rgbCtx.fillRect(0, 0, MAP_W, MAP_H);

    const ridgeCenters = [
      { x: 345, y: 151, rings: 6, maxR: 155 },
      { x: 148, y: 92, rings: 5, maxR: 115 },
      { x: 463, y: 82, rings: 4, maxR: 120 }
    ];

    ridgeCenters.forEach(rc => {
      for (let i = 1; i <= rc.rings; i++) {
        const r = (rc.maxR / rc.rings) * i;
        rgbCtx.strokeStyle = i <= 2 ? 'rgba(255, 185, 95, 0.65)' : 'rgba(56, 189, 248, 0.42)';
        rgbCtx.lineWidth = i === 1 ? 2.2 : 1.3;
        rgbCtx.beginPath();
        for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.15) {
          const wobble = Math.sin(a * 5 + i) * 6 + Math.cos(a * 3 - i) * 4;
          const px = rc.x + Math.cos(a) * (r + wobble) * 1.25;
          const py = rc.y + Math.sin(a) * (r + wobble) * 0.78;
          if (a === 0) rgbCtx.moveTo(px, py);
          else rgbCtx.lineTo(px, py);
        }
        rgbCtx.stroke();

        binaryCtx.strokeStyle = '#ffffff';
        binaryCtx.lineWidth = 3;
        binaryCtx.beginPath();
        for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.15) {
          const wobble = Math.sin(a * 5 + i) * 6 + Math.cos(a * 3 - i) * 4;
          const px = rc.x + Math.cos(a) * (r + wobble) * 1.25;
          const py = rc.y + Math.sin(a) * (r + wobble) * 0.78;
          if (a === 0) binaryCtx.moveTo(px, py);
          else binaryCtx.lineTo(px, py);
        }
        binaryCtx.stroke();
      }
    });

    rgbCtx.strokeStyle = '#ffb95f';
    rgbCtx.lineWidth = 3;
    rgbCtx.beginPath();
    rgbCtx.moveTo(60, 65);
    rgbCtx.bezierCurveTo(180, 95, 290, 145, 560, 175);
    rgbCtx.stroke();

    binaryCtx.strokeStyle = '#ffffff';
    binaryCtx.lineWidth = 4;
    binaryCtx.beginPath();
    binaryCtx.moveTo(60, 65);
    binaryCtx.bezierCurveTo(180, 95, 290, 145, 560, 175);
    binaryCtx.stroke();
  }

  function drawVietnamLayers(preset) {
    const seaGrad = rgbCtx.createLinearGradient(0, 0, MAP_W, MAP_H);
    seaGrad.addColorStop(0, '#07172c');
    seaGrad.addColorStop(1, '#041022');
    rgbCtx.fillStyle = seaGrad;
    rgbCtx.fillRect(0, 0, MAP_W, MAP_H);

    grayCtx.fillStyle = 'rgb(35,35,35)';
    grayCtx.fillRect(0, 0, MAP_W, MAP_H);

    const vnPath = [
      [155, 28], [235, 24], [295, 48], [285, 85], [248, 108],
      [285, 148], [345, 185], [358, 235], [335, 285], [265, 315],
      [215, 342], [195, 318], [235, 280], [292, 238], [278, 192],
      [225, 145], [202, 105], [150, 75], [140, 45]
    ];

    rgbCtx.fillStyle = 'rgba(48, 200, 143, 0.22)';
    rgbCtx.strokeStyle = '#56e5a9';
    rgbCtx.lineWidth = 3;
    rgbCtx.beginPath();
    vnPath.forEach(([x, y], i) => (i === 0 ? rgbCtx.moveTo(x, y) : rgbCtx.lineTo(x, y)));
    rgbCtx.closePath();
    rgbCtx.fill();
    rgbCtx.stroke();

    binaryCtx.strokeStyle = '#ffffff';
    binaryCtx.lineWidth = 4;
    binaryCtx.beginPath();
    vnPath.forEach(([x, y], i) => (i === 0 ? binaryCtx.moveTo(x, y) : binaryCtx.lineTo(x, y)));
    binaryCtx.closePath();
    binaryCtx.stroke();

    grayCtx.fillStyle = 'rgb(135,135,135)';
    grayCtx.beginPath();
    vnPath.forEach(([x, y], i) => (i === 0 ? grayCtx.moveTo(x, y) : grayCtx.lineTo(x, y)));
    grayCtx.closePath();
    grayCtx.fill();

    const islands = [
      { x: 481, y: 160, r: 32 },
      { x: 512, y: 271, r: 36 }
    ];
    islands.forEach(isl => {
      rgbCtx.strokeStyle = '#ffb95f';
      rgbCtx.fillStyle = 'rgba(255, 185, 95, 0.18)';
      rgbCtx.lineWidth = 2.2;
      rgbCtx.setLineDash([5, 4]);
      rgbCtx.beginPath();
      rgbCtx.arc(isl.x, isl.y, isl.r, 0, Math.PI * 2);
      rgbCtx.fill();
      rgbCtx.stroke();
      rgbCtx.setLineDash([]);

      binaryCtx.strokeStyle = '#ffffff';
      binaryCtx.lineWidth = 3.5;
      binaryCtx.beginPath();
      binaryCtx.arc(isl.x, isl.y, isl.r, 0, Math.PI * 2);
      binaryCtx.stroke();

      grayCtx.fillStyle = 'rgb(195,195,195)';
      grayCtx.beginPath();
      grayCtx.arc(isl.x, isl.y, isl.r, 0, Math.PI * 2);
      grayCtx.fill();
    });

    preset.pois.forEach(p => {
      const pt = mmToCanvas(p.x_mm, p.y_mm);
      const rad = 45;
      const g = grayCtx.createRadialGradient(pt.x, pt.y, 2, pt.x, pt.y, rad);
      const v = Math.round(p.elevationNorm * 255);
      g.addColorStop(0, `rgb(${v},${v},${v})`);
      g.addColorStop(1, 'rgba(100,100,100,0)');
      grayCtx.fillStyle = g;
      grayCtx.beginPath();
      grayCtx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
      grayCtx.fill();
    });
  }

  function drawMathCubicLayers() {
    rgbCtx.fillStyle = '#071122';
    rgbCtx.fillRect(0, 0, MAP_W, MAP_H);

    const gGrad = grayCtx.createLinearGradient(0, 0, 0, MAP_H);
    gGrad.addColorStop(0, '#ffffff');
    gGrad.addColorStop(0.5, '#808080');
    gGrad.addColorStop(1, '#151515');
    grayCtx.fillStyle = gGrad;
    grayCtx.fillRect(0, 0, MAP_W, MAP_H);

    const cx = MAP_W / 2;
    const cy = MAP_H / 2;
    const scaleX = 91;
    const scaleY = 36;

    rgbCtx.strokeStyle = 'rgba(142, 213, 255, 0.45)';
    rgbCtx.lineWidth = 2;
    rgbCtx.beginPath();
    rgbCtx.moveTo(0, cy);
    rgbCtx.lineTo(MAP_W, cy);
    rgbCtx.moveTo(cx, 0);
    rgbCtx.lineTo(cx, MAP_H);
    rgbCtx.stroke();

    binaryCtx.strokeStyle = '#999999';
    binaryCtx.lineWidth = 2;
    binaryCtx.beginPath();
    binaryCtx.moveTo(0, cy);
    binaryCtx.lineTo(MAP_W, cy);
    binaryCtx.moveTo(cx, 0);
    binaryCtx.lineTo(cx, MAP_H);
    binaryCtx.stroke();

    rgbCtx.strokeStyle = '#ffb95f';
    rgbCtx.lineWidth = 4;
    rgbCtx.beginPath();

    binaryCtx.strokeStyle = '#ffffff';
    binaryCtx.lineWidth = 5;
    binaryCtx.beginPath();

    let first = true;
    for (let px = 80; px <= MAP_W - 80; px += 2) {
      const x = (px - cx) / scaleX;
      const y = x * x * x - 3 * x;
      const py = cy - y * scaleY;
      if (py >= -20 && py <= MAP_H + 20) {
        if (first) {
          rgbCtx.moveTo(px, py);
          binaryCtx.moveTo(px, py);
          first = false;
        } else {
          rgbCtx.lineTo(px, py);
          binaryCtx.lineTo(px, py);
        }
      }
    }
    rgbCtx.stroke();
    binaryCtx.stroke();
  }

  function drawPhysicsCircuitLayers() {
    rgbCtx.fillStyle = '#071224';
    rgbCtx.fillRect(0, 0, MAP_W, MAP_H);

    grayCtx.fillStyle = 'rgb(30,30,30)';
    grayCtx.fillRect(0, 0, MAP_W, MAP_H);

    const left = 128;
    const right = 512;
    const top = 78;
    const bottom = 284;

    rgbCtx.strokeStyle = '#38bdf8';
    rgbCtx.lineWidth = 4;
    rgbCtx.strokeRect(left, top, right - left, bottom - top);

    binaryCtx.strokeStyle = '#ffffff';
    binaryCtx.lineWidth = 6;
    binaryCtx.strokeRect(left, top, right - left, bottom - top);

    grayCtx.lineWidth = 18;
    grayCtx.strokeStyle = 'rgb(245,245,245)';
    grayCtx.beginPath();
    grayCtx.moveTo(left, bottom);
    grayCtx.lineTo(left, top);
    grayCtx.lineTo(right, top);
    grayCtx.stroke();

    grayCtx.strokeStyle = 'rgb(165,165,165)';
    grayCtx.beginPath();
    grayCtx.moveTo(right, top);
    grayCtx.lineTo(right, bottom);
    grayCtx.stroke();

    grayCtx.strokeStyle = 'rgb(75,75,75)';
    grayCtx.beginPath();
    grayCtx.moveTo(right, bottom);
    grayCtx.lineTo(left, bottom);
    grayCtx.stroke();
  }

  function computeSobelAndGrayscaleFromRgb() {
    const imgData = rgbCtx.getImageData(0, 0, MAP_W, MAP_H);
    const src = imgData.data;
    const grayImg = grayCtx.createImageData(MAP_W, MAP_H);
    const binImg = binaryCtx.createImageData(MAP_W, MAP_H);
    const gData = grayImg.data;
    const bData = binImg.data;

    const lum = new Float32Array(MAP_W * MAP_H);
    for (let i = 0; i < MAP_W * MAP_H; i++) {
      const idx = i * 4;
      const val = 0.299 * src[idx] + 0.587 * src[idx + 1] + 0.114 * src[idx + 2];
      lum[i] = val;
      gData[idx] = gData[idx + 1] = gData[idx + 2] = val;
      gData[idx + 3] = 255;
    }

    for (let y = 1; y < MAP_H - 1; y++) {
      for (let x = 1; x < MAP_W - 1; x++) {
        const i = y * MAP_W + x;
        const gx =
          -lum[i - MAP_W - 1] +
          lum[i - MAP_W + 1] -
          2 * lum[i - 1] +
          2 * lum[i + 1] -
          lum[i + MAP_W - 1] +
          lum[i + MAP_W + 1];
        const gy =
          -lum[i - MAP_W - 1] -
          2 * lum[i - MAP_W] -
          lum[i - MAP_W + 1] +
          lum[i + MAP_W - 1] +
          2 * lum[i + MAP_W] +
          lum[i + MAP_W + 1];
        const mag = Math.sqrt(gx * gx + gy * gy);
        const edge = mag > 95 ? 255 : 0;
        const idx = i * 4;
        bData[idx] = edge ? 255 : 6;
        bData[idx + 1] = edge ? 255 : 14;
        bData[idx + 2] = edge ? 255 : 32;
        bData[idx + 3] = 255;
      }
    }

    grayCtx.putImageData(grayImg, 0, 0);
    binaryCtx.putImageData(binImg, 0, 0);
    if (window.TouchAudioCharts) {
      window.TouchAudioCharts.renderInspectorCanvases();
    }
  }

  function renderWorkspaceCanvas() {
    const canvas = document.getElementById('workspaceMapCanvas');
    if (!canvas) return;
    const preset = PRESETS[state.activePresetId] || PRESETS.himalaya;
    // Bản đồ A4 dọc hiện đúng tỉ lệ; chế độ camera và các bài khác giữ khung 16:9
    const tall = !!preset.a4 && state.trackingMode === 'simulation';
    const vp = document.getElementById('mapViewport');
    vp?.classList.toggle('vn34-preview', tall && preset.id === 'vn34');
    if (vp && vp.style.aspectRatio !== (tall ? '210 / 297' : '16 / 9')) {
      vp.style.aspectRatio = tall ? '210 / 297' : '16 / 9';
      canvas.width = tall ? 1050 : 640;
      canvas.height = tall ? 1485 : 360;
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const bgDiv = document.getElementById('mapBgImage');
    if (bgDiv) {
      if (preset.bgUrl && state.trackingMode === 'simulation') {
        bgDiv.style.backgroundImage = `url('${preset.bgUrl}')`;
        bgDiv.style.opacity = '0.55';
      } else {
        bgDiv.style.backgroundImage = 'none';
        bgDiv.style.opacity = '0';
      }
    }

    if (state.trackingMode === 'simulation') {
      if (tall) window.TouchAudioVnMap.drawTo(ctx, canvas.width, canvas.height);
      else ctx.drawImage(rgbCanvas, 0, 0, canvas.width, canvas.height);
    }

    // Ở chế độ camera, điểm mốc và vết được chiếu phối cảnh lên đúng tờ giấy trong hình
    const toCanvas = (x, y) => {
      const p = window.TouchAudioWebcam ? window.TouchAudioWebcam.mmToView(x, y) : { u: x / 210, v: y / 297 };
      return { px: p.u * canvas.width, py: p.v * canvas.height };
    };

    const c1 = state.corners[0];
    const c2 = state.corners[1];
    const c3 = state.corners[2];
    const c4 = state.corners[3];
    ctx.save();
    ctx.strokeStyle = state.alignCornersMode ? '#ffb95f' : 'rgba(86, 229, 169, 0.45)';
    ctx.lineWidth = state.alignCornersMode ? 2.5 : 1.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(c1.u * canvas.width, c1.v * canvas.height);
    ctx.lineTo(c2.u * canvas.width, c2.v * canvas.height);
    ctx.lineTo(c4.u * canvas.width, c4.v * canvas.height);
    ctx.lineTo(c3.u * canvas.width, c3.v * canvas.height);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    if (state.trajectory.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      state.trajectory.forEach((pt, idx) => {
        const { px, py } = toCanvas(pt.x_mm, pt.y_mm);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Phần viền đã dò được tô cam để giáo viên theo dõi
    if (preset.a4 && window.TouchAudioFollowMarks) {
      ctx.fillStyle = '#f08a00';
      for (const m of window.TouchAudioFollowMarks()) {
        if (!m.hit) continue;
        const { px, py } = toCanvas(m.x, m.y);
        ctx.fillRect(px - 3, py - 3, 6, 6);
      }
    }

    if (!preset.a4) preset.pois.forEach(poi => {
      const { px, py } = toCanvas(poi.x_mm, poi.y_mm);
      const edge = toCanvas(poi.x_mm + poi.radius_mm, poi.y_mm);
      const pr = Math.hypot(edge.px - px, edge.py - py);
      const isHovered = state.hoveredPoi && state.hoveredPoi.id === poi.id;

      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fillStyle = isHovered ? 'rgba(255, 185, 95, 0.25)' : 'rgba(56, 189, 248, 0.12)';
      ctx.fill();
      ctx.lineWidth = isHovered ? 2.5 : 1.5;
      ctx.strokeStyle = isHovered ? '#ffb95f' : 'rgba(142, 213, 255, 0.65)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = isHovered ? '#ffb95f' : '#56e5a9';
      ctx.fill();

      ctx.font = '700 11px "Space Grotesk", sans-serif';
      const label = `${poi.name} (${poi.valueLabel})`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(6, 14, 32, 0.85)';
      ctx.fillRect(px - tw / 2 - 6, py - pr - 22, tw + 12, 18);
      ctx.fillStyle = isHovered ? '#ffb95f' : '#dae2fd';
      ctx.fillText(label, px - tw / 2, py - pr - 9);
      ctx.restore();
    });
  }

  window.TouchAudioMap = {
    buildPresetLayers,
    computeSobelAndGrayscaleFromRgb,
    renderWorkspaceCanvas
  };
})();

