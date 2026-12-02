/**
 * NHẬN TAY TRẦN BẰNG MEDIAPIPE - js/hand-landmarker.js
 * Lấy điểm số 8 (đầu ngón trỏ) của bộ nhận diện bàn tay Google MediaPipe, cùng phiên bản trang
 * ban-do-viet-nam.html đang dùng. Cần Internet lần đầu để tải (~8 MB); không tải được thì app
 * tự quay về cách cũ (bao ngón tay màu).
 */
(function () {
  'use strict';
  const BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
  let landmarker = null, loading = null, status = 'idle', lastTs = 0; // idle | loading | ready | failed

  function load() {
    if (loading) return loading;
    status = 'loading';
    loading = (async () => {
      try {
        const { FilesetResolver, HandLandmarker } = await import(BASE + '/vision_bundle.mjs');
        const files = await FilesetResolver.forVisionTasks(BASE + '/wasm');
        const make = delegate => HandLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numHands: 1
        });
        landmarker = await make('GPU').catch(() => make('CPU'));
        status = 'ready';
      } catch (err) {
        status = 'failed';
        console.warn('Không tải được bộ nhận diện tay:', err);
      }
      if (window.TouchAudioWebcam) window.TouchAudioWebcam.setStatus();
      return status;
    })();
    return loading;
  }

  /** Đầu ngón trỏ, theo tỉ lệ 0..1 của khung hình video (chưa lật gương), hoặc null. */
  function fingertip(video) {
    if (status !== 'ready') return null;
    const ts = Math.max(lastTs + 1, Math.round(performance.now())); // MediaPipe cần mốc thời gian tăng dần
    lastTs = ts;
    try {
      const lm = landmarker.detectForVideo(video, ts).landmarks[0];
      return lm ? { x: lm[8].x, y: lm[8].y } : null;
    } catch (err) {
      status = 'failed';
      console.warn('Bộ nhận diện tay lỗi:', err);
      return null;
    }
  }

  window.TouchAudioHand = { load, fingertip, get status() { return status; } };
})();
