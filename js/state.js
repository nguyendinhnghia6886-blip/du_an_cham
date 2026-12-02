/**
 * ============================================================================
 * MODULE 2: TRẠNG THÁI HỆ THỐNG TOÀN CỤC & CANVAS ĐA LỚP (js/state.js)
 * ============================================================================
 */

// Số tờ in (mã góc) ứng với từng bài. Tờ 8-70: mỗi tỉnh một tờ (TouchAudioVnMap.sheetOf).
// Tờ 5 là mã tỉnh dùng chung của bản in cũ.
window.TouchAudioSheets = { himalaya: 0, vietnam: 1, math_cubic: 2, physics_circuit: 3, vn63: 4 };

window.TouchAudioState = {
  activeView: 'live-workspace-and-camera',
  activePresetId: 'vn63',
  customImage: null,
  trackingMode: 'simulation', // 'simulation' | 'webcam'
  alignCornersMode: false,
  draggingCornerIdx: -1,
  zoomLevel: 1.0,
  nightIrMode: false,
  highContrastMode: false,

  // Tọa độ đầu ngón tay trên khổ giấy A4 (210 x 297 mm)
  x_mm: 113.4,
  y_mm: 124.7,
  prevX_mm: 113.4,
  prevY_mm: 124.7,
  headingDeg: 45,
  isContact: true,
  pressureMn: 140,

  // 4 Góc hiệu chuẩn phối cảnh Homography (0..1)
  corners: [
    { id: 'C1', label: '0, 0', u: 0.04, v: 0.06 },
    { id: 'C2', label: '210, 0', u: 0.96, v: 0.06 },
    { id: 'C3', label: '0, 297', u: 0.04, v: 0.94 },
    { id: 'C4', label: '210, 297', u: 0.96, v: 0.94 }
  ],

  // Ngưỡng lọc màu HSV
  // Cách nhận ngón tay qua camera: 'hand' = tay trần (MediaPipe), 'color' = bao ngón tay màu
  fingerMode: 'hand',

  hsv: {
    hueCenter: 32,
    hueWidth: 16,
    satMin: 150,
    valMin: 135,
    tipInsetMm: 4, // điểm chạm nằm cách mép đầu ngón khoảng 4 mm
    blobArea: 0
  },

  // Trạng thái bám tờ giấy: source = 'none' | 'markers' | 'held' | 'manual'
  tracking: { source: 'none', sheet: null, count: 0, rmsMm: 0, fps: 0 },

  // Bộ đếm dừng ngón tay 1,2s tại điểm mốc POI
  hoveredPoi: null,
  dwellStartMs: 0,
  dwellProgress: 0,
  dwellTriggeredForId: null,
  dwellTargetSeconds: 1.2,

  // Theo dõi cắt đường biên
  onBoundary: false,
  edgeKind: null,

  // Dò đường viền: fingerPresent = ngón tay (hoặc chuột) đang ở trên bản đồ
  borderFollow: false,
  fingerPresent: false,
  lastBoundaryPulseMs: 0,
  boundaryCrossCount: 0,
  poiDwellCount: 0,

  // Âm thanh & Giọng đọc AI
  audioMuted: false,
  continuousAudioEnabled: false,
  baseFreqHz: 440,
  ceilFreqHz: 880,
  currentFreqHz: 580,
  currentPan: 0.08,
  masterVolume: 0.85,
  waveform: 'sine',
  binauralChimeSync: true,
  ttsLang: 'vi-VN',
  ttsRate: 1.05,
  ttsVoiceURI: '',
  lastTranscript: 'Chạm vào bản đồ và giữ 1,2 giây để nghe tên tỉnh hoặc đảo.',

  // Xúc giác & Web Serial
  hapticBaselinePct: 85,
  currentPwmPct: 72,
  voltageClampMax: 3.1,
  loopLatencyMs: 16,
  serialConnected: false,
  serialPort: null,
  serialWriter: null,
  serialPortName: 'COM4 (Mô phỏng)',
  serialLogs: [],

  // Ghi âm & Phát lại hành trình ngón tay
  isRecording: false,
  recordSeconds: 0,
  recordTimerId: null,
  trajectory: [],
  totalDistanceMm: 0,
  isReplaying: false,
  replayIndex: 0,
  replaySpeed: 1,

  inspectorLayerMode: 'all',
  telemetryHistory: {
    latency: [16, 15, 17, 16, 15, 16, 18, 16, 15, 16, 17, 16, 15, 16, 16, 17, 15, 16, 16, 15],
    freq: [520, 540, 580, 610, 640, 690, 740, 790, 840, 880, 850, 780, 710, 650, 600, 580, 580, 590, 580, 580],
    pwm: [55, 60, 68, 72, 75, 80, 85, 88, 92, 92, 85, 78, 72, 68, 65, 72, 72, 74, 72, 72]
  }
};

// Khởi tạo 3 Canvas xử lý ngầm (RGB, Biên nhị phân, Độ xám)
(function initOffscreenCanvases() {
  const MAP_W = 640;
  const MAP_H = 360;

  const rgbCanvas = document.createElement('canvas');
  rgbCanvas.width = MAP_W;
  rgbCanvas.height = MAP_H;

  const binaryCanvas = document.createElement('canvas');
  binaryCanvas.width = MAP_W;
  binaryCanvas.height = MAP_H;

  const grayCanvas = document.createElement('canvas');
  grayCanvas.width = MAP_W;
  grayCanvas.height = MAP_H;

  window.TouchAudioCanvases = {
    MAP_W,
    MAP_H,
    rgbCanvas,
    rgbCtx: rgbCanvas.getContext('2d', { willReadFrequently: true }),
    binaryCanvas,
    binaryCtx: binaryCanvas.getContext('2d', { willReadFrequently: true }),
    grayCanvas,
    grayCtx: grayCanvas.getContext('2d', { willReadFrequently: true })
  };
})();

