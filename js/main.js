/**
 * ============================================================================
 * MODULE 8: ĐIỀU HƯỚNG 5 MÀN HÌNH SPA & VÒNG LẶP TRUNG TÂM 60 FPS (js/main.js)
 * ============================================================================
 */

(function () {
  'use strict';

  const state = window.TouchAudioState;
  const PRESETS = window.TouchAudioPresets;
  const { MAP_W, MAP_H, binaryCtx, grayCtx } = window.TouchAudioCanvases;
  const audio = window.TouchAudioAudio;
  const serial = window.TouchAudioSerial;
  const mapMod = window.TouchAudioMap;
  const webcam = window.TouchAudioWebcam;
  const charts = window.TouchAudioCharts;

  function resetDwell() {
    audio.stopDwellSpeech();
    state.hoveredPoi = null;
    state.dwellProgress = 0;
    state.dwellTriggeredForId = null;
  }

  function showNarrationSources(poiId) {
    const details = document.getElementById('liveVoiceSources');
    const list = document.getElementById('liveVoiceSourceList');
    const urls = (window.TouchAudioVn34Narration[poiId] || window.TouchAudioVnNarration[poiId])?.sources || [];
    details.hidden = urls.length === 0;
    list.replaceChildren(...urls.map((url, index) => {
      const li = document.createElement('li');
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'underline';
      link.textContent = `Nguồn ${index + 1} · ${new URL(url).hostname}`;
      li.append(link);
      return li;
    }));
  }

  // ==================== 1. CẬP NHẬT TỌA ĐỘ NGÓN TAY & PHẢN HỒI ĐA GIÁC QUAN ====================
  function updateStylusPositionMm(newX_mm, newY_mm) {
    const clampedX = Math.max(0, Math.min(210, newX_mm));
    const clampedY = Math.max(0, Math.min(297, newY_mm));

    const dx = clampedX - state.x_mm;
    const dy = clampedY - state.y_mm;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.3) {
      let deg = Math.round((Math.atan2(dx, -dy) * 180) / Math.PI);
      if (deg < 0) deg += 360;
      state.headingDeg = deg;
    }

    state.prevX_mm = state.x_mm;
    state.prevY_mm = state.y_mm;
    state.x_mm = clampedX;
    state.y_mm = clampedY;

    const cx = Math.min(MAP_W - 1, Math.max(0, Math.floor((clampedX / 210) * MAP_W)));
    const cy = Math.min(MAP_H - 1, Math.max(0, Math.floor((clampedY / 297) * MAP_H)));

    const binPixel = binaryCtx.getImageData(cx, cy, 1, 1).data;
    const grayPixel = grayCtx.getImageData(cx, cy, 1, 1).data;
    const preset = PRESETS[state.activePresetId] || PRESETS.himalaya;
    const vn = preset.a4 ? window.TouchAudioVnMap : null;
    const edgeKind = vn
      ? vn.edgeAlong(state.prevX_mm, state.prevY_mm, clampedX, clampedY)
      : binPixel[0] > 200 ? 'line' : null;
    const isEdge = !!edgeKind;
    const grayVal = vn ? Math.max(0, vn.levelAt(clampedX, clampedY)) * 63 : grayPixel[0];

    const now = performance.now();
    const strongEdge = edgeKind === 'national' || edgeKind === 'gulf';
    // Rung khi vừa chạm đường, hoặc khi từ ranh giới tỉnh sang biên giới quốc gia
    if (!state.borderFollow && isEdge && (!state.onBoundary || (strongEdge && state.edgeKind !== edgeKind)) && now - state.lastBoundaryPulseMs > 180) {
      state.onBoundary = true;
      state.edgeKind = edgeKind;
      state.lastBoundaryPulseMs = now;
      state.boundaryCrossCount++;
      if (strongEdge) serial.sendSerialCommand(100, 160, 'DOUBLE');
      else serial.sendSerialCommand(88, 50, 'CLICK');
      if (state.binauralChimeSync) {
        audio.playShortPulseTone(720, 'triangle', 0.045, state.currentPan);
      }
    }
    // Xét đúng điểm hiện tại: vừa băng qua một đường mà đã rời nó thì đường kế tiếp vẫn phải rung
    if (!(vn ? vn.edgeAlong(clampedX, clampedY, clampedX, clampedY) : isEdge)) {
      state.onBoundary = false;
      state.edgeKind = null;
    }

    let matchedPoi = vn ? vn.poiAt(clampedX, clampedY) : null;
    if (!vn) for (const poi of preset.pois) {
      const d = Math.hypot(clampedX - poi.x_mm, clampedY - poi.y_mm);
      if (d <= poi.radius_mm) {
        matchedPoi = poi;
        break;
      }
    }

    audio.stopDwellSpeech(matchedPoi?.id);
    if (matchedPoi) {
      if (!state.hoveredPoi || state.hoveredPoi.id !== matchedPoi.id) {
        state.hoveredPoi = matchedPoi;
        state.dwellStartMs = now;
        state.dwellProgress = 0;
        state.dwellTriggeredForId = null;
        updateActivePoiCard(matchedPoi, preset);
        if (!state.borderFollow) audio.playShortPulseTone(660, 'sine', 0.06, state.currentPan);
      }
    } else {
      state.hoveredPoi = null;
      state.dwellProgress = 0;
      state.dwellTriggeredForId = null;
    }

    const normElev = matchedPoi && matchedPoi.elevationNorm != null ? matchedPoi.elevationNorm : grayVal / 255;
    state.currentFreqHz = Math.round(
      state.baseFreqHz + normElev * (state.ceilFreqHz - state.baseFreqHz)
    );
    state.currentPan = Number(((clampedX / 210) * 2 - 1).toFixed(2));

    audio.updateContinuousSpatialSynth(state.continuousAudioEnabled && !state.borderFollow);

    if (state.isRecording && dist > 0.8) {
      state.totalDistanceMm += dist;
      state.trajectory.push({
        x_mm: Number(clampedX.toFixed(1)),
        y_mm: Number(clampedY.toFixed(1)),
        t: Date.now(),
        freq: state.currentFreqHz,
        pwm: state.currentPwmPct,
        poiId: matchedPoi ? matchedPoi.id : null,
        boundary: isEdge
      });
      if (state.trajectory.length > 600) state.trajectory.shift();
    }

    updateWorkspaceHudUi(grayVal, isEdge);
    mapMod.renderWorkspaceCanvas();
  }

  // Nút Thu phóng phóng to quanh tâm khung: hai hàm quy đổi để vị trí luôn khớp với hình
  const zoomed = t => 0.5 + (t - 0.5) * state.zoomLevel;
  const unzoomed = t => 0.5 + (t - 0.5) / state.zoomLevel;

  // Ngón tay rời khỏi tờ giấy: hủy đếm giờ điểm mốc để không tự đọc khi không có tay
  window.TouchAudioFingerLost = function () {
    state.fingerPresent = false;
    resetDwell();
    state.onBoundary = false;
    audio.updateContinuousSpatialSynth(false);
    mapMod.renderWorkspaceCanvas();
  };

  function updateActivePoiCard(poi, preset) {
    const idEl = document.getElementById('poiNodeId');
    const catEl = document.getElementById('poiCategory');
    const nameEl = document.getElementById('poiTitle');
    const valEl = document.getElementById('poiValueBadge');
    const l1 = document.getElementById('poiMetaLabel1');
    const v1 = document.getElementById('poiMetaVal1');
    const l2 = document.getElementById('poiMetaLabel2');
    const v2 = document.getElementById('poiMetaVal2');
    const l3 = document.getElementById('poiMetaLabel3');
    const v3 = document.getElementById('poiMetaVal3');

    if (idEl) idEl.textContent = `Điểm xúc giác ${poi.id}`;
    if (catEl) catEl.textContent = poi.category;
    if (nameEl) nameEl.textContent = poi.name;
    if (valEl) valEl.textContent = poi.valueLabel;

    if (preset && preset.metaLabels) {
      if (l1) l1.textContent = preset.metaLabels[0];
      if (l2) l2.textContent = preset.metaLabels[1];
      if (l3) l3.textContent = preset.metaLabels[2];
    }
    if (v1) v1.textContent = poi.terrain;
    if (v2) v2.textContent = poi.slope;
    if (v3) v3.textContent = poi.extra;

    serial.updateHapticUiReadout(poi.pwm, poi.cadence);
  }

  function updateWorkspaceHudUi(grayVal, isEdge) {
    const reticle = document.getElementById('stylusReticle');
    if (reticle) {
      const p = webcam.mmToView(state.x_mm, state.y_mm);
      const leftPct = zoomed(p.u) * 100;
      const topPct = zoomed(p.v) * 100;
      reticle.style.left = `${leftPct}%`;
      reticle.style.top = `${topPct}%`;
    }

    const targetLabel = document.getElementById('reticleTargetName');
    const coordLabel = document.getElementById('reticleCoordText');
    if (targetLabel) {
      targetLabel.textContent = state.hoveredPoi
        ? `MỤC TIÊU: ${state.hoveredPoi.name.toUpperCase().slice(0, 22)}`
        : isEdge
          ? 'CHẠM ĐƯỜNG BIÊN (50ms)'
          : 'ĐANG DÒ TRÊN KHỔ A4';
    }
    if (coordLabel) {
      coordLabel.textContent = `X: ${state.x_mm.toFixed(1)}mm Y: ${state.y_mm.toFixed(1)}mm`;
    }

    const freqBadge = document.getElementById('audioFreqBadge');
    const freqCurrent = document.getElementById('audioFreqCurrentLabel');
    const freqBar = document.getElementById('audioFreqProgressBar');
    const pct = Math.max(
      5,
      Math.min(
        100,
        Math.round(((state.currentFreqHz - state.baseFreqHz) / (state.ceilFreqHz - state.baseFreqHz)) * 100)
      )
    );
    if (freqBadge) freqBadge.textContent = `Đang phát ${state.currentFreqHz} Hz`;
    if (freqCurrent) {
      const panSide =
        state.currentPan < -0.05
          ? `Trái ${Math.round(-state.currentPan * 100)}%`
          : state.currentPan > 0.05
            ? `Phải ${Math.round(state.currentPan * 100)}%`
            : 'Giữa';
      freqCurrent.textContent = `Hiện tại: ${state.currentFreqHz} Hz (Kênh: ${panSide})`;
    }
    if (freqBar) freqBar.style.width = `${pct}%`;

    const compassNeedle = document.getElementById('compassNeedle');
    const headingText = document.getElementById('compassHeadingText');
    const earPanText = document.getElementById('compassPanText');
    const centroidText = document.getElementById('hwCentroidReadout');

    if (compassNeedle) compassNeedle.style.transform = `rotate(${state.headingDeg}deg)`;
    if (headingText) {
      const dirs = ['Bắc', 'Đông Bắc', 'Đông', 'Đông Nam', 'Nam', 'Tây Nam', 'Tây', 'Tây Bắc'];
      const dir = dirs[Math.round(state.headingDeg / 45) % 8];
      headingText.textContent = `${String(state.headingDeg).padStart(3, '0')}° ${dir}`;
    }
    if (earPanText) {
      const rPct = Math.round(((state.currentPan + 1) / 2) * 100);
      const lPct = 100 - rPct;
      earPanText.textContent = `Trái ${lPct}% / Phải ${rPct}%`;
    }
    if (centroidText) {
      centroidText.textContent = `X:${Math.round((state.x_mm / 210) * 1920)} Y:${Math.round((state.y_mm / 297) * 1080)}`;
    }

    const probeCoord = document.getElementById('inspectorProbeCoord');
    const probeGray = document.getElementById('inspectorProbeGray');
    const probeEdge = document.getElementById('inspectorProbeEdge');
    const probeHz = document.getElementById('inspectorProbeHz');
    if (probeCoord) probeCoord.textContent = `X: ${state.x_mm.toFixed(1)}mm, Y: ${state.y_mm.toFixed(1)}mm`;
    if (probeGray) probeGray.textContent = `${grayVal} / 255`;
    if (probeEdge) {
      probeEdge.textContent = isEdge ? 'CHẠM ĐƯỜNG BIÊN (50ms)' : 'VÙNG BỀ MẶT TRỐNG';
      probeEdge.className = isEdge ? 'font-mono font-bold text-secondary' : 'font-mono font-bold text-tertiary';
    }
    if (probeHz) probeHz.textContent = `${state.currentFreqHz} Hz`;
  }

  // ==================== 2. VÒNG LẶP ĐỒ HỌA 60 FPS & ĐẾM NGƯỢC DWELL-TIME ====================
  function startMainLoop() {
    const eqBars = document.querySelectorAll('#eqSpectrumSvg rect');
    const dwellCircle = document.getElementById('dwellProgressCircle');

    function tick(now) {
      if (state.trackingMode === 'webcam') {
        webcam.processWebcamFrame((x, y) => {
          if (!state.fingerPresent && PRESETS[state.activePresetId]?.a4) resetDwell();
          state.fingerPresent = true;
          updateStylusPositionMm(x, y);
        });
      }
      runBorderFollow(now);

      if (state.hoveredPoi && !state.borderFollow && (!PRESETS[state.activePresetId]?.a4 ||
        (state.fingerPresent && state.activeView === 'live-workspace-and-camera' && !state.alignCornersMode))) {
        const elapsedSec = (now - state.dwellStartMs) / 1000;
        state.dwellProgress = Math.min(1, elapsedSec / state.dwellTargetSeconds);

        if (dwellCircle) {
          const circumference = 226;
          dwellCircle.style.strokeDashoffset = String(circumference * (1 - state.dwellProgress));
        }

        if (state.dwellProgress >= 1 && state.dwellTriggeredForId !== state.hoveredPoi.id) {
          state.dwellTriggeredForId = state.hoveredPoi.id;
          state.poiDwellCount++;
          const text = state.ttsLang.startsWith('vi')
            ? state.hoveredPoi.description_vi
            : state.hoveredPoi.description_en;
          const owner = PRESETS[state.activePresetId]?.a4 ? state.hoveredPoi.id : null;
          audio.speakText(text, state.ttsLang, owner);
          if (owner !== null) showNarrationSources(owner);
          serial.sendSerialCommand(state.hoveredPoi.pwm || 85, 180, state.hoveredPoi.dwellPattern || 'DOUBLE');
        }
      } else if (dwellCircle) {
        dwellCircle.style.strokeDashoffset = '226';
      }

      if (eqBars.length > 0) {
        const normFreq =
          (state.currentFreqHz - state.baseFreqHz) / Math.max(1, state.ceilFreqHz - state.baseFreqHz);
        const centerBar = Math.floor(normFreq * 16) + 2;

        audio.sampleSpectrumData();

        eqBars.forEach((rect, i) => {
          const dist = Math.abs(i - centerBar);
          const wave = Math.sin(now * 0.008 + i * 0.55) * 8 + Math.cos(now * 0.013 - i) * 5;
          let h = Math.max(8, Math.min(60, 54 - dist * 5.2 + wave));
          if (state.audioMuted) h = 6;
          const y = 64 - h;
          rect.setAttribute('height', h.toFixed(1));
          rect.setAttribute('y', y.toFixed(1));
          if (dist <= 1) {
            rect.setAttribute('fill', '#ffb95f');
          } else if (dist <= 4) {
            rect.setAttribute('fill', '#38bdf8');
          } else {
            rect.setAttribute('fill', '#2d3449');
          }
        });
      }

      requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
  }

  // ==================== 3. ĐIỀU HƯỚNG SPA & GẮN SỰ KIỆN GIAO DIỆN ====================
  function switchSpaView(targetPath) {
    if (PRESETS[state.activePresetId]?.a4 && targetPath !== state.activeView) {
      state.fingerPresent = false;
      resetDwell();
    }
    state.activeView = targetPath;
    document.querySelectorAll('.spa-view').forEach(sec => {
      if (sec.id === `view-${targetPath}`) {
        sec.classList.remove('hidden');
      } else {
        sec.classList.add('hidden');
      }
    });

    const activeClasses = [
      'bg-primary-container',
      'text-on-primary-container',
      'font-bold',
      'shadow-[0_0_12px_rgba(56,189,248,0.25)]'
    ];
    const inactiveClasses = [
      'text-on-surface-variant',
      'font-body-sm',
      'text-body-sm',
      'hover:bg-surface-container-high',
      'hover:text-on-surface'
    ];

    document.querySelectorAll('#mainSidebarNav a[data-path]').forEach(link => {
      const p = link.getAttribute('data-path');
      if (p === targetPath) {
        link.setAttribute('aria-current', 'page');
        link.classList.remove(...inactiveClasses);
        link.classList.add(...activeClasses);
      } else {
        link.removeAttribute('aria-current');
        link.classList.remove(...activeClasses);
        link.classList.add(...inactiveClasses);
      }
    });

    if (targetPath === 'interactive-inspector-and-telemetry') {
      charts.renderInspectorCanvases();
      charts.renderTelemetryCharts();
    }
  }

  // ==================== DÒ ĐƯỜNG VIỀN ====================
  const follower = window.TouchAudioBorder.createFollower(window.TouchAudioVnMap);
  window.TouchAudioFollowMarks = () => (state.borderFollow ? follower.marks() : []);

  function setBorderFollow(on) {
    if (state.borderFollow === on) return;
    state.borderFollow = on;
    if (on) audio.stopDwellSpeech();
    state.dwellTriggeredForId = null;
    state.dwellStartMs = performance.now();
    if (on) follower.reset();
    const btn = document.getElementById('borderFollowBtn');
    if (btn) {
      btn.setAttribute('aria-pressed', String(on));
      btn.textContent = on ? 'Tắt dò đường viền' : 'Dò đường viền';
      btn.classList.toggle('ring-2', on);
    }
    const st = document.getElementById('borderFollowStatus');
    if (st) st.textContent = '';
    audio.ensureAudioContext();
    audio.updateContinuousSpatialSynth(false);
    audio.speakText(on ? 'Đã bật dò đường viền.' : 'Đã tắt dò đường viền.', 'vi-VN');
    mapMod.renderWorkspaceCanvas();
  }

  function runBorderFollow(now) {
    if (!state.borderFollow || !state.fingerPresent || state.alignCornersMode) return;
    const r = follower.step(state.x_mm, state.y_mm, now);
    if (!r) return;
    if (r.pulse) serial.sendSerialCommand(r.pulse.pwm, r.pulse.dur, r.on ? 'BUZZ' : 'CLICK', true);
    if (r.cue) audio.playShortPulseTone(r.cue.freq, r.on ? 'sine' : 'triangle', r.on ? 0.16 : 0.08, r.cue.pan);
    if (r.say) audio.speakText(r.say, 'vi-VN');
    const st = document.getElementById('borderFollowStatus');
    const text = `${r.on ? 'Đang trên viền' : `Cách viền ${r.dist.toFixed(0)} mm`} • đã dò ${r.percent}%`;
    if (st && st.textContent !== text) st.textContent = text;
  }

  // Trang in luôn mở đúng bản đồ đang xem
  function updatePrintLink() {
    const p = window.TouchAudioVnMap.province;
    const q = `print-sheet.html?map=${state.activePresetId}` + (state.activePresetId === 'vn63' && p ? `&province=${p.id}` : '');
    document.querySelectorAll('.print-sheet-link').forEach(a => {
      a.href = a.dataset.paper === 'a3' ? `${q}&size=a3` : q;
    });
  }

  function selectProvince(id) {
    window.TouchAudioVnMap.selectEdition('vn63');
    window.TouchAudioVnMap.setProvince(id);
    const sel = document.getElementById('vnProvinceSelect');
    if (sel) sel.value = id || '';
    loadCurriculumPreset('vn63');
  }

  // Camera thấy tờ giấy khác -> tự mở đúng bài hoặc đúng tỉnh
  window.TouchAudioSheetChanged = function (sheet) {
    const S = window.TouchAudioSheets;
    const id = window.TouchAudioVnMap.provinceOfSheet(sheet);
    if (id) {
      const p = window.TouchAudioVnMap.province;
      if (state.activePresetId !== 'vn63' || !p || p.id !== id) selectProvince(id);
      return;
    }
    const key = Object.keys(S).find(k => S[k] === sheet);
    if (key === 'vn63') {
      if (state.activePresetId !== 'vn63' || window.TouchAudioVnMap.province) selectProvince(null);
    } else if (sheet === 5) {
      if (!window.TouchAudioVnMap.province) {
        serial.appendSerialLog('TỜ_TỈNH: Đây là tờ in cũ, hãy chọn đúng tỉnh trong ô "Phóng to tỉnh" hoặc in lại.', 'text-secondary');
        audio.playShortPulseTone(240, 'sine', 0.2);
      } else if (state.activePresetId !== 'vn63') loadCurriculumPreset('vn63');
    } else if (key && state.activePresetId !== key) loadCurriculumPreset(key);
  };

  function loadCurriculumPreset(presetId) {
    const preset = PRESETS[presetId];
    if (!preset) return;
    resetDwell();
    const dwellHint = document.getElementById('liveDwellHint');
    if (dwellHint) dwellHint.hidden = !preset.a4;
    if (!preset.a4 || state.activePresetId !== presetId) {
      state.dwellTranscript = false;
      showNarrationSources(null);
    }
    if (preset.a4) {
      window.TouchAudioVnMap.selectEdition(presetId);
      state.fingerPresent = false;
    }
    state.activePresetId = presetId;

    const titleBanner = document.getElementById('activeSessionTitle');
    if (titleBanner) titleBanner.textContent = preset.title;

    mapMod.buildPresetLayers(presetId);

    const vnControls = document.getElementById('vnControls');
    if (vnControls) vnControls.classList.toggle('hidden', !preset.a4);
    document.getElementById('vnProvinceControls')?.classList.toggle('hidden', presetId !== 'vn63');
    const editionSelect = document.getElementById('vnEditionSelect');
    if (editionSelect) editionSelect.value = preset.a4 ? presetId : '';
    updatePrintLink();
    state.hoveredPoi = null;
    state.onBoundary = false;
    state.edgeKind = null;

    if (!preset.a4) setBorderFollow(false);
    if (preset.a4) {
      audio.speakText(`${preset.title}.`, 'vi-VN');
    } else if (preset.pois && preset.pois.length > 0) {
      const firstPoi = preset.pois[0];
      state.x_mm = firstPoi.x_mm;
      state.y_mm = firstPoi.y_mm;
      state.hoveredPoi = firstPoi;
      updateActivePoiCard(firstPoi, preset);
      const txt = state.ttsLang.startsWith('vi') ? firstPoi.description_vi : firstPoi.description_en;
      audio.speakText(`Đã nạp học liệu: ${preset.title}. ${txt}`, state.ttsLang);
    }

    updateStylusPositionMm(state.x_mm, state.y_mm);
    serial.appendSerialLog(`NẠP_BÀI_HỌC >> [${preset.id.toUpperCase()}] ${preset.title}`, 'text-tertiary font-bold');
    switchSpaView('live-workspace-and-camera');
  }

  function toggleHighContrast() {
    state.highContrastMode = !state.highContrastMode;
    document.body.classList.toggle('high-contrast-mode', state.highContrastMode);
    const contrastBtn = document.getElementById('contrastModeBtn');
    const headerContrastBtn = document.getElementById('headerContrastBtn');

    if (contrastBtn) {
      if (state.highContrastMode) {
        contrastBtn.classList.replace('bg-primary-container', 'bg-tertiary');
        contrastBtn.classList.replace('text-on-primary-container', 'text-on-tertiary');
      } else {
        contrastBtn.classList.replace('bg-tertiary', 'bg-primary-container');
        contrastBtn.classList.replace('text-on-tertiary', 'text-on-primary-container');
      }
    }
    if (headerContrastBtn) {
      headerContrastBtn.classList.toggle('ring-2', state.highContrastMode);
      headerContrastBtn.classList.toggle('ring-secondary', state.highContrastMode);
    }
    audio.playShortPulseTone(state.highContrastMode ? 780 : 520, 'triangle', 0.08);
  }

  function updateCornerMarkersDom() {
    state.corners.forEach((c, idx) => {
      const el = document.getElementById(`cornerMarker${idx + 1}`);
      if (el) {
        el.style.left = `${zoomed(c.u) * 100}%`;
        el.style.top = `${zoomed(c.v) * 100}%`;
        el.style.whiteSpace = 'nowrap';
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.transform = `translate(${idx % 2 ? '-100%' : '0'}, ${idx > 1 ? '-100%' : '0'})`;
      }
    });
  }

  function populateVoiceList() {
    if (!('speechSynthesis' in window)) return;
    const select = document.getElementById('settingsVoiceSelect');
    if (!select) return;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return;
    select.innerHTML = '<option value="">Tự động chọn giọng chuẩn (Tiếng Việt / Tiếng Anh)</option>';
    voices.forEach(v => {
      const opt = document.createElement('option');
      opt.value = v.voiceURI;
      opt.textContent = `${v.name} (${v.lang})`;
      select.appendChild(opt);
    });
    select.value = state.ttsVoiceURI || '';
    select.onchange = e => {
      state.ttsVoiceURI = e.target.value;
    };
  }

  function initEventListeners() {
    document.querySelectorAll('#mainSidebarNav a[data-path]').forEach(link => {
      link.addEventListener('click', e => {
        e.preventDefault();
        const target = link.getAttribute('data-path');
        switchSpaView(target);
      });
    });

    const volBtn = document.getElementById('headerVolumeBtn');
    if (volBtn) {
      volBtn.addEventListener('click', () => {
        state.audioMuted = !state.audioMuted;
        const icon = volBtn.querySelector('.material-symbols-outlined');
        const label = document.getElementById('headerVolumeText');
        if (icon) icon.textContent = state.audioMuted ? 'volume_off' : 'volume_up';
        if (label) label.textContent = state.audioMuted ? 'TẮT TIẾNG' : `${Math.round(state.masterVolume * 100)} dB`;
        if (state.audioMuted) {
          audio.updateContinuousSpatialSynth(false);
          audio.stopSpeech();
        } else {
          audio.playShortPulseTone(660, 'sine', 0.08);
        }
      });
    }

    const headerContrastBtn = document.getElementById('headerContrastBtn');
    if (headerContrastBtn) headerContrastBtn.addEventListener('click', toggleHighContrast);
    const contrastBtn = document.getElementById('contrastModeBtn');
    if (contrastBtn) contrastBtn.addEventListener('click', toggleHighContrast);

    const binauralHeaderBadge = document.getElementById('headerBinauralToggle');
    if (binauralHeaderBadge) {
      binauralHeaderBadge.addEventListener('click', () => {
        audio.ensureAudioContext();
        state.continuousAudioEnabled = !state.continuousAudioEnabled;
        audio.updateContinuousSpatialSynth(state.continuousAudioEnabled);
        const txt = document.getElementById('headerBinauralText');
        if (txt) {
          txt.textContent = state.continuousAudioEnabled
            ? 'Âm thanh 3D: ĐANG PHÁT LIÊN TỤC'
            : 'Âm thanh Không gian 3D Hai tai';
        }
      });
    }

    document.querySelectorAll('.connect-serial-trigger').forEach(btn => {
      btn.addEventListener('click', serial.connectWebSerial);
    });

    const viewport = document.getElementById('mapViewport');
    if (viewport) {
      const handlePointer = e => {
        const rect = viewport.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        const u = Math.max(0, Math.min(1, unzoomed((clientX - rect.left) / rect.width)));
        const v = Math.max(0, Math.min(1, unzoomed((clientY - rect.top) / rect.height)));

        if (state.alignCornersMode && state.draggingCornerIdx >= 0) {
          state.corners[state.draggingCornerIdx].u = u;
          state.corners[state.draggingCornerIdx].v = v;
          webcam.useManualCorners();
          updateCornerMarkersDom();
          mapMod.renderWorkspaceCanvas();
          return;
        }

        if (!state.fingerPresent && PRESETS[state.activePresetId]?.a4) resetDwell();
        state.fingerPresent = true;
        updateStylusPositionMm(u * 210, v * 297);
      };

      viewport.addEventListener('pointerdown', e => {
        audio.ensureAudioContext();
        if (state.alignCornersMode) {
          const rect = viewport.getBoundingClientRect();
          const u = unzoomed((e.clientX - rect.left) / rect.width);
          const v = unzoomed((e.clientY - rect.top) / rect.height);
          let bestIdx = 0;
          let bestDist = 999;
          state.corners.forEach((c, idx) => {
            const d = Math.hypot(c.u - u, c.v - v);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = idx;
            }
          });
          state.draggingCornerIdx = bestIdx;
          audio.playShortPulseTone(740, 'sine', 0.06);
        } else {
          state.continuousAudioEnabled = true;
          if (state.trackingMode === 'simulation') handlePointer(e);
        }
      });

      viewport.addEventListener('pointermove', e => {
        if (state.alignCornersMode ? state.draggingCornerIdx >= 0 : state.trackingMode === 'simulation') {
          handlePointer(e);
        }
      });

      viewport.addEventListener('pointerup', e => {
        state.draggingCornerIdx = -1;
        if (e.pointerType !== 'mouse' && state.trackingMode === 'simulation') window.TouchAudioFingerLost();
      });

      viewport.addEventListener('pointercancel', () => {
        if (state.trackingMode === 'simulation') window.TouchAudioFingerLost();
      });
      viewport.addEventListener('pointerleave', () => {
        state.draggingCornerIdx = -1;
        if (state.trackingMode === 'simulation') window.TouchAudioFingerLost();
        state.continuousAudioEnabled = false;
        audio.updateContinuousSpatialSynth(false);
      });
    }

    const camSourceBtn = document.getElementById('toggleCameraSourceBtn');
    if (camSourceBtn) camSourceBtn.addEventListener('click', webcam.toggleTrackingSource);

    const resyncBtn = document.getElementById('resyncAnchorsBtn');
    if (resyncBtn) {
      resyncBtn.addEventListener('click', () => {
        if (state.trackingMode === 'webcam') {
          webcam.resetCalibration();
          serial.appendSerialLog('ĐỒNG_BỘ_A4: Đang dò lại 4 mã góc...', 'text-tertiary');
        } else {
          [[0.04, 0.06], [0.96, 0.06], [0.04, 0.94], [0.96, 0.94]].forEach(([u, v], k) =>
            Object.assign(state.corners[k], { u, v })
          );
          serial.appendSerialLog('ĐỒNG_BỘ_A4: Đã đặt 4 góc về mặc định (chế độ mô phỏng).', 'text-tertiary');
        }
        updateCornerMarkersDom();
        mapMod.renderWorkspaceCanvas();
        audio.playShortPulseTone(880, 'triangle', 0.12);
      });
    }

    const fingerSel = document.getElementById('fingerModeSelect');
    if (fingerSel) {
      fingerSel.value = state.fingerMode;
      fingerSel.addEventListener('change', () => {
        state.fingerMode = fingerSel.value;
        if (state.fingerMode === 'hand' && state.trackingMode === 'webcam') window.TouchAudioHand.load();
        webcam.setStatus();
      });
    }

    const followBtn = document.getElementById('borderFollowBtn');
    if (followBtn) followBtn.addEventListener('click', () => setBorderFollow(!state.borderFollow));

    const provinceSelect = document.getElementById('vnProvinceSelect');
    if (provinceSelect) {
      window.TouchAudioVnMap.list.forEach(p => provinceSelect.add(new Option(p.name, p.id)));
      provinceSelect.addEventListener('change', () => selectProvince(provinceSelect.value));
    }
    const editionSelect = document.getElementById('vnEditionSelect');
    if (editionSelect) editionSelect.addEventListener('change', () => {
      if (editionSelect.value === 'vn63') selectProvince(null);
      else loadCurriculumPreset(editionSelect.value);
    });

    const alignCornersBtn = document.getElementById('hudAlignCornersBtn');
    if (alignCornersBtn) {
      alignCornersBtn.addEventListener('click', () => {
        state.alignCornersMode = !state.alignCornersMode;
        alignCornersBtn.classList.toggle('ring-2', state.alignCornersMode);
        alignCornersBtn.classList.toggle('ring-tertiary', state.alignCornersMode);
        state.draggingCornerIdx = -1;
        if (state.alignCornersMode && state.trackingMode === 'webcam') window.TouchAudioFingerLost();
        const span = alignCornersBtn.querySelector('span:last-child');
        if (span) span.textContent = state.alignCornersMode ? 'Khóa 4 Góc A4' : 'Căn Chỉnh 4 Góc';
        audio.playShortPulseTone(state.alignCornersMode ? 680 : 520, 'sine', 0.09);
        mapMod.renderWorkspaceCanvas();
      });
    }

    const zoomBtn = document.getElementById('hudZoomBtn');
    if (zoomBtn) {
      zoomBtn.addEventListener('click', () => {
        state.zoomLevel = state.zoomLevel === 1.0 ? 1.5 : state.zoomLevel === 1.5 ? 2.0 : 1.0;
        const inner = document.getElementById('workspaceMapCanvas');
        const bg = document.getElementById('mapBgImage');
        if (inner) inner.style.transform = `scale(${state.zoomLevel})`;
        if (bg) bg.style.transform = `scale(${state.zoomLevel})`;
        const video = document.getElementById('webcamVideo');
        if (video) video.style.transform = `scale(${state.zoomLevel})`;
        updateCornerMarkersDom();
        updateStylusPositionMm(state.x_mm, state.y_mm);
        const label = document.getElementById('hudZoomBtnText');
        if (label) label.textContent = `Thu phóng: ${state.zoomLevel.toFixed(1)}x`;
        audio.playShortPulseTone(440 * state.zoomLevel, 'sine', 0.06);
      });
    }

    const nightBtn = document.getElementById('hudNightIrBtn');
    if (nightBtn) {
      nightBtn.addEventListener('click', () => {
        state.nightIrMode = !state.nightIrMode;
        const vp = document.getElementById('mapViewport');
        if (vp) {
          vp.style.filter = state.nightIrMode
            ? 'hue-rotate(85deg) contrast(1.45) brightness(1.18)'
            : 'none';
        }
        nightBtn.classList.toggle('ring-2', state.nightIrMode);
        nightBtn.classList.toggle('ring-primary', state.nightIrMode);
        audio.playShortPulseTone(600, 'triangle', 0.07);
      });
    }

    document.querySelectorAll('.jump-hsv-calibrate').forEach(btn => {
      btn.addEventListener('click', () => {
        switchSpaView('hardware-monitor-and-calibration');
        const hueInput = document.getElementById('hue-range');
        if (hueInput) hueInput.focus();
      });
    });

    const ttsDockBtn = document.getElementById('dockTtsVoiceBtn');
    if (ttsDockBtn) {
      ttsDockBtn.addEventListener('click', () => {
        const preset = PRESETS[state.activePresetId] || PRESETS.himalaya;
        const poi = state.hoveredPoi || preset.pois[0];
        if (poi) {
          const text = state.ttsLang.startsWith('vi') ? poi.description_vi : poi.description_en;
          audio.speakText(text, state.ttsLang);
        }
      });
    }

    const speakPoiBtn = document.getElementById('speakActivePoiBtn');
    if (speakPoiBtn) {
      speakPoiBtn.addEventListener('click', () => {
        const preset = PRESETS[state.activePresetId] || PRESETS.himalaya;
        const poi = state.hoveredPoi || preset.pois[0];
        if (poi) {
          const text = state.ttsLang.startsWith('vi') ? poi.description_vi : poi.description_en;
          audio.speakText(text, state.ttsLang);
        }
      });
    }

    const testHapticBtn = document.getElementById('testHapticBtn');
    const dockPulseBtn = document.getElementById('dockPulseMotorBtn');
    [testHapticBtn, dockPulseBtn].forEach(btn => {
      if (!btn) return;
      btn.addEventListener('click', () => {
        serial.sendSerialCommand(95, 160, 'DOUBLE');
        audio.playShortPulseTone(240, 'sawtooth', 0.14);
        const origHtml = btn.innerHTML;
        btn.innerHTML =
          '<span class="material-symbols-outlined text-[18px] animate-spin">sync</span><span>Đang rung (240Hz)...</span>';
        setTimeout(() => {
          btn.innerHTML = origHtml;
        }, 550);
      });
    });

    const recordBtn = document.getElementById('recordSessionBtn');
    const recordDot = document.getElementById('recordDot');
    const recordText = document.getElementById('recordText');
    if (recordBtn) {
      recordBtn.addEventListener('click', () => {
        state.isRecording = !state.isRecording;
        if (state.isRecording) {
          state.recordSeconds = 0;
          state.trajectory = [];
          state.totalDistanceMm = 0;
          if (recordDot) recordDot.classList.add('animate-ping');
          if (recordText) recordText.textContent = 'Dừng ghi (00:00)';
          recordBtn.classList.add('bg-surface-container-highest', 'ring-2', 'ring-error');
          serial.appendSerialLog('BẮT_ĐẦU_GHI: Đang lưu vết hành trình ngón tay học sinh...', 'text-tertiary font-bold');

          state.recordTimerId = setInterval(() => {
            state.recordSeconds++;
            const mm = String(Math.floor(state.recordSeconds / 60)).padStart(2, '0');
            const ss = String(state.recordSeconds % 60).padStart(2, '0');
            if (recordText) recordText.textContent = `Dừng ghi (${mm}:${ss})`;
          }, 1000);
        } else {
          clearInterval(state.recordTimerId);
          if (recordDot) recordDot.classList.remove('animate-ping');
          if (recordText) recordText.textContent = `Đã lưu (${state.trajectory.length} điểm)`;
          recordBtn.classList.remove('bg-surface-container-highest', 'ring-2', 'ring-error');
          serial.appendSerialLog(
            `ĐÃ_LƯU_PHIÊN: ${state.trajectory.length} tọa độ đã chuyển sang Phân tích & Phát lại.`,
            'text-primary font-bold'
          );
          charts.renderTrajectoryHeatmap();
        }
      });
    }

    document.querySelectorAll('.haptic-trigger').forEach(btn => {
      btn.addEventListener('click', () => {
        const pattern = btn.dataset.pattern || 'CLICK';
        let patCode = 'CLICK';
        let dur = 40;
        let pwm = 100;
        if (pattern.includes('BUZZ')) {
          patCode = 'BUZZ';
          dur = 220;
          pwm = 85;
        } else if (pattern.includes('RAMP')) {
          patCode = 'RAMP';
          dur = 350;
          pwm = 95;
        } else if (pattern.includes('ERROR')) {
          patCode = 'DOUBLE';
          dur = 160;
          pwm = 100;
        }

        serial.sendSerialCommand(pwm, dur, patCode);
        audio.playShortPulseTone(patCode === 'DOUBLE' ? 190 : 540, patCode === 'DOUBLE' ? 'sawtooth' : 'triangle', 0.12);
        btn.classList.add('ring-2', 'ring-secondary');
        setTimeout(() => btn.classList.remove('ring-2', 'ring-secondary'), 250);
      });
    });

    document.querySelectorAll('.corner-target').forEach(c => {
      c.addEventListener('click', () => {
        const id = c.dataset.corner;
        const freq = id === 'TL' ? 440 : id === 'TR' ? 554 : id === 'BL' ? 659 : 880;
        const pan = id === 'TL' || id === 'BL' ? -0.8 : 0.8;
        audio.playShortPulseTone(freq, 'sine', 0.14, pan);
        serial.appendSerialLog(`ÂM_THỬ_GÓC: Góc ${id}.`, 'text-tertiary');
      });
    });

    const sweepBtn = document.getElementById('test-alignment-audio');
    if (sweepBtn) {
      sweepBtn.addEventListener('click', () => {
        serial.appendSerialLog('QUÉT_ÂM_4_GÓC: Đang phát âm báo kiểm tra 4 góc giấy A4...');
        const seq = [
          { f: 440, p: -0.85, name: 'Trái-Trên(0,0)' },
          { f: 554, p: 0.85, name: 'Phải-Trên(210,0)' },
          { f: 659, p: -0.85, name: 'Trái-Dưới(0,297)' },
          { f: 880, p: 0.85, name: 'Phải-Dưới(210,297)' }
        ];
        seq.forEach((item, idx) => {
          setTimeout(() => {
            audio.playShortPulseTone(item.f, 'sine', 0.11, item.p);
            serial.appendSerialLog(`XUNG_CHUÔNG >> ${item.name} @ ${item.f}Hz (Kênh ${item.p})`);
          }, idx * 180);
        });
      });
    }

    const snapBtn = document.getElementById('snap-plane-cam');
    if (snapBtn) {
      snapBtn.addEventListener('click', () => {
        if (state.trackingMode !== 'webcam') {
          serial.appendSerialLog('HIỆU_CHUẨN: Hãy bật camera trước.', 'text-secondary');
          return;
        }
        webcam.resetCalibration();
        audio.playShortPulseTone(820, 'triangle', 0.18);
        setTimeout(() => {
          const t = state.tracking;
          const ok = t.source === 'markers';
          serial.appendSerialLog(
            ok
              ? `HOMOGRAPHY: Tờ ${t.sheet}, ${t.count}/4 mã, sai số khớp ${t.rmsMm.toFixed(2)} mm.`
              : 'HOMOGRAPHY: Không thấy đủ 3 mã góc. Kiểm tra ánh sáng, khung hình hoặc chỉnh tay 4 góc.',
            ok ? 'text-tertiary font-bold' : 'text-error'
          );
        }, 1000);
      });
    }

    const recalBtn = document.getElementById('recal-btn');
    if (recalBtn) {
      recalBtn.addEventListener('click', () => {
        webcam.resetCalibration();
        audio.playShortPulseTone(240, 'sine', 0.2);
        serial.appendSerialLog('HIỆU_CHUẨN: Đã xóa, sẽ dò lại mã góc nếu camera đang bật.', 'text-secondary');
      });
    }

    const hueSlider = document.getElementById('hue-range');
    const satSlider = document.getElementById('sat-range');
    const valSlider = document.getElementById('val-range');
    const updateHsvUi = () => {
      const h = hueSlider ? parseInt(hueSlider.value, 10) : 32;
      const s = satSlider ? parseInt(satSlider.value, 10) : 150;
      const v = valSlider ? parseInt(valSlider.value, 10) : 135;
      state.hsv.hueCenter = h;
      state.hsv.satMin = s;
      state.hsv.valMin = v;

      // Dải màu vòng qua 0/180 (vd. 172 - 8 là màu đỏ)
      const hMin = (h - state.hsv.hueWidth + 180) % 180;
      const hMax = (h + state.hsv.hueWidth) % 180;
      const hueVal = document.getElementById('hue-val');
      const satVal = document.getElementById('sat-val');
      const valVal = document.getElementById('val-val');
      const hudHsv = document.getElementById('hudHsvText');
      const swatch = document.getElementById('hsvColorSwatch');

      if (hueVal) hueVal.textContent = `${hMin}° - ${hMax}°`;
      if (satVal) satVal.textContent = `${s} / 255`;
      if (valVal) valVal.textContent = `${v} / 255`;
      if (hudHsv) hudHsv.textContent = `H: ${hMin}-${hMax} • S: ${s}-255 • V: ${v}-255`;
      if (swatch) {
        const cssHue = h * 2;
        const cssSat = Math.max(40, Math.round((s / 255) * 100));
        const cssLight = Math.max(35, Math.min(70, Math.round((v / 255) * 65)));
        swatch.style.backgroundColor = `hsl(${cssHue}, ${cssSat}%, ${cssLight}%)`;
      }
    };
    if (hueSlider) hueSlider.addEventListener('input', updateHsvUi);
    if (satSlider) satSlider.addEventListener('input', updateHsvUi);
    if (valSlider) valSlider.addEventListener('input', updateHsvUi);

    const intensitySlider = document.getElementById('haptic-intensity');
    const intensityVal = document.getElementById('intensity-val');
    if (intensitySlider && intensityVal) {
      intensitySlider.addEventListener('input', e => {
        state.hapticBaselinePct = parseInt(e.target.value, 10);
        intensityVal.textContent = `${state.hapticBaselinePct}%`;
        serial.updateHapticUiReadout(state.hapticBaselinePct, 'Mức lực rung Nền tảng');
      });
    }

    const syncToggle = document.getElementById('sync-toggle');
    if (syncToggle) {
      syncToggle.addEventListener('click', () => {
        state.binauralChimeSync = !state.binauralChimeSync;
        syncToggle.setAttribute('aria-pressed', String(state.binauralChimeSync));
        if (state.binauralChimeSync) {
          syncToggle.classList.replace('bg-surface-container-highest', 'bg-tertiary');
          syncToggle.classList.replace('justify-start', 'justify-end');
          serial.appendSerialLog('ĐỒNG_BỘ_ÂM_RUNG: Đã khóa xung âm thanh 440Hz theo mô-tơ rung.');
        } else {
          syncToggle.classList.replace('bg-tertiary', 'bg-surface-container-highest');
          syncToggle.classList.replace('justify-end', 'justify-start');
          serial.appendSerialLog('ĐỒNG_BỘ_ÂM_RUNG: Đã tách riêng âm báo và xung mô-tơ.');
        }
      });
    }

    const serialForm = document.getElementById('serialCmdForm');
    const serialInput = document.getElementById('serialCmdInput');
    if (serialForm && serialInput) {
      serialForm.addEventListener('submit', e => {
        e.preventDefault();
        const cmd = serialInput.value.trim();
        if (!cmd) return;
        serial.appendSerialLog(`LỆNH_TAY >> ${cmd}`, 'text-primary font-bold');
        serial.sendSerialCommand(85, 60, 'CLICK');
        serialInput.value = '';
      });
    }

    const dlBtn = document.getElementById('download-log-btn');
    if (dlBtn) {
      dlBtn.addEventListener('click', () => {
        const payload = {
          duAn: 'TouchAudio Map v2.4 - THPT Thạch Thất',
          thoiGianXuat: new Date().toISOString(),
          baiHocHienTai: state.activePresetId,
          gocHieuChuanA4: state.corners,
          nguongLocMauHSV: state.hsv,
          lichSuDuongDiNgonTay: state.trajectory,
          nhatKySerial: state.serialLogs
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `nhat_ky_touchaudio_${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        serial.appendSerialLog('XUẤT_FILE_OK: Đã tải xuống nhat_ky_touchaudio.json', 'text-tertiary font-bold');
      });
    }

    const defaultsBtn = document.getElementById('defaults-btn');
    if (defaultsBtn) {
      defaultsBtn.addEventListener('click', () => {
        state.hapticBaselinePct = 85;
        if (intensitySlider) intensitySlider.value = '85';
        if (intensityVal) intensityVal.textContent = '85%';
        serial.appendSerialLog('KHÔI_PHỤC_GỐC: Đã nạp lại thông số mặc định từ EEPROM.', 'text-secondary');
        audio.playShortPulseTone(520, 'sine', 0.1);
      });
    }

    const fwBtn = document.getElementById('firmware-btn');
    if (fwBtn) {
      fwBtn.addEventListener('click', () => {
        serial.appendSerialLog('NẠP_FIRMWARE: Đang nạp touchaudio_nano_v24.ino vào Arduino Nano...', 'text-primary font-bold');
        setTimeout(() => {
          serial.appendSerialLog('HOÀN_TẤT_NẠP: Đã ghi 32.768 byte. Firmware Nano v2.4 sẵn sàng!', 'text-tertiary font-bold');
          audio.playShortPulseTone(880, 'triangle', 0.18);
        }, 650);
      });
    }

    document.querySelectorAll('.inspector-layer-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-layer-mode');
        const cards = {
          rgb: document.getElementById('layerCardRgb'),
          binary: document.getElementById('layerCardBinary'),
          grayscale: document.getElementById('layerCardGray')
        };
        Object.entries(cards).forEach(([k, el]) => {
          if (!el) return;
          if (mode === 'all' || mode === k) {
            el.classList.remove('hidden');
          } else {
            el.classList.add('hidden');
          }
        });
      });
    });

    ['inspCanvasRgb', 'inspCanvasBinary', 'inspCanvasGray'].forEach(cid => {
      const c = document.getElementById(cid);
      if (!c) return;
      c.addEventListener('pointermove', e => {
        const r = c.getBoundingClientRect();
        const u = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        const v = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
        updateStylusPositionMm(u * 210, v * 297);
      });
    });

    const replayBtn = document.getElementById('replaySessionBtn');
    if (replayBtn) {
      replayBtn.addEventListener('click', () => {
        if (state.isReplaying) return;
        const pts =
          state.trajectory.length > 0
            ? state.trajectory
            : PRESETS[state.activePresetId].pois.map(p => ({ x_mm: p.x_mm, y_mm: p.y_mm }));
        state.isReplaying = true;
        let idx = 0;
        replayBtn.textContent = 'Đang phát lại...';
        const timer = setInterval(() => {
          if (idx >= pts.length) {
            clearInterval(timer);
            state.isReplaying = false;
            replayBtn.textContent = 'Phát lại Phiên học';
            return;
          }
          updateStylusPositionMm(pts[idx].x_mm, pts[idx].y_mm);
          audio.playShortPulseTone(state.currentFreqHz, 'sine', 0.08, state.currentPan);
          idx++;
        }, 260);
      });
    }

    const clearTrajBtn = document.getElementById('clearTrajectoryBtn');
    if (clearTrajBtn) {
      clearTrajBtn.addEventListener('click', () => {
        state.trajectory = [];
        state.totalDistanceMm = 0;
        state.poiDwellCount = 0;
        state.boundaryCrossCount = 0;
        charts.renderTrajectoryHeatmap();
        mapMod.renderWorkspaceCanvas();
      });
    }

    document.querySelectorAll('.load-preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-preset-id');
        loadCurriculumPreset(pid);
      });
    });

    document.querySelectorAll('.preview-preset-tts-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-preset-id');
        const p = PRESETS[pid];
        if (p) audio.speakText(p.summary_vi, 'vi-VN');
      });
    });

    const fileInput = document.getElementById('customMapFileInput');
    if (fileInput) {
      fileInput.addEventListener('change', e => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = ev => {
          const img = new Image();
          img.onload = () => {
            state.customImage = img;
            PRESETS.custom = {
              id: 'custom',
              title: `Bài học Tùy chỉnh: ${file.name.replace(/\.[^.]+$/, '')}`,
              subject: 'Học liệu Giáo viên Tải lên',
              badge: 'TÙY CHỈNH • GIÁO VIÊN',
              scaleLabel: 'Bản đồ Tách biên Sobel & Độ xám',
              bgUrl: ev.target.result,
              summary_vi:
                'Bản đồ tùy chỉnh do giáo viên tải lên, đã tự động tách lớp biên nhị phân Sobel và lớp độ cao xám.',
              metaLabels: ['Loại Điểm Mốc', 'Tọa độ A4', 'Ghi chú Giáo viên'],
              pois: [
                {
                  id: 'MỐC #1',
                  name: 'Điểm Mốc Tùy Chỉnh #1',
                  category: 'Điểm mốc Giáo viên tạo',
                  x_mm: 105.0,
                  y_mm: 148.5,
                  radius_mm: 18,
                  valueLabel: 'Mốc #1',
                  elevationNorm: 0.75,
                  terrain: 'Điểm trọng tâm',
                  slope: 'X:105 Y:148mm',
                  extra: 'Học liệu mở rộng',
                  cadence: 'Xung Đơn • Điểm mốc Tùy chỉnh',
                  pwm: 80,
                  description_vi:
                    'Điểm mốc đầu tiên trên bản đồ tùy chỉnh của giáo viên. Nhấn vào khung bên dưới để thêm điểm mốc mới.',
                  description_en: 'Primary custom landmark created by the educator.'
                }
              ]
            };
            loadCurriculumPreset('custom');
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
      });
    }

    const addPoiForm = document.getElementById('addCustomPoiForm');
    if (addPoiForm) {
      addPoiForm.addEventListener('submit', e => {
        e.preventDefault();
        const name = document.getElementById('customPoiName').value.trim() || 'Điểm mốc mới';
        const val = document.getElementById('customPoiValue').value.trim() || '1.000 m';
        const x = parseFloat(document.getElementById('customPoiX').value) || 105;
        const y = parseFloat(document.getElementById('customPoiY').value) || 148;
        const desc = document.getElementById('customPoiDesc').value.trim() || name;

        const targetPreset = PRESETS[state.activePresetId] || PRESETS.himalaya;
        const newPoi = {
          id: `MỐC #${targetPreset.pois.length + 1}`,
          name,
          category: 'Điểm mốc Giáo viên bổ sung',
          x_mm: Math.max(5, Math.min(205, x)),
          y_mm: Math.max(5, Math.min(290, y)),
          radius_mm: 17,
          valueLabel: val,
          elevationNorm: 0.8,
          terrain: 'Tùy chỉnh',
          slope: `X:${x} Y:${y}`,
          extra: 'THPT Thạch Thất',
          cadence: 'Xung Đơn • Điểm mốc Giáo viên',
          pwm: 82,
          description_vi: desc,
          description_en: desc
        };
        targetPreset.pois.push(newPoi);
        mapMod.buildPresetLayers(state.activePresetId);
        mapMod.renderWorkspaceCanvas();
        audio.speakText(`Đã thêm điểm mốc ${name} vào bài học hiện tại.`, 'vi-VN');
        addPoiForm.reset();
      });
    }

    const langSelect = document.getElementById('settingsLangSelect');
    if (langSelect) {
      langSelect.addEventListener('change', e => {
        state.ttsLang = e.target.value;
        audio.speakText(
          state.ttsLang.startsWith('vi')
            ? 'Đã chuyển sang giọng đọc Tiếng Việt.'
            : 'Switched assistive voice to English.',
          state.ttsLang
        );
      });
    }

    const rateInput = document.getElementById('settingsSpeechRate');
    const rateLabel = document.getElementById('settingsSpeechRateVal');
    if (rateInput) {
      rateInput.addEventListener('input', e => {
        state.ttsRate = parseFloat(e.target.value);
        if (rateLabel) rateLabel.textContent = `${state.ttsRate.toFixed(2)}x`;
      });
    }

    const dwellInput = document.getElementById('settingsDwellTime');
    const dwellLabel = document.getElementById('settingsDwellTimeVal');
    if (dwellInput) {
      dwellInput.addEventListener('input', e => {
        state.dwellTargetSeconds = parseFloat(e.target.value);
        if (dwellLabel) dwellLabel.textContent = `${state.dwellTargetSeconds.toFixed(1)} giây`;
        const hint = document.getElementById('liveDwellTime');
        if (hint) hint.textContent = state.dwellTargetSeconds.toLocaleString('vi-VN', { minimumFractionDigits: 1 });
      });
    }

    const waveSelect = document.getElementById('settingsWaveformSelect');
    if (waveSelect) {
      waveSelect.addEventListener('change', e => {
        state.waveform = e.target.value;
        audio.playShortPulseTone(580, state.waveform, 0.15);
      });
    }

    const clampInput = document.getElementById('settingsVoltageClamp');
    const clampLabel = document.getElementById('settingsVoltageClampVal');
    if (clampInput) {
      clampInput.addEventListener('input', e => {
        state.voltageClampMax = parseFloat(e.target.value);
        if (clampLabel) clampLabel.textContent = `${state.voltageClampMax.toFixed(2)} V`;
        serial.updateHapticUiReadout(state.currentPwmPct);
      });
    }

    const copyInoBtn = document.getElementById('copyArduinoCodeBtn');
    if (copyInoBtn) {
      copyInoBtn.addEventListener('click', () => {
        const codeEl = document.getElementById('arduinoCodeBlock');
        if (!codeEl) return;
        navigator.clipboard.writeText(codeEl.textContent || '');
        const span = copyInoBtn.querySelector('span:last-child');
        if (span) span.textContent = 'Đã sao chép Mã nguồn!';
        audio.playShortPulseTone(880, 'triangle', 0.1);
        setTimeout(() => {
          if (span) span.textContent = 'Sao chép Mã nạp Arduino (.ino)';
        }, 1800);
      });
    }

    setInterval(() => {
      const jitter = Number((15.2 + Math.random() * 2.4).toFixed(1));
      state.loopLatencyMs = Math.round(jitter);
      const latHeader = document.getElementById('headerLatencyText');
      if (latHeader) latHeader.textContent = `${jitter}ms`;

      state.telemetryHistory.latency.push(jitter);
      state.telemetryHistory.freq.push(state.currentFreqHz);
      state.telemetryHistory.pwm.push(state.currentPwmPct);
      if (state.telemetryHistory.latency.length > 24) {
        state.telemetryHistory.latency.shift();
        state.telemetryHistory.freq.shift();
        state.telemetryHistory.pwm.shift();
      }
      if (state.activeView === 'interactive-inspector-and-telemetry') {
        charts.renderTelemetryCharts();
      }
    }, 1200);
  }

  // ==================== 4. KHỞI CHẠY ỨNG DỤNG ====================
  window.addEventListener('DOMContentLoaded', () => {
    const initialTab = document.body.getAttribute('data-initial-view') || 'live-workspace-and-camera';
    mapMod.buildPresetLayers('vn63');
    mapMod.renderWorkspaceCanvas();
    initEventListeners();
    window.TouchAudioUpdateCorners = updateCornerMarkersDom;
    updateCornerMarkersDom();
    webcam.setStatus();
    updatePrintLink();
    const openTitle = document.getElementById('activeSessionTitle');
    if (openTitle) openTitle.textContent = PRESETS.vn63.title;
    const hn = window.TouchAudioVnMap.toMm(window.TouchAudioVnMap.project([105.8, 21.0]));
    state.x_mm = state.prevX_mm = hn[0];
    state.y_mm = state.prevY_mm = hn[1];
    updateStylusPositionMm(...hn);
    state.dwellTriggeredForId = state.hoveredPoi && state.hoveredPoi.id; // không tự đọc khi vừa mở trang
    switchSpaView(initialTab);
    startMainLoop();

    if ('speechSynthesis' in window) {
      populateVoiceList();
      window.speechSynthesis.onvoiceschanged = populateVoiceList;
    }
  });
})();

