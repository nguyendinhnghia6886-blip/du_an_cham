/**
 * ============================================================================
 * MODULE 6: NHẬN DIỆN ĐẦU NGÓN TAY QUA WEBCAM & LỌC MÀU HSV (js/webcam-tracker.js)
 * Tích hợp getUserMedia, lọc màu HSV và biến đổi phối cảnh 4 góc A4 Homography
 * ============================================================================
 */

(function () {
  'use strict';

  const state = window.TouchAudioState;
  let webcamStream = null;
  const webcamCanvas = document.createElement('canvas');
  webcamCanvas.width = 320;
  webcamCanvas.height = 180;
  const webcamCtx = webcamCanvas.getContext('2d', { willReadFrequently: true });

  function rgbToHsv(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    const s = max === 0 ? 0 : d / max;
    const v = max;
    if (max !== min) {
      switch (max) {
        case r:
          h = (g - b) / d + (g < b ? 6 : 0);
          break;
        case g:
          h = (b - r) / d + 2;
          break;
        case b:
          h = (r - g) / d + 4;
          break;
      }
      h /= 6;
    }
    return [h * 180, s * 255, v * 255];
  }

  async function toggleTrackingSource() {
    const videoEl = document.getElementById('webcamVideo');
    const modeBtnText = document.getElementById('cameraSourceBtnText');
    const serial = window.TouchAudioSerial;
    const mapMod = window.TouchAudioMap;

    if (state.trackingMode === 'webcam') {
      if (webcamStream) {
        webcamStream.getTracks().forEach(t => t.stop());
        webcamStream = null;
      }
      if (videoEl) {
        videoEl.srcObject = null;
        videoEl.classList.add('hidden');
      }
      state.trackingMode = 'simulation';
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
      webcamStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'environment' },
        audio: false
      });
      if (videoEl) {
        videoEl.srcObject = webcamStream;
        videoEl.classList.remove('hidden');
        await videoEl.play();
      }
      state.trackingMode = 'webcam';
      if (modeBtnText) modeBtnText.textContent = 'Chuyển sang Bản đồ Mô phỏng';
      if (serial) {
        serial.appendSerialLog(
          'CAM_TRÊN_CAO: Luồng Webcam thực tế đang chạy (Bật lọc màu HSV ngón tay).',
          'text-tertiary font-bold'
        );
      }
      if (mapMod) mapMod.renderWorkspaceCanvas();
    } catch (err) {
      if (serial) {
        serial.appendSerialLog(
          `CẢNH_BÁO_CAM: Không tìm thấy Webcam (${err.message}). Giữ chế độ Mô phỏng.`,
          'text-secondary'
        );
      }
    }
  }

  function processWebcamFrame(onCentroidMm) {
    const videoEl = document.getElementById('webcamVideo');
    if (!videoEl || videoEl.readyState < 2) return;

    webcamCtx.drawImage(videoEl, 0, 0, webcamCanvas.width, webcamCanvas.height);
    const frame = webcamCtx.getImageData(0, 0, webcamCanvas.width, webcamCanvas.height).data;

    const hMin = state.hsv.hueCenter - state.hsv.hueWidth;
    const hMax = state.hsv.hueCenter + state.hsv.hueWidth;
    const sMin = state.hsv.satMin;
    const vMin = state.hsv.valMin;

    let sumX = 0,
      sumY = 0,
      count = 0;
    for (let y = 0; y < webcamCanvas.height; y += 2) {
      for (let x = 0; x < webcamCanvas.width; x += 2) {
        const idx = (y * webcamCanvas.width + x) * 4;
        const [h, s, v] = rgbToHsv(frame[idx], frame[idx + 1], frame[idx + 2]);
        if (h >= hMin && h <= hMax && s >= sMin && v >= vMin) {
          sumX += x;
          sumY += y;
          count++;
        }
      }
    }

    state.hsv.blobArea = count * 4;
    const blobEl = document.getElementById('hsvBlobSizeText');
    if (blobEl) blobEl.textContent = `${state.hsv.blobArea} px²`;

    if (count > 8 && typeof onCentroidMm === 'function') {
      const normU = sumX / count / webcamCanvas.width;
      const normV = sumY / count / webcamCanvas.height;
      const c1 = state.corners[0],
        c2 = state.corners[1],
        c3 = state.corners[2];
      const uRel = (normU - c1.u) / Math.max(0.1, c2.u - c1.u);
      const vRel = (normV - c1.v) / Math.max(0.1, c3.v - c1.v);
      onCentroidMm(uRel * 210, vRel * 297);
    }
  }

  window.TouchAudioWebcam = {
    toggleTrackingSource,
    processWebcamFrame
  };
})();

