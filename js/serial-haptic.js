/**
 * ============================================================================
 * MODULE 4: GIAO TIẾP WEB SERIAL API & ĐIỀU KHIỂN RUNG VI MÔ (js/serial-haptic.js)
 * Kết nối cổng USB Serial (115200 bps) tới mạch TouchAudio
 * ============================================================================
 */

(function () {
  'use strict';

  const state = window.TouchAudioState;
  const encoder = new TextEncoder();
  let connecting = false;
  let connection = null;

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
      if (terminal.childElementCount > 121) terminal.firstElementChild.remove();
      terminal.scrollTop = terminal.scrollHeight;
    }
  }

  function updateHapticUiReadout(pwmPct, cadenceLabel) {
    const dutyEl = document.getElementById('hapticDutyPct');
    const barEl = document.getElementById('hapticDutyBar');
    const cadEl = document.getElementById('hapticCadenceText');
    const sidebarDuty = document.getElementById('sidebarHapticDuty');
    const sidebarBar = document.getElementById('sidebarHapticBar');

    const safePct = Math.max(0, Math.min(100, Math.round(pwmPct)));

    if (dutyEl) dutyEl.textContent = `${safePct}%`;
    if (barEl) barEl.style.width = `${safePct}%`;
    if (cadEl && cadenceLabel) cadEl.textContent = cadenceLabel;
    if (sidebarDuty) sidebarDuty.textContent = `${safePct}% PWM`;
    if (sidebarBar) sidebarBar.style.width = `${safePct}%`;
  }

  function updateSerialStatusBadges() {
    const connected = state.serialConnected;
    const fixedPulses = connected && connection?.protocol === 'legacy';
    const badge = document.getElementById('sidebarComBadge');
    const status = document.getElementById('sidebarSerialStatus');
    const button = document.getElementById('connectSerialBtnText');
    const portStatus = document.getElementById('serialPortStatus');
    if (badge) badge.textContent = connected ? 'USB' : '—';
    if (status) status.textContent = connected ? state.serialPortName : 'Kết nối USB';
    if (button) button.textContent = connected ? 'Ngắt kết nối USB' : 'Kết nối Cổng USB';
    if (portStatus) portStatus.textContent = connected ? state.serialPortName : 'Chưa kết nối';
    const mode = document.getElementById('hapticDeviceMode');
    if (mode) {
      mode.textContent = fixedPulses
        ? 'Firmware trên bo dùng xung rung định sẵn. Thanh cường độ PWM dùng với firmware mới.'
        : '';
    }
    const intensity = document.getElementById('haptic-intensity');
    if (intensity) intensity.disabled = fixedPulses;
    document.querySelectorAll('.connect-serial-trigger').forEach(trigger => {
      trigger.title = connected ? 'Ngắt kết nối USB' : 'Kết nối cổng USB';
    });
  }

  async function writeCommand(command, quiet = false) {
    if (!state.serialConnected || !connection) {
      if (!quiet) appendSerialLog(`MÔ_PHỎNG_TX >> ${command}`, 'text-secondary');
      return;
    }
    try {
      const session = connection;
      if (session.protocol === 'legacy') {
        const pulse = /DUR:(\d+);PAT:(\w+)$/.exec(command);
        if (pulse) clearTimeout(session.secondPulse);
        const duration = pulse ? Number(pulse[1]) : 0;
        const double = pulse?.[2] === 'DOUBLE';
        const wireCommand = !pulse ? 'I' : double || duration < 185 ? 'V' : duration < 650 ? 'T' : 'M';
        if (!command.startsWith('PWM:0;')) {
          await session.writer.write(encoder.encode(wireCommand));
          if (double && connection === session && !session.closed) {
            session.secondPulse = setTimeout(() => {
              if (connection === session && !session.closed) {
                session.writer.write(encoder.encode('V')).catch(err => {
                  appendSerialLog(`LỖI_SERIAL · ${err.message}`, 'text-error');
                });
              }
            }, 220);
          }
        }
        if (!quiet) appendSerialLog(`PHÁT_USB >> ${command.startsWith('PWM:0;') ? 'Bỏ qua xung 0%' : wireCommand}`, 'text-secondary');
        return;
      }
      await session.writer.write(encoder.encode(`${command}\n`));
      if (!quiet) appendSerialLog(`PHÁT_SERIAL >> ${command}`, 'text-secondary font-bold');
    } catch (err) {
      appendSerialLog(`LỖI_SERIAL · ${err.message}`, 'text-error');
    }
  }

  function sendManualCommand(command) {
    const input = command.trim().toUpperCase();
    const pulse = /^PWM:(\d{1,3});DUR:(\d{1,4});PAT:(CLICK|BUZZ|RAMP|DOUBLE)$/.exec(input);
    if (input === 'PING' || input === 'STATUS' ||
        (pulse && Number(pulse[1]) <= 255 && Number(pulse[2]) <= 1000 &&
         Number(pulse[2]) >= (pulse[3] === 'DOUBLE' ? 2 : 1))) {
      return writeCommand(input);
    }
    appendSerialLog('Lệnh không hợp lệ. Nhập PING, STATUS hoặc PWM:200;DUR:50;PAT:CLICK.', 'text-error');
  }

  function sendSerialCommand(pwmPercent, durationMs, patternName, quiet = false) {
    const pct = Math.max(0, Math.min(100, Math.round(pwmPercent * state.hapticBaselinePct / 100)));
    const maxPwm = state.serialPortName === 'Arduino Nano V3' ? 168 : 255;
    const pwm = Math.round(pct * maxPwm / 100);
    const duration = Math.max(patternName === 'DOUBLE' ? 2 : 1, Math.min(1000, Math.round(durationMs)));
    state.currentPwmPct = pct;
    updateHapticUiReadout(pct, patternName);
    if (!state.serialConnected && navigator.vibrate) navigator.vibrate(duration);
    return writeCommand(`PWM:${pwm};DUR:${duration};PAT:${patternName}`, quiet);
  }

  async function readSerialLoop(session) {
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (true) {
        const { value, done } = await session.reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop();
        if (buffer.length > 1024) buffer = '';
        for (const line of lines.map(line => line.trim()).filter(Boolean)) {
          appendSerialLog(`NHẬN_USB << ${line}`, line.startsWith('ERR ') ? 'text-error' : 'text-tertiary');
          if (/^READY TOUCHAUDIO_ESP32S3 GPIO:\d+$/.test(line)) {
            session.confirm({ name: 'ESP32-S3 SuperMini', protocol: 'pwm' });
          } else if (session.nativeUsb && /^Trang thai: .*tong so nhip rung: \d+/.test(line)) {
            session.confirm({ name: 'ESP32-S3 SuperMini', protocol: 'legacy' });
          } else if (session.nativeUsb && /^READY TouchAudio\b/.test(line)) {
            // A boot banner identifies the protocol; a status reply confirms RX and TX.
            session.probe = 'I';
          } else if (line.includes('NANO_V3_OK')) {
            session.confirm({ name: 'Arduino Nano V3', protocol: 'pwm' });
          }
        }
      }
    } catch (err) {
      appendSerialLog(`LỖI ĐỌC USB · ${err.message}`, 'text-error');
    } finally {
      session.closed = true;
      clearTimeout(session.secondPulse);
      session.confirm(null);
      const wasConnected = state.serialConnected;
      state.serialConnected = false;
      state.serialPortName = '';
      updateSerialStatusBadges();
      session.reader.releaseLock();
      session.writer.releaseLock();
      try {
        await session.port.close();
      } catch {
        // The physical device may already have been removed.
      } finally {
        connection = null;
        if (wasConnected) appendSerialLog('Đã ngắt kết nối USB.', 'text-secondary');
      }
    }
  }

  async function connectWebSerial() {
    if (connecting) return;
    if (connection) {
      await connection.reader.cancel().catch(() => {});
      return;
    }
    const status = document.getElementById('sidebarSerialStatus');
    const details = document.getElementById('serialConnectionMessage');
    if (details) details.textContent = '';
    if (!navigator.serial) {
      const message = 'Mở dự án bằng Chrome hoặc Edge tại localhost hoặc HTTPS để dùng Web Serial.';
      if (status) status.textContent = 'Cần Chrome hoặc Edge';
      if (details) details.textContent = message;
      appendSerialLog(message, 'text-error');
      return;
    }

    connecting = true;
    let timer;
    let retries;
    let stage = 'choose';
    try {
      const grantedPorts = await navigator.serial.getPorts();
      const espPorts = grantedPorts.filter(candidate => {
        const { usbVendorId, usbProductId } = candidate.getInfo();
        return usbVendorId === 0x303a && usbProductId === 0x1001;
      });
      const port = espPorts.length === 1 ? espPorts[0] : await navigator.serial.requestPort();
      const { usbVendorId, usbProductId } = port.getInfo();
      const nativeUsb = usbVendorId === 0x303a && usbProductId === 0x1001;
      stage = 'open';
      if (status) status.textContent = 'Đang kiểm tra mạch…';
      await port.open({ baudRate: 115200 });
      if (nativeUsb) {
        try {
          await port.setSignals({ dataTerminalReady: true, requestToSend: false });
        } catch (err) {
          await port.close().catch(() => {});
          throw err;
        }
      }
      stage = 'probe';
      const reader = port.readable.getReader();
      const writer = port.writable.getWriter();
      let confirm;
      const ready = new Promise(resolve => { confirm = resolve; });
      const session = { port, reader, writer, confirm, nativeUsb, probe: 'PING\n' };
      connection = session;
      const read = readSerialLoop(session);
      const ping = () => writer.write(encoder.encode(session.probe)).catch(() => confirm(null));
      ping();
      retries = setInterval(ping, 600);
      timer = setTimeout(() => confirm(null), 4500);
      const board = await ready;
      clearInterval(retries);
      if (!board || session.closed) {
        await reader.cancel().catch(() => {});
        await read;
        throw new Error('Mạch không phản hồi. Kiểm tra firmware và cổng USB.');
      }
      session.protocol = board.protocol;
      state.serialPortName = board.name;
      state.serialConnected = true;
      updateSerialStatusBadges();
      appendSerialLog(`Đã xác nhận ${board.name} qua USB ở 115200 bps.`, 'text-tertiary font-bold');
      window.TouchAudioAudio?.playShortPulseTone(880, 'triangle', 0.12);
    } catch (err) {
      updateSerialStatusBadges();
      if (err.name !== 'NotFoundError') {
        const message = stage === 'open'
          ? 'Chrome không mở được cổng. Đóng Serial Monitor hoặc tab khác đang giữ cổng, rồi kết nối lại.'
          : stage === 'probe'
            ? 'Đã mở cổng USB nhưng chưa nhận được phản hồi TouchAudio từ mạch.'
            : 'Chrome không thể chọn thiết bị Serial.';
        if (status) status.textContent = stage === 'probe' ? 'Mạch chưa phản hồi' : 'Lỗi mở USB';
        if (details) details.textContent = message;
        appendSerialLog(`${message} (${err.message})`, 'text-error');
      }
    } finally {
      clearInterval(retries);
      clearTimeout(timer);
      connecting = false;
    }
  }

  window.TouchAudioSerial = {
    appendSerialLog,
    updateHapticUiReadout,
    sendSerialCommand,
    sendManualCommand,
    connectWebSerial
  };
})();
