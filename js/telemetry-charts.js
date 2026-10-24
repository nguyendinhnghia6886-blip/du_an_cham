/**
 * ============================================================================
 * MODULE 7: BẢN ĐỒ NHIỆT LƯU VẾT & BIỂU ĐỒ TELEMETRY (js/telemetry-charts.js)
 * Hiển thị 3 lớp xử lý ảnh, bản đồ nhiệt đường đi ngón tay và biểu đồ 60 FPS
 * ============================================================================
 */

(function () {
  'use strict';

  const state = window.TouchAudioState;
  const { rgbCanvas, binaryCanvas, grayCanvas } = window.TouchAudioCanvases;

  function renderInspectorCanvases() {
    const cRgb = document.getElementById('inspCanvasRgb');
    const cBin = document.getElementById('inspCanvasBinary');
    const cGray = document.getElementById('inspCanvasGray');

    if (cRgb) cRgb.getContext('2d').drawImage(rgbCanvas, 0, 0, cRgb.width, cRgb.height);
    if (cBin) cBin.getContext('2d').drawImage(binaryCanvas, 0, 0, cBin.width, cBin.height);
    if (cGray) cGray.getContext('2d').drawImage(grayCanvas, 0, 0, cGray.width, cGray.height);

    renderTrajectoryHeatmap();
  }

  function renderTrajectoryHeatmap() {
    const hCanvas = document.getElementById('trajectoryHeatmapCanvas');
    if (!hCanvas) return;
    const ctx = hCanvas.getContext('2d');
    ctx.clearRect(0, 0, hCanvas.width, hCanvas.height);

    ctx.globalAlpha = 0.45;
    ctx.drawImage(rgbCanvas, 0, 0, hCanvas.width, hCanvas.height);
    ctx.globalAlpha = 1.0;

    const pts =
      state.trajectory.length > 0
        ? state.trajectory
        : [
            { x_mm: 52, y_mm: 78 },
            { x_mm: 82, y_mm: 102 },
            { x_mm: 113.4, y_mm: 124.7 },
            { x_mm: 138, y_mm: 175 },
            { x_mm: 68, y_mm: 235 }
          ];

    pts.forEach(pt => {
      const x = (pt.x_mm / 210) * hCanvas.width;
      const y = (pt.y_mm / 297) * hCanvas.height;
      const g = ctx.createRadialGradient(x, y, 2, x, y, 22);
      g.addColorStop(0, 'rgba(255, 185, 95, 0.55)');
      g.addColorStop(0.5, 'rgba(56, 189, 248, 0.25)');
      g.addColorStop(1, 'rgba(6, 14, 32, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 22, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.strokeStyle = '#8ed5ff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    pts.forEach((pt, i) => {
      const x = (pt.x_mm / 210) * hCanvas.width;
      const y = (pt.y_mm / 297) * hCanvas.height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    const statDist = document.getElementById('statTotalDistance');
    const statDwells = document.getElementById('statPoiDwells');
    const statBounds = document.getElementById('statBoundaryHits');
    if (statDist) statDist.textContent = `${Math.round(state.totalDistanceMm || 428)} mm`;
    if (statDwells) statDwells.textContent = String(state.poiDwellCount || 4);
    if (statBounds) statBounds.textContent = String(state.boundaryCrossCount || 19);
  }

  function renderTelemetryCharts() {
    const chartCanvas = document.getElementById('telemetryLineChart');
    if (!chartCanvas) return;
    const ctx = chartCanvas.getContext('2d');
    const w = chartCanvas.width;
    const h = chartCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(135, 146, 154, 0.15)';
    ctx.lineWidth = 1;
    for (let y = 20; y < h; y += 35) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    function drawSeries(arr, minVal, maxVal, color) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      arr.forEach((v, i) => {
        const x = (i / Math.max(1, arr.length - 1)) * (w - 20) + 10;
        const norm = (v - minVal) / Math.max(1, maxVal - minVal);
        const y = h - 14 - norm * (h - 28);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    drawSeries(state.telemetryHistory.freq, 400, 920, '#38bdf8');
    drawSeries(state.telemetryHistory.pwm, 0, 100, '#ffb95f');
    drawSeries(state.telemetryHistory.latency, 0, 40, '#56e5a9');
  }

  window.TouchAudioCharts = {
    renderInspectorCanvases,
    renderTrajectoryHeatmap,
    renderTelemetryCharts
  };
})();

