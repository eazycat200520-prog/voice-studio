(function () {
  'use strict';
  const CFG = window.APP_CONFIG || {};
  const $ = function (id) { return document.getElementById(id); };

  const state = {
    engineId: window.VoiceEngines.defaultId,
    engine: window.VoiceEngines.get(window.VoiceEngines.defaultId),
    lastUrl: null,
    vcPreset: 'deep',
    vcBuffer: null,
    vcBeforeUrl: null,
    vcAfterUrl: null,
    recorder: null,
    chunks: []
  };

  /* ------------------------- بوابة الاشتراك ------------------------- */
  const GATE_KEY = 'vs_usage_v1';
  const Gate = {
    read: function () {
      try { return JSON.parse(localStorage.getItem(GATE_KEY)) || null; } catch (e) { return null; }
    },
    save: function (s) { try { localStorage.setItem(GATE_KEY, JSON.stringify(s)); } catch (e) {} },
    today: function () {
      const d = new Date().toDateString();
      let s = this.read();
      if (!s || s.day !== d) { s = { count: 0, day: d }; this.save(s); }
      return s;
    },
    count: function () { return this.today().count; },
    inc: function () { const s = this.today(); s.count += 1; this.save(s); renderUsage(); },
    reset: function () { this.save({ count: 0, day: new Date().toDateString() }); renderUsage(); },
    maxChars: function () {
      return CFG.subscription && CFG.subscription.enabled ? CFG.subscription.freeMaxChars : CFG.limits.maxChars;
    },
    blocked: function (text) {
      if (!CFG.subscription || !CFG.subscription.enabled) return null;
      if (text.length > CFG.subscription.freeMaxChars) return 'chars';
      if (this.count() >= CFG.subscription.trialGenerations) return 'count';
      return null;
    }
  };

  function renderUsage() {
    if ($('usageCount')) $('usageCount').textContent = String(Gate.count());
  }

  function renderGateCopy() {
    const on = CFG.subscription && CFG.subscription.enabled;
    if ($('modeBadge')) {
      $('modeBadge').textContent = on ? 'اشتراك مطلوب' : 'نسخة تجريبية';
      $('modeBadge').classList.toggle('live', !!on);
    }
    if ($('gateState')) {
      $('gateState').textContent = on
        ? 'الاشتراك شغّال: ' + CFG.subscription.trialGenerations + ' توليدات مجانية و' + CFG.subscription.freeMaxChars + ' حرف في المرة.'
        : 'الاشتراك مقفول دلوقتي — كل الميزات مفتوحة للتجربة.';
    }
    if ($('planPrice')) $('planPrice').textContent = (CFG.subscription && CFG.subscription.priceLabel) || '';
    if ($('planNote')) {
      $('planNote').textContent = (CFG.subscription && CFG.subscription.checkoutUrl)
        ? 'الدفع عبر رابط آمن.'
        : 'لسه مفيش رابط دفع متظبط — حطّه في js/config.js.';
    }
    if ($('paywallLimit')) $('paywallLimit').textContent = (CFG.subscription && CFG.subscription.trialGenerations) || 5;
    if ($('paywallChars')) $('paywallChars').textContent = (CFG.subscription && CFG.subscription.freeMaxChars) || 300;
  }

  function showPaywall(reason) {
    const m = $('paywall');
    if (!m) return;
    m.hidden = false;
    m.dataset.reason = reason || '';
  }
  function hidePaywall() { if ($('paywall')) $('paywall').hidden = true; }

  function goSubscribe() {
    const url = CFG.subscription && CFG.subscription.checkoutUrl;
    if (url) window.open(url, '_blank', 'noopener');
    else {
      hidePaywall();
      switchTab('account');
      setStatus('لسه مفيش رابط دفع متظبط — تقدر تضيفه من js/config.js', '');
    }
  }

  /* ------------------------- التنقل ------------------------- */
  function switchTab(name) {
    document.querySelectorAll('.tab').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === name);
    });
    ['tts', 'vc', 'account'].forEach(function (p) {
      const el = $('tab-' + p);
      if (el) el.hidden = p !== name;
    });
  }

  /* ------------------------- الأصوات ------------------------- */
  function fillVoices() {
    const sel = $('voiceSelect');
    if (!sel) return;
    sel.innerHTML = '';
    const voices = state.engine.voices && state.engine.voices.length
      ? state.engine.voices
      : (state.engine.refreshVoices ? state.engine.refreshVoices() : []);
    if (!voices.length) {
      const o = document.createElement('option');
      o.textContent = 'مفيش أصوات متاحة في المتصفح ده';
      o.value = '';
      sel.appendChild(o);
      return;
    }
    voices.forEach(function (v) {
      const o = document.createElement('option');
      o.value = v.id;
      o.textContent = v.label;
      sel.appendChild(o);
    });
    if ($('engineBadge')) $('engineBadge').textContent = state.engine.label + ' · ' + voices.length + ' صوت';
    if ($('engineFoot')) $('engineFoot').textContent = 'المحرك: ' + state.engine.label;
  }

  /* ------------------------- نص ← صوت ------------------------- */
  const EXAMPLES = [
    'لو بتدور على أكل بيتي طعمه زي بيت مامتك، مطعمنا مستنيك كل يوم من الضهر.',
    'يا جماعة العرض ده مش هيتكرر، اتصل بينا دلوقتي واحجز مكانك.',
    'اشترك النهاردة وخد شهر مجاني، ومن غير أي التزام.',
    'كل حاجة بتبدأ بفكرة، واحنا بنساعدك تحوّل فكرتك لمشروع ناجح.'
  ];

  function renderExamples() {
    const box = $('examples');
    if (!box) return;
    EXAMPLES.forEach(function (t) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = t.length > 38 ? t.slice(0, 38) + '…' : t;
      b.addEventListener('click', function () {
        $('text').value = t;
        updateCounter();
        $('text').focus();
      });
      box.appendChild(b);
    });
  }

  function updateCounter() {
    const t = $('text').value;
    $('counter').textContent = t.length + ' / ' + Gate.maxChars() + ' حرف';
    $('counter').style.color = t.length > Gate.maxChars() ? 'var(--danger)' : '';
  }

  function setStatus(msg, kind) {
    const el = $('status');
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'status' + (kind ? ' ' + kind : '');
  }

  function fmtDur(sec) {
    if (!isFinite(sec)) return '';
    const m = Math.floor(sec / 60), s = Math.round(sec % 60);
    return m + ':' + String(s).padStart(2, '0');
  }

  async function generate() {
    const text = $('text').value.trim();
    if (!text) { setStatus('اكتب نص الأول', 'error'); return; }
    const block = Gate.blocked(text);
    if (block) { showPaywall(block); return; }
    if (text.length > CFG.limits.maxChars) {
      setStatus('النص أطول من ' + CFG.limits.maxChars + ' حرف', 'error');
      return;
    }

    const btn = $('generateBtn');
    btn.disabled = true;
    setStatus('بيتولّد الصوت…');
    $('result').hidden = true;

    try {
      const res = await state.engine.synthesize({
        text: text,
        voice: $('voiceSelect').value,
        rate: Number($('rate').value),
        pitch: Number($('pitch').value)
      });

      if (res.previewOnly) {
        setStatus('اتشغّل بصوت المتصفح — ده معاينة بس من غير ملف للتحميل. غيّر المحرك لأصوات مايكروسوفت عشان تحمّل MP3.', '');
        return;
      }

      if (state.lastUrl) URL.revokeObjectURL(state.lastUrl);
      state.lastUrl = URL.createObjectURL(res.blob);
      $('player').src = state.lastUrl;
      $('downloadBtn').href = state.lastUrl;
      const ext = res.mime === 'audio/wav' ? '.wav' : '.mp3';
      $('downloadBtn').download = 'voice-over-' + Date.now() + ext;
      $('result').hidden = false;
      $('resultMeta').textContent = Math.round(res.blob.size / 1024) + ' كيلوبايت · ' +
        (res.engine === 'library' ? 'مكتبة الأصوات المصرية' : res.engine === 'edge' ? 'أصوات مايكروسوفت' : res.engine);
      Gate.inc();
      setStatus(res.note ? ('تم — الصوت جاهز. ' + res.note) : 'تم — الصوت جاهز', res.note ? '' : 'ok');
      $('player').play().catch(function () {});
    } catch (e) {
      setStatus((e && e.message) || 'حصل خطأ', 'error');
    } finally {
      btn.disabled = false;
    }
  }

  /* ------------------------- تغيير الصوت ------------------------- */
  function renderPresets() {
    const box = $('presets');
    if (!box) return;
    window.VoiceChange.presets.forEach(function (p) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (p.id === state.vcPreset ? ' active' : '');
      b.textContent = p.label;
      b.dataset.id = p.id;
      b.addEventListener('click', function () {
        state.vcPreset = p.id;
        box.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('active', c.dataset.id === p.id); });
      });
      box.appendChild(b);
    });
  }

  async function loadAudioFile(file) {
    if (!file) return;
    if (file.size > CFG.limits.maxUploadMB * 1024 * 1024) {
      $('vcStatus').textContent = 'الملف أكبر من ' + CFG.limits.maxUploadMB + ' ميجا';
      return;
    }
    try {
      const ab = await file.arrayBuffer();
      state.vcBuffer = await window.VoiceChange.decode(ab);
      if (state.vcBeforeUrl) URL.revokeObjectURL(state.vcBeforeUrl);
      state.vcBeforeUrl = URL.createObjectURL(file);
      $('vcBefore').src = state.vcBeforeUrl;
      $('fileInfo').textContent = file.name + ' · ' + fmtDur(state.vcBuffer.duration) + ' · ' + Math.round(file.size / 1024) + ' كيلوبايت';
      $('convertBtn').disabled = false;
      $('vcResult').hidden = false;
      $('vcAfter').removeAttribute('src');
      $('vcDownload').setAttribute('href', '#');
      $('vcStatus').textContent = 'الملف جاهز — اختار الصوت الجديد واضغط «غيّر الصوت»';
      $('vcStatus').className = 'status';
    } catch (e) {
      $('vcStatus').textContent = 'مش عارف أقرا الملف ده — جرّب MP3 أو WAV';
      $('vcStatus').className = 'status error';
    }
  }

  async function convertVoice() {
    if (!state.vcBuffer) return;
    const preset = window.VoiceChange.presets.find(function (p) { return p.id === state.vcPreset; }) ||
      window.VoiceChange.presets[0];
    const btn = $('convertBtn');
    btn.disabled = true;
    $('vcStatus').textContent = 'بيتغيّر الصوت…';
    $('vcStatus').className = 'status';
    try {
      const out = await window.VoiceChange.process(state.vcBuffer, preset);
      const wav = window.VoiceChange.encodeWav(out);
      if (state.vcAfterUrl) URL.revokeObjectURL(state.vcAfterUrl);
      state.vcAfterUrl = URL.createObjectURL(wav);
      $('vcAfter').src = state.vcAfterUrl;
      $('vcDownload').href = state.vcAfterUrl;
      $('vcDownload').download = 'voice-changed-' + preset.id + '.wav';
      $('vcMeta').textContent = preset.label + ' · ' + fmtDur(out.duration) + ' · ' + Math.round(wav.size / 1024) + ' كيلوبايت';
      $('vcResult').hidden = false;
      $('vcStatus').textContent = 'تم التغيير';
      $('vcStatus').className = 'status ok';
    } catch (e) {
      $('vcStatus').textContent = (e && e.message) || 'حصل خطأ في المعالجة';
      $('vcStatus').className = 'status error';
    } finally {
      btn.disabled = false;
    }
  }

  async function toggleRecord() {
    const btn = $('recordBtn');
    if (state.recorder && state.recorder.state === 'recording') {
      state.recorder.stop();
      btn.textContent = 'سجّل من المايك';
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      state.chunks = [];
      rec.ondataavailable = function (e) { if (e.data.size) state.chunks.push(e.data); };
      rec.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        const blob = new Blob(state.chunks, { type: rec.mimeType || 'audio/webm' });
        const file = new File([blob], 'recording.webm', { type: blob.type });
        loadAudioFile(file);
      };
      rec.start();
      state.recorder = rec;
      btn.textContent = 'إيقاف التسجيل';
      $('vcStatus').textContent = 'بيسجّل… اتكلم وبعدها اضغط إيقاف';
    } catch (e) {
      $('vcStatus').textContent = 'المايك مش متاح في المتصفح ده';
      $('vcStatus').className = 'status error';
    }
  }

  /* ------------------------- التهيئة ------------------------- */
  function init() {
    renderGateCopy();
    renderUsage();
    fillVoices();
    renderExamples();
    renderPresets();
    updateCounter();

    document.querySelectorAll('.tab').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.dataset.tab); });
    });

    $('text').addEventListener('input', updateCounter);
    $('clearBtn').addEventListener('click', function () {
      $('text').value = '';
      updateCounter();
      setStatus('');
      $('result').hidden = true;
    });

    $('rate').addEventListener('input', function () {
      $('rateOut').textContent = this.value === '0' ? 'عادي' : (this.value > 0 ? '+' : '') + this.value + '%';
    });
    $('pitch').addEventListener('input', function () {
      $('pitchOut').textContent = this.value === '0' ? 'عادي' : (this.value > 0 ? '+' : '') + this.value + ' Hz';
    });

    $('generateBtn').addEventListener('click', generate);
    $('stopBtn').addEventListener('click', function () {
      if (window.speechSynthesis) speechSynthesis.cancel();
    });

    $('pickBtn').addEventListener('click', function () { $('audioInput').click(); });
    $('audioInput').addEventListener('change', function (e) { loadAudioFile(e.target.files[0]); });
    $('recordBtn').addEventListener('click', toggleRecord);
    $('convertBtn').addEventListener('click', convertVoice);

    const dz = $('dropzone');
    ['dragenter', 'dragover'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('drag'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('drag'); });
    });
    dz.addEventListener('drop', function (e) {
      if (e.dataTransfer.files && e.dataTransfer.files[0]) loadAudioFile(e.dataTransfer.files[0]);
    });

    $('subscribeBtn').addEventListener('click', goSubscribe);
    $('paywallSubscribe').addEventListener('click', goSubscribe);
    $('paywallClose').addEventListener('click', hidePaywall);
    $('resetUsage').addEventListener('click', function () { Gate.reset(); });

    if (window.speechSynthesis) {
      speechSynthesis.onvoiceschanged = function () {
        if (state.engineId === 'browser') fillVoices();
      };
    }

    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }

    window.addEventListener('beforeunload', function () {
      [state.lastUrl, state.vcBeforeUrl, state.vcAfterUrl].forEach(function (u) { if (u) URL.revokeObjectURL(u); });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
