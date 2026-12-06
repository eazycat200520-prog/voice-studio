/* إعدادات التطبيق — كل حاجة قابلة للتغيير من هنا */
window.APP_CONFIG = {
  // المحرك الافتراضي: 'proxy' (سيرفر Cloudflare مجاني بيشغّل أصوات مايكروسوفت المصرية)
  // البدائل: 'edge' (اتصال مباشر — بيشتغل من السيرفر بس) أو 'azure' (بمفتاح) أو 'browser' (صوت المتصفح)
  engine: 'library',

  // رابط سيرفر الصوت (Cloudflare Worker) — غيّره لو نشرت واحد تاني
  ttsProxy: 'https://voice-studio-tts.eazycat200520.workers.dev/',

  azure: {
    key: '',          // مفتاح Azure Speech
    region: '',       // مثال: westeurope
    voice: 'ar-EG-SalmaNeural'
  },

  // بوابة الاشتراك — مقفولة دلوقتي، تتفتح بمفتاح واحد
  subscription: {
    enabled: false,
    trialGenerations: 5,
    freeMaxChars: 300,
    proMaxChars: 5000,
    priceLabel: '٩ دولار / شهر',
    checkoutUrl: '',   // رابط الدفع من Lemon Squeezy أو Gumroad
    licenseApiUrl: ''  // اختياري: endpoint يرجع {active:true} للمشترك
  },

  limits: {
    maxChars: 5000,
    maxUploadMB: 20
  }
};
