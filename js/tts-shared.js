/**
 * ============================================================================
 * TIỆN ÍCH DÙNG CHUNG CHO GIỌNG ĐỌC THU SẴN (js/tts-shared.js)
 * Dùng ở cả trình duyệt (audio-tts.js) và công cụ tạo file (tools/gen-tts-audio.mjs)
 * để tên file MP3 của từng câu luôn khớp nhau.
 * ============================================================================
 */

(function (root) {
  'use strict';

  function normalize(text) {
    return String(text).normalize('NFC').replace(/\s+/g, ' ').trim();
  }

  // Tách đoạn văn thành từng câu (dấu . ! ? theo sau là khoảng trắng).
  // Không cắt số kiểu "8.848" vì sau dấu chấm không có khoảng trắng.
  function splitSentences(text) {
    return normalize(text)
      .split(/(?<=[.!?])\s+/)
      .map(s => s.trim())
      .filter(Boolean);
  }

  // Băm FNV-1a 32-bit trên byte UTF-8 -> tên file ổn định
  function hashText(text) {
    const bytes = new TextEncoder().encode(normalize(text));
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) {
      h ^= bytes[i];
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  }

  root.TouchAudioTtsShared = { normalize, splitSentences, hashText };
})(typeof window !== 'undefined' ? window : globalThis);
