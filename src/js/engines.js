/* طبقة محركات الصوت — كل محرك بيعمل synthesize() ويرجع {blob, mime} */
(function (global) {
  'use strict';

  const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
  const SEC_MS_GEC_VERSION = '1-130.0.2849.68';
  const EDGE_WSS = 'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1';

  const VOICES = [
    { id: 'ar-EG-SalmaNeural',  label: 'سلمى — مصرية (أنثى)',   locale: 'ar-EG' },
    { id: 'ar-EG-ShakirNeural', label: 'شاكر — مصري (راجل)',    locale: 'ar-EG' },
    { id: 'ar-SA-ZariyahNeural',label: 'زارية — خليجية (أنثى)', locale: 'ar-SA' },
    { id: 'ar-SA-HamedNeural',  label: 'حامد — خليجي (راجل)',   locale: 'ar-SA' },
    { id: 'ar-SY-AmanyNeural',  label: 'أماني — شامية (أنثى)',  locale: 'ar-SY' },
    { id: 'ar-SY-LaithNeural',  label: 'ليث — شامي (راجل)',     locale: 'ar-SY' },
    { id: 'ar-JO-SanaNeural',   label: 'سناء — أردنية (أنثى)',  locale: 'ar-JO' },
    { id: 'ar-MA-MounaNeural',  label: 'منى — مغربية (أنثى)',   locale: 'ar-MA' },
    { id: 'ar-IQ-RanaNeural',   label: 'رنا — عراقية (أنثى)',   locale: 'ar-IQ' },
    { id: 'en-US-AriaNeural',   label: 'Aria — English (female)', locale: 'en-US' },
    { id: 'en-US-GuyNeural',    label: 'Guy — English (male)',    locale: 'en-US' }
  ];

  function uuid() {
    if (global.crypto && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '');
    return 'xxxxxxxxxxxx4xxxyxxxxxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  async function secMsGec() {
    let ticks = Math.floor(Date.now() / 1000 + 11644473600) * 1e7;
    ticks -= ticks % 3e9;
    const data = new TextEncoder().encode(String(ticks) + TRUSTED_CLIENT_TOKEN);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash))
      .map(function (b) { return b.toString(16).padStart(2, '0'); })
      .join('').toUpperCase();
  }

  function escapeXml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  function buildSsml(text, voice, rate, pitch) {
    const r = (rate >= 0 ? '+' : '') + rate + '%';
    const p = (pitch >= 0 ? '+' : '') + pitch + 'Hz';
    return "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ar-EG'>" +
      "<voice name='" + voice + "'><prosody pitch='" + p + "' rate='" + r + "' volume='+0%'>" +
      escapeXml(text) + '</prosody></voice></speak>';
  }

  /* ---------- محرك ١: أصوات Edge/Azure المجانية بدون مفتاح ---------- */
  class EdgeEngine {
    constructor() {
      this.id = 'edge';
      this.label = 'أصوات مصرية مجانية';
      this.voices = VOICES;
      this.needsNetwork = true;
    }

    async synthesize(opts) {
      const text = (opts.text || '').trim();
      const voice = opts.voice || 'ar-EG-SalmaNeural';
      const rate = Number(opts.rate || 0);
      const pitch = Number(opts.pitch || 0);
      if (!text) throw new Error('النص فاضي');
      if (!('WebSocket' in global)) throw new Error('المتصفح مش بيدعم WebSocket');

      const gec = await secMsGec();
      const url = EDGE_WSS + '?TrustedClientToken=' + TRUSTED_CLIENT_TOKEN +
        '&Sec-MS-GEC=' + gec + '&Sec-MS-GEC-Version=' + SEC_MS_GEC_VERSION +
        '&ConnectionId=' + uuid();

      return new Promise(function (resolve, reject) {
        let settled = false;
        const chunks = [];
        const ws = new WebSocket(url);
        ws.binaryType = 'arraybuffer';

        const timer = setTimeout(function () { fail('محرك الصوت مردّش في الوقت المناسب'); }, 45000);

        function cleanup() {
          clearTimeout(timer);
          try { ws.close(); } catch (e) {}
        }
        function fail(msg) {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error(msg));
        }
        function succeed() {
          if (settled) return;
          if (!chunks.length) return fail('مفيش صوت رجع من المحرك');
          settled = true;
          cleanup();
          const blob = new Blob(chunks, { type: 'audio/mpeg' });
          resolve({ blob: blob, mime: 'audio/mpeg', engine: 'edge', voice: voice });
        }

        ws.onopen = function () {
          const ts = new Date().toString();
          const cfg = JSON.stringify({
            context: { synthesis: { audio: {
              metadataoptions: { sentenceBoundaryEnabled: false, wordBoundaryEnabled: false },
              outputFormat: 'audio-24khz-48kbitrate-mono-mp3'
            } } }
          });
          ws.send('X-Timestamp:' + ts + '\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n' + cfg);
          ws.send('X-RequestId:' + uuid() + '\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:' + ts +
            '\r\nPath:ssml\r\n\r\n' + buildSsml(text, voice, rate, pitch));
        };

        ws.onmessage = function (ev) {
          if (typeof ev.data === 'string') {
            if (ev.data.indexOf('Path:turn.end') !== -1) succeed();
            return;
          }
          const buf = new Uint8Array(ev.data);
          if (buf.length < 2) return;
          const headerLen = (buf[0] << 8) | buf[1];
          const header = new TextDecoder().decode(buf.subarray(2, 2 + headerLen));
          if (header.indexOf('Path:audio') !== -1) {
            chunks.push(buf.slice(2 + headerLen));
          }
        };

        ws.onerror = function () { fail('تعذر الاتصال بمحرك الصوت — اتأكد من الإنترنت'); };
        ws.onclose = function () { if (!settled) fail('انقطع الاتصال بمحرك الصوت'); };
      });
    }
  }


  /* ---------- محرك ١أ: نفس الأصوات من خلال سيرفر Cloudflare (بيشتغل من المتصفح) ---------- */
  class ProxyEngine {
    constructor(url) {
      this.id = 'proxy';
      this.label = 'أصوات مصرية مجانية';
      this.voices = VOICES;
      this.url = url || '';
      this.needsNetwork = true;
    }
    async synthesize(opts) {
      const text = (opts.text || '').trim();
      if (!text) throw new Error('النص فاضي');
      if (!this.url) return edge.synthesize(opts);
      const res = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text,
          voice: opts.voice || 'ar-EG-SalmaNeural',
          rate: Number(opts.rate || 0),
          pitch: Number(opts.pitch || 0)
        })
      });
      if (!res.ok) throw new Error('سيرفر الصوت رفض الطلب (' + res.status + ')');
      const blob = await res.blob();
      if (!blob.size) throw new Error('مفيش صوت رجع من السيرفر');
      return { blob: blob, mime: 'audio/mpeg', engine: 'edge', voice: opts.voice };
    }
  }


  /* ---------- محرك ١ب: مكتبة الأصوات المصرية (استنساخ F5-TTS على GPU) ---------- */
  const LIB_VOICES = [
    { id: 'a', label: 'أنثى ١ — صوت دافي (مكتبة)', locale: 'ar-EG' },
    { id: 'b', label: 'راجل ١ — صوت غليظ (مكتبة)', locale: 'ar-EG' },
    { id: 'c', label: 'راجل ٢ — صوت واطي (مكتبة)', locale: 'ar-EG' },
    { id: 'd', label: 'أنثى ٢ — صوت حاد (مكتبة)',  locale: 'ar-EG' },
    { id: 'e', label: 'راجل ٣ — صوت متوسط (مكتبة)', locale: 'ar-EG' }
  ];

  class LibraryEngine {
    constructor(url) {
      this.id = 'library';
      this.label = 'مكتبة أصوات مصرية';
      this.voices = LIB_VOICES;
      this.url = url || '';
      this.needsNetwork = true;
    }
    async synthesize(opts) {
      const text = (opts.text || '').trim();
      if (!text) throw new Error('النص فاضي');
      if (!this.url) return proxy.synthesize(opts);
      const endpoint = this.url.replace(/\/+$/, '') + '/clone';
      let res;
      try {
        res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: text, voice: opts.voice || 'a' })
        });
      } catch (e) {
        return this.fallback(opts, 'مكتبة الأصوات مش متاحة دلوقتي');
      }
      if (!res.ok) {
        const why = (await res.text().catch(function () { return ''; })).slice(0, 160);
        const quota = /quota|ZeroGPU|PRO/i.test(why);
        return this.fallback(opts, quota
          ? 'حصة الأصوات المجانية خلصت النهاردة'
          : 'مكتبة الأصوات رجّعت خطأ (' + res.status + ')');
      }
      const blob = await res.blob();
      if (!blob.size) return this.fallback(opts, 'مفيش صوت رجع من المكتبة');
      return { blob: blob, mime: 'audio/wav', engine: 'library', voice: opts.voice, note: '' };
    }
    async fallback(opts, why) {
      const edgeOpts = Object.assign({}, opts, { voice: 'ar-EG-SalmaNeural' });
      let r;
      try {
        r = await proxy.synthesize(edgeOpts);
      } catch (e) {
        throw new Error(why + ' — والصوت البديل كمان مش شغّال.');
      }
      r.note = why + ' — اتنطق بصوت مايكروسوفت بدلًا منها.';
      r.engine = 'edge';
      return r;
    }
  }

  /* ---------- محرك ٢: Azure Speech بمفتاح (نسخة الإنتاج المرخّصة) ---------- */
  class AzureEngine {
    constructor(cfg) {
      this.id = 'azure';
      this.label = 'Azure Speech (بمفتاح)';
      this.voices = VOICES;
      this.cfg = cfg || {};
      this.needsNetwork = true;
    }
    async synthesize(opts) {
      const c = this.cfg;
      if (!c.key || !c.region) throw new Error('محتاج مفتاح Azure والمنطقة في js/config.js');
      const ssml = buildSsml((opts.text || '').trim(), opts.voice || c.voice || 'ar-EG-SalmaNeural',
        Number(opts.rate || 0), Number(opts.pitch || 0));
      const res = await fetch('https://' + c.region + '.tts.speech.microsoft.com/cognitiveservices/v1', {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': c.key,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3'
        },
        body: ssml
      });
      if (!res.ok) throw new Error('Azure رفض الطلب (' + res.status + ')');
      return { blob: await res.blob(), mime: 'audio/mpeg', engine: 'azure' };
    }
  }

  /* ---------- محرك ٣: صوت المتصفح (بدون إنترنت، معاينة بس) ---------- */
  class BrowserEngine {
    constructor() {
      this.id = 'browser';
      this.label = 'صوت المتصفح (معاينة)';
      this.needsNetwork = false;
      this.voices = [];
    }
    refreshVoices() {
      const all = (global.speechSynthesis ? speechSynthesis.getVoices() : []) || [];
      this.voices = all.filter(function (v) { return /^ar/i.test(v.lang); })
        .map(function (v) { return { id: v.name, label: v.name + ' — ' + v.lang, locale: v.lang, raw: v }; });
      return this.voices;
    }
    async synthesize(opts) {
      if (!global.speechSynthesis) throw new Error('المتصفح مش بيدعم النطق');
      const text = (opts.text || '').trim();
      const self = this;
      const voices = this.refreshVoices();
      const chosen = voices.find(function (v) { return v.id === opts.voice; }) || voices[0];
      await new Promise(function (resolve) {
        const u = new SpeechSynthesisUtterance(text);
        if (chosen && chosen.raw) u.voice = chosen.raw;
        u.lang = chosen ? chosen.locale : 'ar-EG';
        u.rate = 1 + Number(opts.rate || 0) / 100;
        u.pitch = 1 + Number(opts.pitch || 0) / 100;
        u.onend = resolve;
        u.onerror = resolve;
        speechSynthesis.speak(u);
      });
      return { previewOnly: true, engine: 'browser' };
    }
  }

  const edge = new EdgeEngine();
  const proxy = new ProxyEngine(window.APP_CONFIG && window.APP_CONFIG.ttsProxy);
  const azure = new AzureEngine(window.APP_CONFIG && window.APP_CONFIG.azure);
  const library = new LibraryEngine(window.APP_CONFIG && window.APP_CONFIG.ttsProxy);
  const browser = new BrowserEngine();
  const registry = { library: library, proxy: proxy, edge: edge, azure: azure, browser: browser };

  global.VoiceEngines = {
    all: registry,
    list: [library, proxy, edge, azure, browser],
    get: function (id) { return registry[id] || edge; },
    defaultId: (window.APP_CONFIG && window.APP_CONFIG.engine) || 'edge'
  };
})(window);
