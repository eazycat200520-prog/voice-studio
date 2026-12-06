/* تغيير الصوت في المتصفح: إزاحة نغمة + فلاتر + تعديل رنين، وتصدير WAV */
(function (global) {
  'use strict';

  const PRESETS = [
    { id: 'deep',     label: 'راجل عميق',  semitones: -4, filters: [{ type: 'lowshelf', freq: 220, gain: 4 }] },
    { id: 'female',   label: 'صوت ست',     semitones: 4,  filters: [{ type: 'peaking', freq: 2600, gain: 3, Q: 1 }] },
    { id: 'child',    label: 'طفل',        semitones: 7,  filters: [{ type: 'highshelf', freq: 3200, gain: 2 }] },
    { id: 'narrator', label: 'مذيع راديو', semitones: -1, compress: true, filters: [{ type: 'peaking', freq: 3000, gain: 4, Q: 1.2 }] },
    { id: 'robot',    label: 'روبوت',      semitones: 0,  ring: 70 },
    { id: 'whisper',  label: 'همس',        semitones: 0,  filters: [{ type: 'highpass', freq: 800 }] }
  ];

  function hann(n) {
    const w = new Float32Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    return w;
  }

  function resample(data, ratio) {
    const outLen = Math.max(1, Math.floor(data.length / ratio));
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const x = i * ratio;
      const i0 = Math.floor(x);
      const f = x - i0;
      out[i] = (data[i0] || 0) * (1 - f) + (data[i0 + 1] || 0) * f;
    }
    return out;
  }

  function timeStretch(data, factor) {
    const grain = 2048;
    if (Math.abs(factor - 1) < 0.001) return data;
    const hopIn = Math.floor(grain / 2);
    const hopOut = Math.max(1, Math.floor(hopIn * factor));
    const outLen = Math.max(1, Math.floor(data.length * factor));
    const out = new Float32Array(outLen + grain);
    const norm = new Float32Array(outLen + grain);
    const win = hann(grain);
    let inPos = 0, outPos = 0;
    while (inPos + grain < data.length && outPos + grain < out.length) {
      for (let i = 0; i < grain; i++) {
        out[outPos + i] += data[inPos + i] * win[i];
        norm[outPos + i] += win[i];
      }
      inPos += hopIn;
      outPos += hopOut;
    }
    for (let i = 0; i < out.length; i++) if (norm[i] > 1e-6) out[i] /= norm[i];
    return out.subarray(0, outLen);
  }

  function pitchShiftChannel(data, semitones) {
    if (!semitones) return data;
    const ratio = Math.pow(2, semitones / 12);
    const shortened = resample(data, ratio);      // يغيّر النغمة والزمن
    return timeStretch(shortened, ratio);         // يرجّع الزمن زي ما كان
  }

  function encodeWav(buffer) {
    const numCh = buffer.numberOfChannels;
    const len = buffer.length;
    const sampleRate = buffer.sampleRate;
    const bytes = 44 + len * numCh * 2;
    const ab = new ArrayBuffer(bytes);
    const view = new DataView(ab);
    function str(off, s) { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); view.setUint32(4, bytes - 8, true); str(8, 'WAVE');
    str(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, numCh, true); view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numCh * 2, true); view.setUint16(32, numCh * 2, true);
    view.setUint16(34, 16, true); str(36, 'data'); view.setUint32(40, len * numCh * 2, true);
    const channels = [];
    for (let c = 0; c < numCh; c++) channels.push(buffer.getChannelData(c));
    let off = 44;
    for (let i = 0; i < len; i++) {
      for (let c = 0; c < numCh; c++) {
        const s = Math.max(-1, Math.min(1, channels[c][i]));
        view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        off += 2;
      }
    }
    return new Blob([ab], { type: 'audio/wav' });
  }

  async function process(buffer, preset) {
    const semis = preset.semitones || 0;
    const shifted = new AudioBuffer({
      length: buffer.length,
      numberOfChannels: buffer.numberOfChannels,
      sampleRate: buffer.sampleRate
    });
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c);
      shifted.copyToChannel(pitchShiftChannel(data, semis), c);
    }

    const off = new OfflineAudioContext(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
    const src = off.createBufferSource();
    src.buffer = shifted;
    let node = src;

    (preset.filters || []).forEach(function (f) {
      const bq = off.createBiquadFilter();
      bq.type = f.type;
      bq.frequency.value = f.freq;
      if (f.gain !== undefined) bq.gain.value = f.gain;
      if (f.Q !== undefined) bq.Q.value = f.Q;
      node.connect(bq);
      node = bq;
    });

    if (preset.compress) {
      const comp = off.createDynamicsCompressor();
      comp.threshold.value = -22;
      comp.ratio.value = 4;
      node.connect(comp);
      node = comp;
    }

    if (preset.ring) {
      const ringGain = off.createGain();
      ringGain.gain.value = 0.5;
      const osc = off.createOscillator();
      osc.frequency.value = preset.ring;
      osc.connect(ringGain.gain);
      osc.start();
      node.connect(ringGain);
      node = ringGain;
    }

    node.connect(off.destination);
    src.start();
    return await off.startRendering();
  }

  global.VoiceChange = {
    presets: PRESETS,
    process: process,
    encodeWav: encodeWav,
    async decode(arrayBuffer) {
      const ctx = new (global.AudioContext || global.webkitAudioContext)();
      const buf = await ctx.decodeAudioData(arrayBuffer.slice(0));
      ctx.close && ctx.close();
      return buf;
    }
  };
})(window);
