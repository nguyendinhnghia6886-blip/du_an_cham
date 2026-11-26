/**
 * ============================================================================
 * MODULE 3: BỘ TỔNG HỢP ÂM THANH 3D & GIỌNG ĐỌC TRỢ NĂNG AI (js/audio-tts.js)
 * Tích hợp Web Audio API (Oscillator + StereoPanner + Analyser) & Web Speech TTS
 * ============================================================================
 */

(function () {
  'use strict';

  const state = window.TouchAudioState;
  let audioCtx = null;
  let mainOsc = null;
  let mainGain = null;
  let stereoPanner = null;
  let analyserNode = null;
  let freqDataArray = null;

  function ensureAudioContext() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      audioCtx = new AudioContextClass();

      analyserNode = audioCtx.createAnalyser();
      analyserNode.fftSize = 64;
      freqDataArray = new Uint8Array(analyserNode.frequencyBinCount);

      stereoPanner = audioCtx.createStereoPanner ? audioCtx.createStereoPanner() : null;
      mainGain = audioCtx.createGain();
      mainGain.gain.setValueAtTime(0.0001, audioCtx.currentTime);

      if (stereoPanner) {
        mainGain.connect(stereoPanner);
        stereoPanner.connect(analyserNode);
      } else {
        mainGain.connect(analyserNode);
      }
      analyserNode.connect(audioCtx.destination);

      mainOsc = audioCtx.createOscillator();
      mainOsc.type = state.waveform;
      mainOsc.frequency.setValueAtTime(state.currentFreqHz, audioCtx.currentTime);
      mainOsc.connect(mainGain);
      mainOsc.start();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function playShortPulseTone(freq = 520, type = 'sine', duration = 0.07, pan = 0) {
    if (state.audioMuted) return;
    try {
      const ctx = ensureAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      const vol = 0.14 * state.masterVolume;
      gain.gain.setValueAtTime(vol, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

      if (ctx.createStereoPanner) {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime);
        osc.connect(gain);
        gain.connect(panner);
        panner.connect(analyserNode || ctx.destination);
      } else {
        osc.connect(gain);
        gain.connect(analyserNode || ctx.destination);
      }
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch (err) {
      // Bỏ qua nếu chưa có tương tác người dùng đầu tiên
    }
  }

  function updateContinuousSpatialSynth(active) {
    if (!audioCtx || !mainGain || !mainOsc) return;
    const now = audioCtx.currentTime;
    if (active && !state.audioMuted) {
      mainOsc.type = state.waveform;
      mainOsc.frequency.setTargetAtTime(state.currentFreqHz, now, 0.03);
      if (stereoPanner) {
        stereoPanner.pan.setTargetAtTime(Math.max(-1, Math.min(1, state.currentPan)), now, 0.03);
      }
      mainGain.gain.setTargetAtTime(0.06 * state.masterVolume, now, 0.04);
    } else {
      mainGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
  }

  // ---------- Chọn giọng đọc đúng ngôn ngữ ----------
  // Danh sách giọng của trình duyệt nạp bất đồng bộ -> lưu cache và cập nhật khi 'voiceschanged'
  let cachedVoices = [];
  function refreshVoices() {
    if ('speechSynthesis' in window) cachedVoices = window.speechSynthesis.getVoices() || [];
    return cachedVoices;
  }
  if ('speechSynthesis' in window) {
    refreshVoices();
    window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
  }

  function voiceMatchesLang(voice, langPrefix) {
    return !!(voice && voice.lang && voice.lang.toLowerCase().replace('_', '-').startsWith(langPrefix));
  }

  function pickVoice(targetLang) {
    const voices = cachedVoices.length ? cachedVoices : refreshVoices();
    const langPrefix = targetLang.split('-')[0].toLowerCase();

    // Giọng người dùng tự chọn chỉ được dùng nếu đúng ngôn ngữ (tránh giọng Anh đọc chữ Việt)
    if (state.ttsVoiceURI) {
      const chosen = voices.find(v => v.voiceURI === state.ttsVoiceURI);
      if (voiceMatchesLang(chosen, langPrefix)) return chosen;
    }

    const candidates = voices.filter(v => voiceMatchesLang(v, langPrefix));
    if (!candidates.length) return null;
    // Ưu tiên giọng tự nhiên chất lượng cao (Edge: HoaiMy/NamMinh Online Natural, Google...)
    const score = v => {
      const n = (v.name || '').toLowerCase();
      let s = 0;
      if (n.includes('natural')) s += 4;
      if (n.includes('online')) s += 2;
      if (n.includes('hoaimy') || n.includes('namminh') || n.includes('google')) s += 2;
      if (v.localService === false) s += 1;
      return s;
    };
    return candidates.sort((a, b) => score(b) - score(a))[0];
  }

  // ---------- Dự phòng: file giọng đọc tiếng Việt thu sẵn (audio/vi/*.mp3) ----------
  // Chrome trên Linux (và một số máy) không có giọng vi-VN. Các câu thuyết minh cố định được
  // thu sẵn thành MP3 bằng `node tools/gen-tts-audio.mjs` -> chạy được cả khi KHÔNG có Internet.
  // Hàm chia câu & băm (hash) phải giống hệt trong tools/gen-tts-audio.mjs.
  const ttsShared = window.TouchAudioTtsShared;
  const manifest = window.TouchAudioTtsManifest || {};

  let clipAudio = null;
  let clipQueue = [];

  function stopClips() {
    clipQueue = [];
    if (clipAudio) {
      clipAudio.onended = null;
      clipAudio.onerror = null;
      clipAudio.pause();
      clipAudio = null;
    }
  }

  // Trả về danh sách {sentence, url|null} cho từng câu của đoạn văn
  function resolveClips(text) {
    return ttsShared.splitSentences(text).map(sentence => {
      const key = ttsShared.hashText(sentence);
      return { sentence, url: manifest[key] ? `audio/vi/${key}.mp3` : null };
    });
  }

  function playClips(clips, onDone) {
    stopClips();
    clipQueue = clips.slice();
    let missing = 0;
    const playNext = () => {
      if (!clipQueue.length) {
        clipAudio = null;
        onDone(missing);
        return;
      }
      const clip = clipQueue.shift();
      if (!clip.url) {
        missing++;
        playNext();
        return;
      }
      const a = new Audio(clip.url);
      a.playbackRate = Math.max(0.5, Math.min(2, state.ttsRate || 1.0));
      a.volume = Math.max(0, Math.min(1, state.masterVolume));
      a.onended = playNext;
      a.onerror = () => {
        missing++;
        playNext();
      };
      clipAudio = a;
      a.play().catch(() => a.onerror && a.onerror());
    };
    playNext();
  }

  function speakText(text, langOverride) {
    if (!text) return;
    state.lastTranscript = '“' + text + '”';
    const transcriptEl = document.getElementById('liveVoiceTranscript');
    if (transcriptEl) transcriptEl.textContent = state.lastTranscript;
    if (state.audioMuted) return;

    const targetLang = langOverride || state.ttsLang || 'vi-VN';
    const serial = window.TouchAudioSerial;
    const ttsBadge = document.getElementById('ttsSpeakingBadge');
    const showBadge = on => ttsBadge && ttsBadge.classList.toggle('hidden', !on);

    // Dừng mọi câu đang đọc dở
    stopClips();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();

    const voice = 'speechSynthesis' in window ? pickVoice(targetLang) : null;

    if (!voice) {
      // Không có giọng đúng ngôn ngữ -> KHÔNG để giọng Anh đánh vần; phát file thu sẵn
      const clips = targetLang.startsWith('vi') ? resolveClips(text) : [];
      if (!clips.some(c => c.url)) {
        if (serial) {
          serial.appendSerialLog(
            `CẢNH_BÁO_TTS: Máy không có giọng ${targetLang} và câu này chưa có file thu sẵn. ` +
              'Hãy chạy "node tools/gen-tts-audio.mjs" hoặc dùng trình duyệt Microsoft Edge.',
            'text-secondary'
          );
        }
        return;
      }
      showBadge(true);
      playClips(clips, missing => {
        showBadge(false);
        if (missing && serial) {
          serial.appendSerialLog(
            `CẢNH_BÁO_TTS: Bỏ qua ${missing} câu chưa có file thu sẵn (chạy lại tools/gen-tts-audio.mjs).`,
            'text-secondary'
          );
        }
      });
      if (serial) {
        serial.appendSerialLog(
          'GIỌNG_ĐỌC_AI (thu sẵn) >> [' + targetLang + '] "' + text.slice(0, 58) + '..."',
          'text-tertiary'
        );
      }
      return;
    }

    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = voice.lang || targetLang;
      utter.voice = voice;
      utter.rate = state.ttsRate || 1.0;
      utter.volume = Math.max(0, Math.min(1, state.masterVolume));

      showBadge(true);
      utter.onend = () => showBadge(false);
      utter.onerror = () => showBadge(false);

      window.speechSynthesis.speak(utter);
      if (serial) {
        serial.appendSerialLog(
          'GIỌNG_ĐỌC_AI >> [' + voice.name + '] "' + text.slice(0, 58) + '..."',
          'text-tertiary'
        );
      }
    } catch (e) {
      showBadge(false);
    }
  }

  function sampleSpectrumData() {
    if (analyserNode && freqDataArray && state.continuousAudioEnabled) {
      analyserNode.getByteFrequencyData(freqDataArray);
      return freqDataArray;
    }
    return null;
  }

  window.TouchAudioAudio = {
    ensureAudioContext,
    playShortPulseTone,
    updateContinuousSpatialSynth,
    speakText,
    sampleSpectrumData
  };
})();

