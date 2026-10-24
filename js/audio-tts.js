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

  function speakText(text, langOverride) {
    if (!text) return;
    state.lastTranscript = '“' + text + '”';
    const transcriptEl = document.getElementById('liveVoiceTranscript');
    if (transcriptEl) transcriptEl.textContent = state.lastTranscript;

    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const targetLang = langOverride || state.ttsLang || 'vi-VN';
      utter.lang = targetLang;
      utter.rate = state.ttsRate || 1.0;

      const voices = window.speechSynthesis.getVoices();
      if (state.ttsVoiceURI) {
        const matched = voices.find(v => v.voiceURI === state.ttsVoiceURI);
        if (matched) utter.voice = matched;
      } else {
        const langPrefix = targetLang.split('-')[0].toLowerCase();
        const bestVoice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith(langPrefix));
        if (bestVoice) utter.voice = bestVoice;
      }

      const ttsBadge = document.getElementById('ttsSpeakingBadge');
      if (ttsBadge) ttsBadge.classList.remove('hidden');
      utter.onend = () => {
        if (ttsBadge) ttsBadge.classList.add('hidden');
      };
      utter.onerror = () => {
        if (ttsBadge) ttsBadge.classList.add('hidden');
      };

      window.speechSynthesis.speak(utter);
      if (window.TouchAudioSerial) {
        window.TouchAudioSerial.appendSerialLog(
          'GIỌNG_ĐỌC_AI >> [' + targetLang + '] "' + text.slice(0, 58) + '..."',
          'text-tertiary'
        );
      }
    } catch (e) {
      // Dự phòng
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

