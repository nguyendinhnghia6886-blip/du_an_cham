/**
 * ============================================================================
 * MODULE 6: THEO DÕI NGÓN TAY QUA WEBCAM (js/webcam-tracker.js)
 * Camera -> 4 mã góc (hoặc 4 góc chỉnh tay) -> homography -> đầu ngón tay (mm trên A4)
 * ============================================================================
 */
(function () {
  'use strict';

  const state = window.TouchAudioState;
  const HG = window.TouchAudioHomography;
  const MK = window.TouchAudioMarkers;
  const FG = window.TouchAudioFinger;
  const MAX_W = 1280;
  const MARKER_EVERY_MS = 250; // dò mã nặng (~40 ms) nên không chạy mỗi khung
  const LOST_MS = 400;         // mất ngón lâu hơn mức này mới báo mất
  const A4 = [{ x: 0, y: 0 }, { x: 210, y: 0 }, { x: 0, y: 297 }, { x: 210, y: 297 }]; // C1..C4

  let stream = null;
  let lastVideoTime = -1, lastMarkerMs = -Infinity, lastSeenMs = 0, fingerVisible = false;
  let toMm = null;             // pixel khung xử lý -> mm
  let fpsCount = 0, fpsStart = 0;
  const smoother = FG.createSmoother();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  // Khung xem dùng object-contain (thấy trọn hình): camera không phải 16:9 sẽ có viền, phải quy đổi
  function viewScale() {
    const vp = document.getElementById('mapViewport');
    const va = vp && vp.clientHeight ? vp.clientWidth / vp.clientHeight : 16 / 9;
    const fa = canvas.width / canvas.height;
    return fa > va ? { sx: 1, sy: va / fa } : { sx: fa / va, sy: 1 };
  }
  function viewToFrame(u, v) {
    const c = viewScale();
    return { x: ((u - 0.5) / c.sx + 0.5) * canvas.width, y: ((v - 0.5) / c.sy + 0.5) * canvas.height };
  }
  function frameToView(x, y) {
    const c = viewScale();
    return { u: (x / canvas.width - 0.5) * c.sx + 0.5, v: (y / canvas.height - 0.5) * c.sy + 0.5 };
  }

  /** mm -> vị trí 0..1 trong khung xem. Chế độ mô phỏng: tờ A4 phủ kín khung. */
  function mmToView(x, y) {
    if (state.trackingMode === 'webcam' && toMm) {
      const p = HG.apply(HG.invert(toMm), x, y);
      return frameToView(p.x, p.y);
    }
    return { u: x / 210, v: y / 297 };
  }

  // Tay trần khi bộ nhận diện đã sẵn sàng; đang tải hoặc tải lỗi thì dùng bao màu
  const usingHand = () => state.fingerMode === 'hand' && window.TouchAudioHand && window.TouchAudioHand.status === 'ready';
  function handText() {
    if (state.fingerMode !== 'hand') return 'Nhận ngón: bao ngón tay màu';
    const s = window.TouchAudioHand ? window.TouchAudioHand.status : 'failed';
    return s === 'ready' ? 'Nhận ngón: tay trần'
      : s === 'loading' || s === 'idle' ? 'Đang tải bộ nhận diện tay trần… (tạm dùng bao màu)'
        : 'Không tải được bộ nhận diện tay trần (cần Internet) — đang dùng bao màu';
  }

  function setStatus() {
    const t = state.tracking;
    const base =
      state.trackingMode !== 'webcam'
        ? 'Mô phỏng (chuột / cảm ứng)'
        : t.source === 'markers'
          ? `Tờ ${t.sheet} • ${t.count}/4 mã • khớp ${t.rmsMm.toFixed(2)} mm`
          : t.source === 'held'
            ? 'Bị che mã — giữ vị trí tờ giấy gần nhất'
            : t.source === 'manual'
              ? '4 góc chỉnh tay (không đo được sai số)'
              : 'CHƯA THẤY MÃ GÓC — in tờ có mã hoặc chỉnh tay 4 góc';
    const text = state.trackingMode === 'webcam' ? `${base} • ${handText()}` : base;
    const set = (id, s) => { const el = document.getElementById(id); if (el && el.textContent !== s) el.textContent = s; };
    set('calibration-status', text);
    set('trackingStatus', text);
    set('anchorMatchText', t.source === 'markers' ? `${t.count}/4 mã` : t.source === 'manual' ? 'Chỉnh tay' : '—');
    set('cameraInfoText',
      state.trackingMode === 'webcam'
        ? `${canvas.width}×${canvas.height} @ ${t.fps || '—'} FPS • ${text}`
        : 'Mặt phẳng A4 tương tác (di chuột / cảm ứng hoặc webcam)');
    set('hwResolutionText', state.trackingMode === 'webcam' ? `${canvas.width}×${canvas.height}` : '—');
    set('trackingFpsText', state.trackingMode === 'webcam' ? `| ${t.fps || '—'} FPS` : '| —');
  }

  /** Dùng 4 góc người dùng kéo trên màn hình. */
  function useManualCorners() {
    const t = state.tracking;
    const H = HG.find(state.corners.map(c => viewToFrame(c.u, c.v)), A4);
    if (H) { toMm = H; t.source = 'manual'; t.sheet = null; smoother.reset(); }
    setStatus();
    return !!H;
  }

  /** Bỏ hiệu chuẩn, dò lại mã góc từ đầu. */
  function resetCalibration() {
    toMm = null;
    Object.assign(state.tracking, { source: 'none', sheet: null, count: 0, rmsMm: 0 });
    lastMarkerMs = -Infinity; smoother.reset();
    setStatus();
  }

  function updateFromMarkers(rgba, now) {
    lastMarkerMs = now;
    const t = state.tracking;
    const s = MK.solveSheet(MK.detect(rgba, canvas.width, canvas.height));
    if (s) {
      const changed = s.sheet !== t.sheet;
      toMm = s.toMm;
      Object.assign(t, { source: 'markers', sheet: s.sheet, count: s.count, rmsMm: s.rmsMm });
      const inv = HG.invert(toMm);
      state.corners.forEach((c, i) => {
        const p = HG.apply(inv, A4[i].x, A4[i].y);
        Object.assign(c, frameToView(p.x, p.y));
      });
      if (window.TouchAudioUpdateCorners) window.TouchAudioUpdateCorners();
      if (changed && window.TouchAudioSheetChanged) window.TouchAudioSheetChanged(s.sheet);
    } else if (t.source === 'markers') {
      t.source = 'held';
    }
    setStatus();
  }

  async function toggleTrackingSource() {
    const videoEl = document.getElementById('webcamVideo');
    const modeBtnText = document.getElementById('cameraSourceBtnText');
    const serial = window.TouchAudioSerial;
    const mapMod = window.TouchAudioMap;

    if (state.trackingMode === 'webcam') {
      if (stream) stream.getTracks().forEach(t => t.stop());
      stream = null;
      if (videoEl) { videoEl.srcObject = null; videoEl.classList.add('hidden'); }
      state.trackingMode = 'simulation';
      fingerVisible = false;
      resetCalibration();
      if (window.TouchAudioFingerLost) window.TouchAudioFingerLost();
      if (modeBtnText) modeBtnText.textContent = 'Bật Camera Thực Tế';
      if (serial) serial.appendSerialLog('CHẾ_ĐỘ_CAM: Đã chuyển sang Chế độ Mô phỏng Chuột / Cảm ứng.', 'text-primary');
      if (mapMod) mapMod.renderWorkspaceCanvas();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (serial) serial.appendSerialLog('LỖI_CAM: Trình duyệt không hỗ trợ truy cập Webcam.', 'text-error');
      return;
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'environment' },
        audio: false
      });
      if (videoEl) {
        videoEl.srcObject = stream;
        videoEl.classList.remove('hidden');
        await videoEl.play();
      }
      state.trackingMode = 'webcam';
      lastVideoTime = -1;
      if (state.fingerMode === 'hand' && window.TouchAudioHand) window.TouchAudioHand.load();
      resetCalibration();
      if (modeBtnText) modeBtnText.textContent = 'Chuyển sang Bản đồ Mô phỏng';
      if (serial) serial.appendSerialLog('CAM_TRÊN_CAO: Webcam đang chạy, đang dò 4 mã góc...', 'text-tertiary font-bold');
      if (mapMod) mapMod.renderWorkspaceCanvas();
    } catch (err) {
      if (serial) {
        serial.appendSerialLog(`CẢNH_BÁO_CAM: Không mở được Webcam (${err.message}). Giữ chế độ Mô phỏng.`, 'text-secondary');
      }
    }
  }

  function processWebcamFrame(onFingerMm) {
    const video = document.getElementById('webcamVideo');
    if (!video || video.readyState < 2 || !video.videoWidth) return;
    if (video.currentTime === lastVideoTime) return; // chưa có khung hình mới
    lastVideoTime = video.currentTime;

    const k = Math.min(1, MAX_W / video.videoWidth);
    const w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; resetCalibration(); }
    ctx.drawImage(video, 0, 0, w, h);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const now = performance.now();

    fpsCount++;
    if (now - fpsStart > 1000) {
      state.tracking.fps = fpsStart ? Math.round((fpsCount * 1000) / (now - fpsStart)) : 0;
      fpsStart = now; fpsCount = 0; setStatus();
    }

    // Đang kéo góc bằng tay hoặc đã chọn chỉnh tay thì không để mã ghi đè
    if (!state.alignCornersMode && state.tracking.source !== 'manual' && now - lastMarkerMs > MARKER_EVERY_MS) updateFromMarkers(rgba, now);

    let f = null;
    if (toMm && !state.alignCornersMode) {
      if (usingHand()) {
        const tip = window.TouchAudioHand.fingertip(video);
        if (tip) f = { ...HG.apply(toMm, tip.x * w, tip.y * h), area: 0 };
      } else {
        f = FG.find(rgba, w, h, state.hsv, toMm);
      }
    }
    state.hsv.blobArea = f ? f.area : 0;
    const blobEl = document.getElementById('hsvBlobSizeText');
    if (blobEl) blobEl.textContent = `${state.hsv.blobArea} px²`;

    const inside = f && f.x > -4 && f.x < 214 && f.y > -4 && f.y < 301;
    if (inside) {
      fingerVisible = true;
      lastSeenMs = now;
      const p = smoother.push(f.x, f.y, now / 1000);
      onFingerMm(p.x, p.y);
    } else if (fingerVisible && now - lastSeenMs > LOST_MS) {
      fingerVisible = false;
      smoother.reset();
      if (window.TouchAudioFingerLost) window.TouchAudioFingerLost();
    }
  }

  window.TouchAudioWebcam = { usingHand, toggleTrackingSource, processWebcamFrame, mmToView, useManualCorners, resetCalibration, setStatus };
})();
