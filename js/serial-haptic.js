/**
 * ============================================================================
 * MODULE 4: GIAO TIẾP WEB SERIAL API & ĐIỀU KHIỂN RUNG VI MÔ (js/serial-haptic.js)
 * Kết nối cổng USB Serial (115200 bps) tới Arduino Nano V3 (chân PWM D9)
 * ============================================================================
 */

(function () {
  'use strict';

  const state = window.TouchAudioState;

  function appendSerialLog(message, colorClass = '') {
    const now = new Date();
    const timeStr =
      '[' +
      now.toTimeString().split(' ')[0] +
      '.' +
      String(now.getMilliseconds()).padStart(3, '0').slice(0, 2) +
      ']';
    const entry = { time: timeStr, message, colorClass };
    state.serialLogs.push(entry);
    if (state.serialLogs.length > 120) state.serialLogs.shift();

    const terminal = document.getElementById('serial-terminal');
    const cursor = document.getElementById('terminal-cursor');
    if (terminal && cursor) {
      const line = document.createElement('div');
      if (colorClass) line.className = colorClass;
      line.textContent = `${timeStr} ${message}`;
      terminal.insertBefore(line, cursor);
      terminal.scrollTop = terminal.scrollHeight;
    }
  }

  function updateHapticUiReadout(pwmPct, cadenceLabel) {
    const dutyEl = document.getElementById('hapticDutyPct');
    const voltEl = document.getElementById('hapticVoltOut');
    const barEl = document.getElementById('hapticDutyBar');
    const cadEl = document.getElementById('hapticCadenceText');
    const sidebarHz = document.getElementById('sidebarHapticHz');
    const sidebarBar = document.getElementById('sidebarHapticBar');

    const safePct = Math.max(10, Math.min(100, Math.round(pwmPct)));
    const voltageOut = ((safePct / 100) * state.voltageClampMax).toFixed(1);
    const hz = Math.round(120 + (safePct / 100) * 140);

    if (dutyEl) dutyEl.textContent = `${safePct}%`;
    if (voltEl) voltEl.textContent = `(Áp ra ${voltageOut}V)`;
    if (barEl) barEl.style.width = `${safePct}%`;
    if (cadEl && cadenceLabel) cadEl.textContent = cadenceLabel;
    if (sidebarHz) sidebarHz.textContent = `${hz} Hz`;
    if (sidebarBar) sidebarBar.style.width = `${safePct}%`;
  }

  function updateSerialStatusBadges() {
    const comBadge = document.getElementById('sidebarComBadge');
    const nanoText = document.getElementById('sidebarNanoStatus');
    const connectBtnText = document.getElementById('connectSerialBtnText');
    if (comBadge) comBadge.textContent = state.serialConnected ? 'USB THỰC' : 'COM4';
    if (nanoText) nanoText.textContent = state.serialConnected ? 'Đã kết nối Nano V3' : 'Nano V3 Hoạt động';
    if (connectBtnText) connectBtnText.textContent = state.serialConnected ? 'Đã nối (115200)' : 'Kết nối Cổng USB';
  }

  async function sendSerialCommand(pwmPercent, durationMs, patternName, quiet = false) {
    const maxSafePwm = Math.round((state.voltageClampMax / 5.0) * 255);
    const rawPwm = Math.round((pwmPercent / 100) * maxSafePwm);
    const clampedPwm = Math.max(0, Math.min(255, rawPwm));
    const cmdStr = `PWM:${clampedPwm};DUR:${durationMs};PAT:${patternName}\n`;

    state.currentPwmPct = Math.round((pwmPercent * state.hapticBaselinePct) / 100);
    updateHapticUiReadout(state.currentPwmPct, patternName);

    if (state.serialConnected && state.serialWriter) {
      try {
        const encoder = new TextEncoder();
        await state.serialWriter.write(encoder.encode(cmdStr));
        if (!quiet) appendSerialLog(`PHÁT_SERIAL >> ${cmdStr.trim()}`, 'text-secondary font-bold');
      } catch (err) {
        appendSerialLog(`LỖI_SERIAL: ${err.message}`, 'text-error');
      }
    } else if (!quiet) {
      appendSerialLog(`MÔ_PHỎNG_TX >> ${cmdStr.trim()} (Chân D9 -> 2N2222)`, 'text-secondary');
    }

    if (navigator.vibrate) {
      navigator.vibrate(durationMs);
    }
  }

  async function readSerialLoop(port) {
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (port.readable) {
        const reader = port.readable.getReader();
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() || '';
            lines.forEach(line => {
              if (line.trim()) appendSerialLog(`NHẬN_NANO << ${line.trim()}`, 'text-tertiary');
            });
          }
        } finally {
          reader.releaseLock();
        }
      }
    } catch (e) {
      state.serialConnected = false;
      state.serialPortName = 'COM4 (Mô phỏng)';
      updateSerialStatusBadges();
    }
  }

  async function connectWebSerial() {
    const audio = window.TouchAudioAudio;
    if (!('serial' in navigator)) {
      appendSerialLog(
        'CẢNH BÁO: Trình duyệt không hỗ trợ Web Serial API (Hãy dùng Chrome/Edge trên máy tính). Đang chạy chế độ Mô phỏng.',
        'text-secondary'
      );
      if (audio) audio.playShortPulseTone(320, 'sawtooth', 0.15);
      return;
    }
    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: 115200 });
      state.serialPort = port;
      state.serialWriter = port.writable.getWriter();
      state.serialConnected = true;
      state.serialPortName = 'USB-CH340';

      updateSerialStatusBadges();
      appendSerialLog('ĐÃ KẾT NỐI: Mạch Arduino Nano V3 (CH340) @ 115200bps sẵn sàng!', 'text-tertiary font-bold');
      sendSerialCommand(80, 60, 'CLICK');
      if (audio) audio.playShortPulseTone(880, 'triangle', 0.12);

      readSerialLoop(port);
    } catch (err) {
      appendSerialLog(
        `THÔNG BÁO: Đang dùng chế độ Mô phỏng Nano V3 (${err.message || 'Đã hủy chọn cổng'})`,
        'text-primary'
      );
    }
  }

  window.TouchAudioSerial = {
    appendSerialLog,
    updateHapticUiReadout,
    updateSerialStatusBadges,
    sendSerialCommand,
    connectWebSerial
  };
})();

