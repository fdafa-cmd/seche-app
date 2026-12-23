/* 设色 · 个人版 app.js */
(function () {
  'use strict';

  var S = window.SECHE;
  var COLORS = S.COLORS, CMAP = S.COLOR_MAP, SCHEMES = S.SCHEMES, SYN = S.SYN, USES = S.USES;
  var TOTAL = 0;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 1800);
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }
  function copyText(text, msg) {
    var done = function () { toast(msg || ('已复制 ' + text)); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text); done(); });
    } else { fallbackCopy(text); done(); }
  }

  /* ---------------- 颜色换算 ---------------- */
  function hexToRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function rgbToHex(r, g, b) {
    function p(v) { v = clamp(Math.round(v), 0, 255); var s = v.toString(16); return s.length < 2 ? '0' + s : s; }
    return ('#' + p(r) + p(g) + p(b)).toUpperCase();
  }
  function rgb2lab(rgb) {
    function f(c) { c /= 255; return c > 0.04045 ? Math.pow((c + 0.055) / 1.055, 2.4) : c / 12.92; }
    var r = f(rgb.r), g = f(rgb.g), b = f(rgb.b);
    var x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
    var y = (r * 0.2126 + g * 0.7152 + b * 0.0722);
    var z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
    function q(t) { return t > 0.008856 ? Math.pow(t, 1 / 3) : 7.787 * t + 16 / 116; }
    x = q(x); y = q(y); z = q(z);
    return { L: 116 * y - 16, a: 500 * (x - y), b: 200 * (y - z) };
  }
  function deltaE(lab1, lab2) {
    var dl = lab1.L - lab2.L, da = lab1.a - lab2.a, db = lab1.b - lab2.b;
    return Math.sqrt(dl * dl + da * da + db * db);
  }
  function lum(rgb) { return 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b; }
  COLORS.forEach(function (c) { c._lab = rgb2lab(hexToRgb(c.hex)); });
  function nearestColors(hex, n) {
    var lab = rgb2lab(hexToRgb(hex));
    return COLORS.map(function (c) { return { c: c, d: deltaE(lab, c._lab) }; })
      .sort(function (a, b) { return a.d - b.d; }).slice(0, n || 3);
  }
  function simPct(d) { return Math.max(0, Math.round(100 - d * 1.15)); }

  function kmeans(points, k, iters) {
    if (!points.length) return [];
    k = Math.min(k, points.length);
    var centers = [];
    for (var i = 0; i < k; i++) centers.push(points[Math.floor(Math.random() * points.length)].slice(0, 3));
    var assign = new Array(points.length);
    for (var it = 0; it < iters; it++) {
      var sums = centers.map(function () { return [0, 0, 0, 0]; });
      for (var j = 0; j < points.length; j++) {
        var p = points[j], best = 0, bd = Infinity;
        for (var c = 0; c < k; c++) {
          var q = centers[c], d = (p[0] - q[0]) * (p[0] - q[0]) + (p[1] - q[1]) * (p[1] - q[1]) + (p[2] - q[2]) * (p[2] - q[2]);
          if (d < bd) { bd = d; best = c; }
        }
        assign[j] = best;
        var s = sums[best]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
      }
      for (var c2 = 0; c2 < k; c2++) {
        var s2 = sums[c2];
        if (s2[3] > 0) centers[c2] = [s2[0] / s2[3], s2[1] / s2[3], s2[2] / s2[3]];
      }
    }
    var counts = new Array(k);
    for (var z = 0; z < k; z++) counts[z] = 0;
    for (var j2 = 0; j2 < points.length; j2++) counts[assign[j2]]++;
    return centers.map(function (c, i) { return { rgb: c, count: counts[i] }; })
      .sort(function (a, b) { return b.count - a.count; });
  }
  function samplePixels(canvas, maxSide) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width, h = canvas.height;
    if (!w || !h) return [];
    var data = ctx.getImageData(0, 0, w, h).data;
    var step = Math.max(1, Math.ceil(Math.max(w, h) / (maxSide || 90)));
    var pts = [];
    for (var y = 0; y < h; y += step) {
      for (var x = 0; x < w; x += step) {
        var i = (y * w + x) * 4;
        if (data[i + 3] > 0) pts.push([data[i], data[i + 1], data[i + 2]]);
      }
    }
    return pts;
  }
  function dominantRGB(canvas) {
    var pts = samplePixels(canvas, 90);
    if (!pts.length) return { r: 120, g: 110, b: 100 };
    var cl = kmeans(pts, 3, 6);
    var c = cl[0].rgb;
    return { r: Math.round(c[0]), g: Math.round(c[1]), b: Math.round(c[2]) };
  }

  /* ---------------- 存储 ---------------- */
  var STORE = {
    load: function (k, d) {
      try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
    },
    save: function (k, v) {
      try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
    }
  };

  var TEXT_PRESETS = {
    deepseek: { endpoint: 'https://api.deepseek.com/chat/completions', model: 'deepseek-chat' },
    zhipu: { endpoint: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', model: 'glm-4-flash' },
    agnes: { endpoint: 'https://api.agnes-ai.cn/v1/chat/completions', model: 'agnes-3.0-flash' },
    custom: { endpoint: '', model: '' }
  };
  var IMAGE_PRESETS = {
    agnes: { endpoint: 'https://api.agnes-ai.cn/v1/images/generations', model: 'agnes-image-2.1-flash' },
    zhipu: { endpoint: 'https://open.bigmodel.cn/api/paas/v4/images/generations', model: 'cogview-3-flash' },
    custom: { endpoint: '', model: '' }
  };
  function defaultSettings() {
    return {
      textProvider: 'deepseek', textEndpoint: TEXT_PRESETS.deepseek.endpoint, textModel: TEXT_PRESETS.deepseek.model, textKey: '',
      imageProvider: 'agnes', imageEndpoint: IMAGE_PRESETS.agnes.endpoint, imageModel: IMAGE_PRESETS.agnes.model, imageKey: '',
      proxyBase: ''
    };
  }
  function loadSettings() {
    var s = Object.assign(defaultSettings(), STORE.load('seche.settings', {}));
    return s;
  }

  var state = {
    settings: loadSettings(),
    saved: STORE.load('seche.saved', []),
    results: [],
    mood: '',
    use: '刺绣',
    lastSig: '',
    mode: 'local',
    libGroup: '全部',
    libQuery: ''
  };
  if (!Array.isArray(state.saved)) state.saved = [];

  /* ---------------- 弹窗 ---------------- */
  var modal = null;
  function openModal(title, html, opts) {
    modal = modal || $('#modal');
    $('#modalTitle').textContent = title || '';
    $('#modalBody').innerHTML = html || '';
    var foot = $('#modalFoot');
    foot.innerHTML = '';
    if (opts && opts.copy) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'primary small'; b.textContent = '复制';
      b.addEventListener('click', function () { copyText(opts.copy, opts.copyMsg || '已复制'); });
      foot.appendChild(b);
    }
    if (opts && Array.isArray(opts.buttons)) {
      opts.buttons.forEach(function (it) {
        var b2 = document.createElement('button');
        b2.type = 'button'; b2.className = (it.cls || 'ghost') + ' small'; b2.textContent = it.text;
        b2.addEventListener('click', function () { if (it.onClick) it.onClick(); });
        foot.appendChild(b2);
      });
    }
    if (typeof modal.showModal === 'function') { if (!modal.open) modal.showModal(); }    else { modal.setAttribute('open', 'open'); }
    return modal;
  }
  function closeModal() {
    if (modal && modal.open) modal.close();
  }
  function modalText(title, text, copyable) {
    var html = '<p class="gen-note">' + esc(text).replace(/\n/g, '<br>') + '</p>';
    openModal(title, html, copyable ? { copy: text } : null);
  }
  function errorModal(title, err) {
    var msg = (err && err.message) ? err.message : String(err);
    var tip = '';
    if (/fetch|跨域|CORS|Failed/i.test(msg)) tip = '<p class="hint">这通常是浏览器的跨域限制（CORS）。解决办法：按 README 部署到 Vercel，并在设置里填“服务端代理”地址。</p>';
    openModal(title, '<p>' + esc(msg) + '</p>' + tip, null);
  }

  /* ---------------- AI ---------------- */
  function activeSettings() { return Object.assign({}, state.settings, state.tempSettings || {}); }
  function hasTextAI() {
    var s = state.settings;
    return !!(s.proxyBase || (s.textEndpoint && s.textKey));
  }
  function hasImageAI() {
    var s = state.settings;
    return !!(s.proxyBase || (s.imageEndpoint && s.imageKey));
  }
  function parseAIJSON(text) {
    text = String(text || '').trim();
    text = text.replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();
    try { return JSON.parse(text); } catch (e) {}
    var a = text.indexOf('['), b = text.lastIndexOf(']');
    if (a >= 0 && b > a) { try { return JSON.parse(text.slice(a, b + 1)); } catch (e2) {} }
    a = text.indexOf('{'); b = text.lastIndexOf('}');
    if (a >= 0 && b > a) { try { return JSON.parse(text.slice(a, b + 1)); } catch (e3) {} }
    throw new Error('模型返回的不是合法 JSON');
  }
  function apiError(data, status) {
    if (data && data.error) {
      if (typeof data.error === 'string') return data.error;
      if (data.error.message || data.error.code) return data.error.message || data.error.code;
    }
    if (data && typeof data.message === 'string') return data.message;
    return 'HTTP ' + status;
  }
  function contentToText(content) {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content.map(function (p) { return (p && (p.text || p.content || '')) || ''; }).join('');
    }
    return '';
  }
  async function chatWith(settings, messages, temperature) {
    var s = settings;
    var headers = { 'Content-Type': 'application/json' };
    var body;
    var url;
    if (s.proxyBase) {
      url = s.proxyBase.replace(/\/+$/, '') + '/api/chat';
      body = { provider: s.textProvider, messages: messages, temperature: temperature == null ? 0.7 : temperature };
    } else {
      if (!s.textEndpoint || !s.textKey) throw new Error('还没有设置文本模型的接口和 Key');
      url = s.textEndpoint;
      headers.Authorization = 'Bearer ' + s.textKey;
      body = { model: s.textModel, messages: messages, temperature: temperature == null ? 0.7 : temperature };
    }
    var res;
    try { res = await fetch(url, { method: 'POST', headers: headers, body: JSON.stringify(body) }); }
    catch (e) { throw new Error('Failed to fetch（可能是跨域：' + url + '）'); }
    var text = await res.text();
    var data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('接口返回不是 JSON：' + text.slice(0, 120)); }
    if (!res.ok) {
      throw new Error(apiError(data, res.status));
    }
    if (typeof data.content === 'string') return data.content;
    var content = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    var out = contentToText(content);
    if (!out) throw new Error('模型没有返回文本');
    return out;
  }
  async function chat(messages, temperature) { return chatWith(state.settings, messages, temperature); }

  var COLOR_LIST_TEXT = COLORS.map(function (c) { return c.id + '|' + c.name + '|' + c.hex; }).join('; ');

  async function aiGenerateSchemes(mood, use) {
    var prompt = '你是中国传统色配色助手。只能使用下面色库里的 id，不许编造新的色名。\n' +
      '色库（id|色名|色值）：\n' + COLOR_LIST_TEXT + '\n\n' +
      '请为这种感觉“' + mood + '”配三套传统配色，用途是“' + use + '”。\n' +
      '只输出一个 JSON 数组，不要解释，不要 markdown 代码块。每套的格式：\n' +
      '{"title":"六字以内","colors":["id","id","id","id","id"],"ratio":[0.35,0.25,0.2,0.15,0.05],"line":"一句不超过四十字的说明"}\n' +
      '要求：colors 用 4 到 5 个色库里的 id；ratio 个数与 colors 一致，加起来等于 1；line 要说清主次和感觉。';
    var raw = await chat([
      { role: 'system', content: '你只输出 JSON，不输出解释。' },
      { role: 'user', content: prompt }
    ], 0.85);
    var arr = parseAIJSON(raw);
    if (!Array.isArray(arr)) throw new Error('模型没有返回方案数组');
    var out = [];
    for (var i = 0; i < arr.length && out.length < 3; i++) {
      var it = arr[i];
      if (!it || !Array.isArray(it.colors)) continue;
      var ids = it.colors.map(function (x) { return String(x).trim(); }).filter(function (id) { return !!CMAP[id]; });
      if (ids.length < 4 || ids.length > 6) continue;
      var ratio = Array.isArray(it.ratio) && it.ratio.length === ids.length ? it.ratio.map(Number) : defaultRatio(ids.length);
      var sum = ratio.reduce(function (a, b) { return a + b; }, 0);
      if (!(sum > 0)) { ratio = defaultRatio(ids.length); sum = 1; }
      ratio = ratio.map(function (x) { return Math.max(0, x) / sum; });
      out.push({
        title: String(it.title || '未命名配色').slice(0, 12),
        colors: ids, ratio: ratio,
        line: String(it.line || '').slice(0, 80),
        use: use
      });
    }
    if (out.length < 3) throw new Error('模型返回的方案不足三套（需要 3 套、每套 4–5 个有效色 id）');
    return out;
  }
  async function aiFindColors(phrase) {
    var prompt = '从下列色库中选出最贴合这句话的 3–6 个传统色 id。只有色库里的 id 可用。\n' +
      '色库（id|色名|色值）：\n' + COLOR_LIST_TEXT + '\n\n' +
      '用户的话：“' + phrase + '”\n' +
      '只输出 JSON 数组，例如 ["yuebai","tiqing"]，不要解释。';
    var raw = await chat([{ role: 'user', content: prompt }], 0.3);
    var arr = parseAIJSON(raw);
    if (!Array.isArray(arr)) throw new Error('模型返回的不是数组');
    var ids = [];
    arr.forEach(function (x) {
      var id = typeof x === 'string' ? x : (x && x.id);
      if (id && CMAP[id] && ids.indexOf(id) < 0) ids.push(id);
    });
    if (!ids.length) throw new Error('没有找到匹配的颜色');
    return ids.slice(0, 6);
  }
  async function aiExplain(scheme) {
    var cs = scheme.colors.map(function (id) { return CMAP[id]; });
    var desc = cs.map(function (c) { return c.name + '（' + c.hex + '，' + c.group + '，' + c.source + '）'; }).join('、');
    var prompt = '请用 2–3 句话解读这套中国传统配色：' + desc + '。主次比例见 ratio：' + normalizeRatio(scheme).map(function (r) { return Math.round(r * 100) + '%'; }).join('、') +
      '。用途：' + (scheme.use || state.use) + '。要求：只讲主色/辅色的关系和适合的用途；不要编造历史；不要重复“AI”二字。不超过 120 字。';
    var raw = await chat([{ role: 'user', content: prompt }], 0.6);
    return String(raw).trim().slice(0, 400);
  }
  async function aiWriteNote(scheme, use) {
    var cs = scheme.colors.map(function (id) { return CMAP[id]; });
    var line = cs.map(function (c) { return c.name; }).join('、');
    var prompt = '替我把下面这套配色写成一段作品说明，70–90 字，语气自然，别太像广告。\n配色：' + line +
      '。用途：' + use + '。主次：' + normalizeRatio(scheme).map(function (r) { return Math.round(r * 100) + '%'; }).join('、') +
      '。只输出这段说明，不要标题，不要引号。';
    var raw = await chat([{ role: 'user', content: prompt }], 0.7);
    return String(raw).trim().replace(/^["“]|["”]$/g, '').slice(0, 300);
  }
  async function aiColorStory(c) {
    var prompt = '中国传统色名“' + c.name + '”（出处：' + c.source + '；' + c.note + '）。请用 50–80 字说说这个名字的来由和给人的感觉。只讲常见说法，不要编造具体年代或典故，不要超过 100 字。';
    var raw = await chat([{ role: 'user', content: prompt }], 0.6);
    return String(raw).trim().slice(0, 300);
  }

  function extractImage(data) {
    var it = null;
    if (Array.isArray(data.data) && data.data.length) it = data.data[0];
    else if (data.result && data.result.images && data.result.images.length) it = data.result.images[0];
    else if (data.output && data.output.images && data.output.images.length) it = data.output.images[0];
    else if (Array.isArray(data.images) && data.images.length) it = data.images[0];
    else if (data.data && typeof data.data === 'object' && !Array.isArray(data.data)) it = data.data;
    if (it) {
      if (typeof it === 'string') return it;
      if (it.url) return it.url;
      if (it.b64_json) return 'data:image/png;base64,' + it.b64_json;
      if (it.image) return it.image;
      if (it.base64) return 'data:image/png;base64,' + it.base64;
    }
    if (data.url) return data.url;
    if (typeof data === 'string' && data.indexOf('data:image') === 0) return data;
    if (typeof data.image === 'string') return data.image;
    throw new Error('图像接口没有返回图片');
  }
  async function aiImageGenerate(prompt, imageDataUri) {
    var s = state.settings;
    if (!hasImageAI()) throw new Error('还没有设置图像模型（去“设置”填接口和 Key，或填服务端代理）');
    var url, body, headers = { 'Content-Type': 'application/json' };
    if (s.proxyBase) {
      url = s.proxyBase.replace(/\/+$/, '') + '/api/image';
      body = { provider: s.imageProvider, prompt: prompt, image: imageDataUri ? [imageDataUri] : [] };
    } else {
      url = s.imageEndpoint;
      headers.Authorization = 'Bearer ' + s.imageKey;
      body = { model: s.imageModel, prompt: prompt };
      if (s.imageProvider === 'zhipu') {
        body.size = '1024x1024';
      } else if (s.imageProvider === 'agnes') {
        body.size = '1K'; body.ratio = '1:1';
        body.extra_body = { response_format: 'url' };
        if (imageDataUri) body.extra_body.image = [imageDataUri];
      } else if (imageDataUri) {
        body.image = [imageDataUri];
      }
    }
    var res;
    try { res = await fetch(url, { method: 'POST', headers: headers, body: JSON.stringify(body) }); }
    catch (e) { throw new Error('Failed to fetch（可能是跨域：' + url + '）'); }
    var text = await res.text();
    var data;
    try { data = JSON.parse(text); } catch (e2) { throw new Error('接口返回不是 JSON：' + text.slice(0, 120)); }
    if (!res.ok) {
      throw new Error(apiError(data, res.status));
    }
    return extractImage(data);
  }

  /* ---------------- 本地生成 ---------------- */
  function extractTags(q) {
    var tags = {}, s = String(q || '');
    if (!s.trim()) return tags;
    Object.keys(SYN).forEach(function (tag) {
      var words = SYN[tag];
      for (var i = 0; i < words.length; i++) { if (s.indexOf(words[i]) >= 0) { tags[tag] = true; break; } }
    });
    return tags;
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function defaultRatio(n) {
    if (n === 5) return [0.35, 0.25, 0.2, 0.15, 0.05];
    if (n === 4) return [0.4, 0.25, 0.2, 0.15];
    var r = []; for (var i = 0; i < n; i++) r.push(1 / n); return r;
  }
  function normalizeRatio(scheme) {
    var r = Array.isArray(scheme.ratio) && scheme.ratio.length === scheme.colors.length ? scheme.ratio.slice() : defaultRatio(scheme.colors.length);
    r = r.map(function (x) { return Math.max(0, Number(x) || 0); });
    var sum = r.reduce(function (a, b) { return a + b; }, 0) || 1;
    return r.map(function (x) { return x / sum; });
  }
  function pickLocal(mood, use) {
    var tags = extractTags(mood);
    var scored = SCHEMES.map(function (s) {
      var sc = 0; s.tags.forEach(function (t) { if (tags[t]) sc++; });
      return { s: s, sc: sc };
    });
    var groups = {};
    scored.forEach(function (x) { (groups[x.sc] = groups[x.sc] || []).push(x.s); });
    var scores = Object.keys(groups).map(Number).sort(function (a, b) { return b - a; });
    function build() {
      var chosen = [];
      scores.forEach(function (sc) {
        shuffle(groups[sc].slice()).forEach(function (s) { if (chosen.length < 3) chosen.push(s); });
      });
      return chosen.slice(0, 3);
    }
    var chosen = build();
    for (var k = 0; k < 20; k++) {
      var sig = chosen.map(function (x) { return x.title; }).join('|');
      if (sig !== state.lastSig || scores.length === 1) { state.lastSig = sig; break; }
      chosen = build();
    }
    return chosen.map(function (s) {
      return { title: s.title, colors: s.colors.slice(), ratio: s.ratio.slice(), line: s.line, use: use };
    });
  }
  function useTip(scheme, use) {
    var names = scheme.colors.map(function (id) { return CMAP[id] ? CMAP[id].name : id; });
    var a = names[0], b = names[1] || a, c = names[2] || b, d = names[3] || c, e = names[4] || d;
    if (use === '汉服') return '汉服：' + a + '作袍身主色，' + b + '压领缘，' + c + '走里衬，' + d + '留作护领，' + e + '作系带。';
    if (use === '文创') return '文创：' + a + '占大面，' + b + '做文字底，' + c + '托色，' + d + '留白，' + e + '只印在角上。';
    return '刺绣：' + a + '铺底，' + b + '过渡，' + c + '压边，' + d + '留白，' + e + '只走三针。';
  }
  function schemeSources(scheme) {
    var set = {}, arr = [];
    scheme.colors.forEach(function (id) { var c = CMAP[id]; if (c && !set[c.source]) { set[c.source] = 1; arr.push(c.source); } });
    return arr.join(' / ');
  }
  function localExplain(scheme) {
    var cs = scheme.colors.map(function (id) { return CMAP[id]; });
    return cs[0].name + '占主要面积，' + (cs[1] ? cs[1].name + '作过渡' : '') + '，' + (cs[4] ? cs[4].name + '只点一下' : '') + '。整体感觉：' + (scheme.line || '安静、干净') +
      '。做' + (scheme.use || state.use) + '时可以把第一色当主调，其余少量用。';
  }
  function localNote(scheme, use) {
    var cs = scheme.colors.map(function (id) { return CMAP[id]; });
    return '本组配色以' + cs[0].name + '为主色，' + (cs[1] ? cs[1].name + '、' : '') + (cs[2] ? cs[2].name + '为辅色' : '') +
      '，' + (cs[4] ? cs[4].name + '作点缀' : '') + '。色名取自传统色体系，整体色调偏' + use + '用法，主色铺底、辅色压边，面积按比例分配。';
  }
  function localStory(c) {
    return c.name + (c.aliases ? '，也称' + c.aliases : '') + '。' + c.note + '。出处：' + c.source + '。';
  }

  /* ---------------- 首页渲染 ---------------- */
  var CHIPS = ['秋天、旧绸子、安静一点', '雪后、冷、干净', '婚礼、热闹、暖', '雨过天晴、清透', '山里、安静、野', '夜里、素、冷', '早春、柔、暖', '旧瓷、古、暖'];

  function toScheme(o) {
    return {
      title: o.title || '未命名配色',
      colors: o.colors.slice(),
      ratio: normalizeRatio({ colors: o.colors, ratio: o.ratio }),
      line: o.line || '',
      use: o.use || state.use
    };
  }
  function schemeSaved(scheme) {
    var use = scheme.use || state.use;
    for (var i = 0; i < state.saved.length; i++) {
      var s = state.saved[i];
      if (s.title === scheme.title && s.use === use && s.colors.join(',') === scheme.colors.join(',')) return i;
    }
    return -1;
  }
  function saveSaved() { STORE.save('seche.saved', state.saved); }
  function toggleSave(scheme, i) {
    var idx = schemeSaved(scheme);
    if (idx >= 0) { state.saved.splice(idx, 1); toast('已取消收藏'); }
    else {
      state.saved.unshift({
        id: uid(), title: scheme.title, colors: scheme.colors.slice(), ratio: normalizeRatio(scheme),
        line: scheme.line || '', use: scheme.use || state.use, at: Date.now()
      });
      toast('已收藏，可在“我的”里找到');
    }
    saveSaved();
    renderResults();
    renderSaved();
  }

  function cardHTML(scheme, i) {
    var colors = scheme.colors.map(function (id) { return CMAP[id]; });
    var r = normalizeRatio(scheme);
    var use = scheme.use || state.use;
    var on = schemeSaved(scheme) >= 0;
    var html = '<article class="scheme" data-i="' + i + '">';
    html += '<div class="scheme-head"><div><span class="idx">方案 ' + (i + 1) + '</span><h3>' + esc(scheme.title) + '</h3></div>' +
      '<button class="star' + (on ? ' on' : '') + '" data-act="save" type="button" aria-label="收藏">' + (on ? '★' : '☆') + '</button></div>';
    html += '<div class="ratio">' + colors.map(function (c, k) {
      return '<span style="width:' + (r[k] * 100).toFixed(1) + '%;background:' + c.hex + '"></span>';
    }).join('') + '</div>';
    html += '<div class="swatches" style="grid-template-columns:repeat(' + colors.length + ',1fr)">' + colors.map(function (c) {
      return '<button class="sw" data-hex="' + c.hex + '" title="' + esc(c.source + ' · ' + c.note) + '" type="button">' +
        '<i style="background:' + c.hex + '"></i><b>' + esc(c.name) + '</b><small>' + c.hex.toUpperCase() + '</small></button>';
    }).join('') + '</div>';
    html += '<p class="line">' + esc(scheme.line || '') + '</p>';
    html += '<p class="tip">' + esc(useTip(scheme, use)) + '</p>';
    html += '<p class="src">出处：' + esc(schemeSources(scheme)) + '</p>';
    html += '<div class="actions">' +
      '<button class="ghost small" data-act="explain" type="button">解读</button>' +
      '<button class="ghost small" data-act="note" type="button">写说明</button>' +
      '<button class="ghost small" data-act="preview" type="button">预览</button>' +
      '<button class="ghost small" data-act="copy" type="button">复制色码</button>' +
      '<button class="ghost small" data-act="export" type="button">存长图</button>' +
      '</div></article>';
    return html;
  }
  function renderResults() {
    var box = $('#results');
    if (!box) return;
    if (!state.results.length) {
      box.innerHTML = '<p class="empty">还没有配色。写一句感觉，或点上面的例子。</p>';
      $('#resultsBar').hidden = true;
      return;
    }
    box.innerHTML = state.results.map(cardHTML).join('');
    $('#resultsBar').hidden = false;
    $('#resultsMeta').textContent = state.mood + (state.mode === 'ai' ? ' · AI' : ' · 本地规则');
  }

  async function generate() {
    var mood = $('#mood').value.trim();
    if (!mood) { toast('先写一句感觉，比如“秋天、旧绸子、安静一点”'); $('#mood').focus(); return; }
    state.mood = mood;
    var btn = $('#btnGen');
    btn.disabled = true; btn.textContent = '配色中…';
    var list = null, mode = 'local';
    if (hasTextAI()) {
      try { list = await aiGenerateSchemes(mood, state.use); mode = 'ai'; }
      catch (err) { list = pickLocal(mood, state.use); toast('模型没接上，先用本地规则（' + err.message + '）'); }
    } else {
      list = pickLocal(mood, state.use);
    }
    state.mode = mode;
    state.results = list.map(toScheme);
    renderResults();
    btn.disabled = false; btn.textContent = '配一套';
  }

  async function doExplain(scheme) {
    openModal('配色解读', '<p class="loading">正在解读…</p>', null);
    var text;
    if (hasTextAI()) {
      try { text = await aiExplain(scheme); } catch (e) { text = localExplain(scheme) + '\n（模型没接上，以上是本地简版：' + e.message + '）'; }
    } else {
      text = localExplain(scheme) + '\n（没填文本模型，以上是本地简版）';
    }
    modalText('配色解读', text, true);
  }
  async function doNote(scheme) {
    var use = scheme.use || state.use;
    openModal('作品说明', '<p class="loading">正在写…</p>', null);
    var text;
    if (hasTextAI()) {
      try { text = await aiWriteNote(scheme, use); } catch (e) { text = localNote(scheme, use) + '\n（模型没接上，以上是本地简版：' + e.message + '）'; }
    } else {
      text = localNote(scheme, use) + '\n（没填文本模型，以上是本地简版）';
    }
    modalText('作品说明 · ' + use, text, true);
  }

  /* ---------------- 导出长图 ---------------- */
  function wrapText(ctx, text, x, y, maxW, lh) {
    var chars = String(text).split(''), line = '', yy = y;
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      if (ch === '\n') { ctx.fillText(line, x, yy); yy += lh; line = ''; continue; }
      var test = line + ch;
      if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, yy); yy += lh; line = ch; }
      else line = test;
    }
    if (line) { ctx.fillText(line, x, yy); yy += lh; }
    return yy;
  }
  function downloadBlob(blob, filename) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2500);
  }
  function downloadCanvas(cv, filename) {
    if (!cv) return;
    if (cv.toBlob) cv.toBlob(function (b) { if (b) { downloadBlob(b, filename); toast('已保存 ' + filename); } }, 'image/png');
    else {
      var a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = filename; a.click();
    }
  }
  function fileSafe(s) { return String(s).replace(/[\\/:*?"<>|]/g, ''); }
  function exportScheme(scheme) {
    var colors = scheme.colors.map(function (id) { return CMAP[id]; });
    var use = scheme.use || state.use;
    var W = 900, H = 1320;
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#F7F3EA'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#A53622'; ctx.font = '600 22px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('设色 · 一句话配色', 60, 86);
    ctx.fillStyle = '#23221F'; ctx.fillRect(60, 112, 780, 2);
    ctx.font = '600 60px "Songti SC","STSong",SimSun,serif';
    ctx.fillText(scheme.title, 60, 200);
    ctx.fillStyle = '#6E685D'; ctx.font = '25px "PingFang SC","Microsoft YaHei",sans-serif';
    wrapText(ctx, useTip(scheme, use), 60, 250, 780, 38);
    var r = normalizeRatio(scheme);
    var x = 60; var y = 340;
    colors.forEach(function (c, k) { ctx.fillStyle = c.hex; ctx.fillRect(x, y, 780 * r[k], 26); x += 780 * r[k]; });
    ctx.strokeStyle = 'rgba(35,34,31,.12)'; ctx.strokeRect(60, y, 780, 26);
    var gap = 14, cw = (780 - gap * (colors.length - 1)) / colors.length;
    colors.forEach(function (c, k) {
      var cx = 60 + k * (cw + gap);
      ctx.fillStyle = c.hex; ctx.fillRect(cx, 400, cw, 168);
      ctx.strokeStyle = 'rgba(35,34,31,.1)'; ctx.strokeRect(cx, 400, cw, 168);
      ctx.fillStyle = '#23221F'; ctx.font = '600 24px "Songti SC","STSong",SimSun,serif';
      ctx.fillText(c.name, cx, 612);
      ctx.fillStyle = '#6E685D'; ctx.font = '18px ui-monospace,Menlo,Consolas,monospace';
      ctx.fillText(c.hex.toUpperCase(), cx, 644);
    });
    var yy = 720;
    ctx.fillStyle = '#23221F'; ctx.font = '27px "Songti SC","STSong",SimSun,serif';
    yy = wrapText(ctx, scheme.line || '', 60, yy, 780, 42);
    ctx.fillStyle = '#6E685D'; ctx.font = '20px "PingFang SC","Microsoft YaHei",sans-serif';
    yy = wrapText(ctx, '出处：' + schemeSources(scheme), 60, yy + 16, 780, 32);
    ctx.fillStyle = '#A53622'; ctx.font = '18px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('色值为近似值 · 出处以原书为准', 60, H - 60);
    downloadCanvas(cv, '设色-' + fileSafe(scheme.title) + '.png');
  }

  /* ---------------- 取色 ---------------- */
  var pk = { img: null, canvas: null, ctx: null, wb: null, lastHex: null };

  function loadImageFile(file) {
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error('没有选文件')); return; }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('图片打不开')); };
      img.src = url;
    });
  }
  function fitCanvas(cv, w, h, maxSide) {
    var scale = Math.min(1, (maxSide || 1100) / Math.max(w, h));
    cv.width = Math.max(1, Math.round(w * scale));
    cv.height = Math.max(1, Math.round(h * scale));
    return scale;
  }
  function applyWB(rgb) {
    if (!pk.wb) return rgb;
    return {
      r: clamp(rgb.r * pk.wb.r, 0, 255),
      g: clamp(rgb.g * pk.wb.g, 0, 255),
      b: clamp(rgb.b * pk.wb.b, 0, 255)
    };
  }
  function renderNearHTML(hex) {
    var near = nearestColors(hex, 3);
    return near.map(function (n) {
      return '<div class="near"><i style="background:' + n.c.hex + '"></i><b>' + esc(n.c.name) + '</b>' +
        '<small>' + esc(n.c.source) + ' · ' + simPct(n.d) + '%</small></div>';
    }).join('');
  }
  function pickCanvasClick(ev) {
    if (!pk.canvas) return;
    var rect = pk.canvas.getBoundingClientRect();
    var x = Math.floor((ev.clientX - rect.left) * pk.canvas.width / rect.width);
    var y = Math.floor((ev.clientY - rect.top) * pk.canvas.height / rect.height);
    var d;
    try { d = pk.ctx.getImageData(clamp(x, 0, pk.canvas.width - 1), clamp(y, 0, pk.canvas.height - 1), 1, 1).data; }
    catch (e) { toast('取色失败'); return; }
    var rgb = applyWB({ r: d[0], g: d[1], b: d[2] });
    var hex = rgbToHex(rgb.r, rgb.g, rgb.b);
    pk.lastHex = hex;
    $('#pickResult').innerHTML = '<p class="hint">你点的颜色：<b style="color:' + hex + '">' + hex + '</b>' + (pk.wb ? '（已按白纸校正）' : '') + '</p>' + renderNearHTML(hex);
  }
  async function autoPickColors() {
    if (!pk.canvas) { toast('先选一张图'); return; }
    var pts = samplePixels(pk.canvas, 120);
    if (!pts.length) { toast('这张图取不到颜色'); return; }
    var cl = kmeans(pts, 3, 8);
    var html = '<p class="hint">自动取到的三个主色：</p>';
    cl.forEach(function (c) {
      var rgb = applyWB({ r: c.rgb[0], g: c.rgb[1], b: c.rgb[2] });
      var hex = rgbToHex(rgb.r, rgb.g, rgb.b);
      var near = nearestColors(hex, 1)[0];
      html += '<div class="near"><i style="background:' + hex + '"></i><b>' + hex + '</b><small>最接近：' + esc(near.c.name) + '（' + simPct(near.d) + '%）</small></div>';
    });
    $('#pickResult').innerHTML = html;
  }

  /* ---------------- 预览 ---------------- */
  var pv = { list: [], scheme: null, base: null, srcRGB: null, target: null, tol: 25, tab: 'recolor', tpl: 'bag', aiUrl: null };

  function allSchemes() {
    var arr = [];
    state.results.forEach(function (s) { arr.push({ scheme: s, label: '当前 · ' + s.title }); });
    state.saved.forEach(function (s) { arr.push({ scheme: s, label: '收藏 · ' + s.title }); });
    // dedupe
    var seen = {}, out = [];
    arr.forEach(function (it) {
      var key = it.scheme.title + '|' + it.scheme.colors.join(',') + '|' + (it.scheme.use || '');
      if (!seen[key]) { seen[key] = 1; out.push(it); }
    });
    return out;
  }
  function fillPreviewSchemes() {
    var sel = $('#pvScheme');
    pv.list = allSchemes();
    sel.innerHTML = '';
    if (!pv.list.length) {
      sel.disabled = true;
      sel.innerHTML = '<option value="">还没有方案</option>';
      pv.scheme = null;
      $('#pvHint').textContent = '还没有方案？先回“配色”生成一套，或去“我的”里选已收藏的。';
      return;
    }
    sel.disabled = false;
    pv.list.forEach(function (it, i) {
      var o = document.createElement('option');
      o.value = String(i); o.textContent = it.label;
      sel.appendChild(o);
    });
    var idx = 0;
    if (pv.scheme) {
      for (var i = 0; i < pv.list.length; i++) {
        var s = pv.list[i].scheme;
        if (s.title === pv.scheme.title && s.colors.join(',') === pv.scheme.colors.join(',') && (s.use || '') === (pv.scheme.use || '')) { idx = i; break; }
      }
    }
    sel.value = String(idx);
    pv.scheme = pv.list[idx].scheme;
    $('#pvHint').textContent = '点一个色块，选要换成的颜色。';
    renderPvColors();
  }
  function renderPvColors() {
    var box = $('#pvColors');
    if (!pv.scheme) { box.innerHTML = ''; return; }
    if (!pv.target || pv.scheme.colors.indexOf(pv.target) < 0) pv.target = pv.scheme.colors[0];
    box.innerHTML = pv.scheme.colors.map(function (id) {
      var c = CMAP[id];
      return '<button type="button" class="chip' + (id === pv.target ? ' on' : '') + '" data-id2="' + id + '"><span class="dot" style="background:' + c.hex + '"></span>' + esc(c.name) + '</button>';
    }).join('');
  }
  function setPreviewFromScheme(scheme) {
    pv.scheme = scheme;
    fillPreviewSchemes();
    if (pv.base) { recolor(); }
    if (pv.tab === 'template') renderTemplate();
    if (pv.tab === 'ai') { $('#pvAIImg').hidden = true; $('#pvAIStatus').textContent = ''; }
  }
  function prepareBase(img) {
    var cv = document.createElement('canvas');
    fitCanvas(cv, img.width || img.naturalWidth, img.height || img.naturalHeight, 900);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    pv.base = cv;
    pv.srcRGB = dominantRGB(cv);
    var src = $('#pvSrc'), out = $('#pvOut');
    src.width = cv.width; src.height = cv.height;
    out.width = cv.width; out.height = cv.height;
    src.getContext('2d').drawImage(cv, 0, 0);
    pv.target = pv.scheme ? pv.scheme.colors[0] : null;
    renderPvColors();
    recolor();
  }
  function recolor() {
    if (!pv.base || !pv.scheme) return;
    var targetId = pv.target || pv.scheme.colors[0];
    var tc = hexToRgb(CMAP[targetId].hex);
    var src = pv.srcRGB || dominantRGB(pv.base);
    var thr = 8 + pv.tol * 3;
    var sctx = pv.base.getContext('2d');
    var img = sctx.getImageData(0, 0, pv.base.width, pv.base.height);
    var d = img.data;
    var sl = lum(src) || 1;
    for (var i = 0; i < d.length; i += 4) {
      var dr = d[i] - src.r, dg = d[i + 1] - src.g, db = d[i + 2] - src.b;
      var dist = Math.sqrt(dr * dr * 0.9 + dg * dg * 1.2 + db * db * 0.9);
      if (dist <= thr) {
        var l = lum({ r: d[i], g: d[i + 1], b: d[i + 2] });
        var f = clamp(l / sl, 0.4, 1.55);
        d[i] = clamp(tc.r * f, 0, 255);
        d[i + 1] = clamp(tc.g * f, 0, 255);
        d[i + 2] = clamp(tc.b * f, 0, 255);
      }
    }
    var out = $('#pvOut');
    out.getContext('2d').putImageData(img, 0, 0);
    var near = nearestColors(rgbToHex(src.r, src.g, src.b), 1)[0];
    $('#pvSrcInfo').textContent = '要换掉的颜色：' + rgbToHex(src.r, src.g, src.b) + '（≈' + near.c.name + '）· 在左图点一下可以重选';
  }
  function pvCanvasClick(ev) {
    if (!pv.base) return;
    var c = $('#pvSrc'), rect = c.getBoundingClientRect();
    var x = Math.floor((ev.clientX - rect.left) * c.width / rect.width);
    var y = Math.floor((ev.clientY - rect.top) * c.height / rect.height);
    var d = pv.base.getContext('2d').getImageData(clamp(x, 0, c.width - 1), clamp(y, 0, c.height - 1), 1, 1).data;
    pv.srcRGB = { r: d[0], g: d[1], b: d[2] };
    recolor();
  }

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  function drawTemplate(type, colors, title) {
    var cv = $('#pvTplCanvas');
    if (!cv) return;
    cv.width = 900; cv.height = 900;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#F7F3EA'; ctx.fillRect(0, 0, 900, 900);
    ctx.fillStyle = '#A53622'; ctx.font = '600 20px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('设色 · 模板试色', 48, 56);
    ctx.fillStyle = '#23221F'; ctx.font = '600 36px "Songti SC","STSong",SimSun,serif';
    ctx.fillText(title || '', 48, 104);
    var cs = colors.map(function (id) { return CMAP[id].hex; });
    var names = colors.map(function (id) { return CMAP[id].name; });
    if (type === 'bag') {
      ctx.fillStyle = cs[0]; rr(ctx, 250, 250, 400, 430, 24); ctx.fill();
      ctx.strokeStyle = cs[1]; ctx.lineWidth = 22; ctx.beginPath(); ctx.arc(450, 250, 135, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = cs[3]; rr(ctx, 320, 380, 260, 170, 12); ctx.fill();
      ctx.fillStyle = cs[4]; rr(ctx, 320, 380, 260, 42, 12); ctx.fill();
      ctx.fillStyle = cs[2]; ctx.font = '600 46px "Songti SC",SimSun,serif';
      ctx.fillText(names[0], 355, 500);
    } else if (type === 'robe') {
      // 简化的汉服轮廓
      ctx.fillStyle = cs[0];
      ctx.beginPath(); ctx.moveTo(260, 210); ctx.lineTo(640, 210); ctx.lineTo(700, 330); ctx.lineTo(590, 350); ctx.lineTo(640, 760); ctx.lineTo(260, 760); ctx.lineTo(310, 350); ctx.lineTo(200, 330); ctx.closePath(); ctx.fill();
      ctx.fillStyle = cs[1];
      ctx.beginPath(); ctx.moveTo(380, 210); ctx.lineTo(520, 210); ctx.lineTo(450, 360); ctx.closePath(); ctx.fill();
      ctx.fillRect(300, 610, 300, 70);
      ctx.fillStyle = cs[4]; ctx.fillRect(300, 610, 300, 26);
      ctx.fillStyle = cs[2]; ctx.beginPath(); ctx.moveTo(450, 360); ctx.lineTo(330, 460); ctx.lineTo(380, 480); ctx.lineTo(470, 400); ctx.lineTo(560, 480); ctx.lineTo(610, 460); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(35,34,31,.55)'; ctx.font = '26px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('汉服试色示意', 660, 800);
    } else if (type === 'box') {
      ctx.fillStyle = cs[0]; ctx.fillRect(230, 300, 440, 360);
      ctx.fillStyle = cs[1]; ctx.fillRect(230, 300, 440, 80);
      ctx.fillStyle = cs[4]; ctx.fillRect(410, 300, 80, 360);
      ctx.fillStyle = cs[3]; ctx.fillRect(560, 430, 90, 90);
      ctx.fillStyle = cs[2]; ctx.beginPath(); ctx.ellipse(450, 300, 120, 34, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      var names2 = names;
      for (var i = 0; i < 5; i++) {
        ctx.fillStyle = cs[i] || cs[cs.length - 1];
        ctx.fillRect(50 + i * 165, 200, 145, 380);
        ctx.fillStyle = '#23221F'; ctx.font = '600 28px "Songti SC","STSong",SimSun,serif';
        if (names2[i]) ctx.fillText(names2[i], 55 + i * 165, 630);
      }
    }
    // 底部色卡条
    for (var j = 0; j < 5; j++) {
      ctx.fillStyle = cs[j] || '#CCC';
      ctx.fillRect(48 + j * 70, 820, 60, 20);
    }
    ctx.fillStyle = '#6E685D'; ctx.font = '18px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('配色：' + names.join(' / '), 430, 840);
  }
  function renderTemplate() {
    if (!pv.scheme) { var cv = $('#pvTplCanvas'); cv.width = 900; cv.height = 300; var c = cv.getContext('2d'); c.fillStyle = '#F7F3EA'; c.fillRect(0, 0, 900, 300); c.fillStyle = '#6E685D'; c.font = '24px sans-serif'; c.fillText('先去生成或收藏一套配色', 40, 150); return; }
    drawTemplate(pv.tpl, pv.scheme.colors, pv.scheme.title);
  }

  async function genAIPreview() {
    if (!pv.scheme) { toast('先选一套配色'); return; }
    if (!hasImageAI()) { toast('先去设置里填图像模型，或填服务端代理'); return; }
    var desc = $('#pvItemDesc').value.trim();
    var base = pv.base;
    if (!base && !desc) { toast('先上传物品照片，或写一下物品是什么'); return; }
    var cs = pv.scheme.colors.map(function (id) { return CMAP[id]; });
    var r = normalizeRatio(pv.scheme);
    var colorLines = cs.map(function (c, i) {
      var role = i === 0 ? '主色' : (i === cs.length - 1 ? '点缀色' : '辅色');
      return role + ' ' + c.name + ' ' + c.hex + '，面积约 ' + Math.round(r[i] * 100) + '%';
    }).join('；');
    var prompt;
    if (base) {
      prompt = '这是一次重新上色（recolor）的图片编辑任务，不是风格迁移。请以用户上传的物品照片为底图，把物品上已有的颜色明显、完整地替换成下面这套中国传统配色：\n' +
        colorLines + '。\n' +
        '颜色分配：主色铺在物品最大面积的部位；辅色用于次要结构（领口、袖口、包边、带子、盖子、瓶身等）；点缀色只用于小面积细节。\n' +
        '要求：\n' +
        '1. 物品原来的主体颜色不要保留，不能只做轻微调色，不能输出几乎和输入照片一样的图；\n' +
        '2. 上色结果要和上面的色值接近，颜色分布清晰可见；\n' +
        '3. 保持物品的形状、材质纹理、构图、相机角度和光线不变；\n' +
        '4. 不要添加任何文字、水印或边框。' +
        (desc ? '\n物品说明：' + desc + '。' : '');
    } else {
      prompt = '请生成一张展示下面这套中国传统配色的物品效果图：' + colorLines + '。\n' +
        (desc ? '物品是：' + desc + '。\n' : '') +
        '整体颜色干净、明亮，不要添加任何文字、水印或边框。';
    }
    var uri = null;
    if (base) { try { uri = base.toDataURL('image/jpeg', 0.85); } catch (e) {} }
    var btn = $('#pvGenAI'), status = $('#pvAIStatus');
    btn.disabled = true; btn.textContent = '生成中…';
    status.textContent = '正在请求图像模型，可能要等十几秒…';
    $('#pvAIImg').hidden = true; $('#pvSaveAI').hidden = true;
    try {
      var url = await aiImageGenerate(prompt, uri);
      pv.aiUrl = url;
      var im = $('#pvAIImg');
      im.src = url; im.hidden = false;
      $('#pvSaveAI').hidden = false;
      status.textContent = '生成完成。若和实物有出入，可以换一张图或多试一次；也可以先用“换色预览”看一个更可控的版本。';
    } catch (e) {
      status.textContent = '生成失败：' + (e.message || e);
    }
    btn.disabled = false; btn.textContent = 'AI 生成预览图';
  }
  function saveAIImage() {
    if (!pv.aiUrl) { toast('还没有生成的图'); return; }
    if (/^data:/.test(pv.aiUrl)) {
      var a = document.createElement('a'); a.href = pv.aiUrl; a.download = '设色-预览图.png'; a.click();
      toast('已保存');
    } else {
      fetch(pv.aiUrl).then(function (r) { return r.blob(); }).then(function (b) {
        downloadBlob(b, '设色-预览图.png'); toast('已保存');
      }).catch(function () { window.open(pv.aiUrl, '_blank'); toast('新窗口已打开，长按图片保存'); });
    }
  }

  /* ---------------- 色库 ---------------- */
  var GROUPS = ['全部', '织绣', '瓷', '画', '通名'];
  function renderLibraryGroups() {
    $('#libGroups').innerHTML = GROUPS.map(function (g) {
      return '<button type="button" class="chip' + (g === state.libGroup ? ' on' : '') + '" data-group="' + g + '">' + g + '</button>';
    }).join('');
  }
  function renderLibrary() {
    var q = (state.libQuery || '').trim().toLowerCase();
    var list = COLORS.filter(function (c) {
      if (state.libGroup !== '全部' && c.group !== state.libGroup) return false;
      if (!q) return true;
      var hay = (c.name + ' ' + (c.aliases || '') + ' ' + c.source + ' ' + c.note + ' ' + c.hex + ' ' + c.id).toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    $('#libGrid').innerHTML = list.map(function (c) {
      return '<button type="button" class="lib-card" data-id="' + c.id + '">' +
        '<i style="background:' + c.hex + '"></i><b>' + esc(c.name) + '</b><small>' + esc(c.source) + '</small></button>';
    }).join('') || '<p class="empty">没有找到，换个词试试。</p>';
    $('#libCount').textContent = '共 ' + COLORS.length + ' 色，当前显示 ' + list.length + ' 色。';
  }
  function openDetail(c) {
    var near = nearestColors(c.hex, 3);
    var html = '<div class="detail-swatch" style="background:' + c.hex + '"></div>' +
      '<div class="detail-row"><b>' + esc(c.name) + '</b><span>' + c.hex.toUpperCase() + '</span></div>' +
      '<div class="detail-row"><b>类别</b><span>' + esc(c.group) + '</span></div>' +
      '<div class="detail-row"><b>出处</b><span>' + esc(c.source) + '</span></div>' +
      '<p style="margin:8px 0">' + esc(c.note) + '</p>' +
      (c.aliases ? '<div class="detail-row"><b>别称</b><span>' + esc(c.aliases) + '</span></div>' : '') +
      '<h4>最接近的三个</h4>' +
      near.map(function (n) {
        return '<div class="near"><i style="background:' + n.c.hex + '"></i><b>' + esc(n.c.name) + '</b><small>' + simPct(n.d) + '%</small></div>';
      }).join('') +
      '<p class="hint">色值是近似值。</p>';
    openModal('色名详情', html, {
      copy: c.hex,
      buttons: [{
        text: 'AI 讲讲', cls: 'ghost', onClick: function () {
          openModal('这个色名', '<p class="loading">正在想…</p>', null);
          (hasTextAI() ? aiColorStory(c) : Promise.reject(new Error('没填文本模型')))
            .then(function (t) { modalText(c.name, t, true); })
            .catch(function (e) { modalText(c.name, localStory(c) + '\n（模型没接上，以上是本地简版：' + e.message + '）', true); });
        }
      }]
    });
  }
  async function libAIFind() {
    var phrase = $('#libPhrase').value.trim();
    if (!phrase) { toast('先写一句感觉'); return; }
    if (!hasTextAI()) { toast('先去设置里填文本模型'); return; }
    var box = $('#libAIResult');
    box.innerHTML = '<p class="hint">正在找…</p>';
    try {
      var ids = await aiFindColors(phrase);
      box.innerHTML = ids.map(function (id) {
        var c = CMAP[id];
        return '<span class="tag-chip" data-id="' + id + '"><i style="background:' + c.hex + '"></i>' + esc(c.name) + '</span>';
      }).join('') + '<p class="hint" style="width:100%">点一个色名看详情。</p>';
    } catch (e) {
      box.innerHTML = '<p class="hint">没找到：' + esc(e.message || e) + '</p>';
    }
  }

  /* ---------------- 我的 ---------------- */
  function b64uEncode(str) {
    return btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64uDecode(str) {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) str += '=';
    return decodeURIComponent(escape(atob(str)));
  }
  function makeShareLink(scheme) {
    var data = { t: scheme.title, c: scheme.colors, r: normalizeRatio(scheme), l: scheme.line || '', u: scheme.use || state.use };
    return location.href.split('#')[0] + '#s=' + b64uEncode(JSON.stringify(data));
  }
  function shareScheme(scheme) {
    copyText(makeShareLink(scheme), '分享链接已复制，发给别人即可打开');
  }
  function readShare() {
    var h = location.hash.replace(/^#/, '');
    var m = /(?:^|&)s=([^&]+)/.exec(h);
    if (!m) return false;
    try {
      var d = JSON.parse(b64uDecode(m[1]));
      if (!d || !Array.isArray(d.c) || d.c.some(function (id) { return !CMAP[id]; })) throw new Error('bad');
      var s = {
        title: String(d.t || '分享的方案'), colors: d.c.slice(),
        ratio: normalizeRatio({ colors: d.c, ratio: d.r }), line: String(d.l || ''), use: d.u || '刺绣'
      };
      state.results = [s];
      state.mood = '来自分享';
      state.use = s.use;
      state.mode = 'share';
      switchView('home');
      renderResults();
      toast('已打开分享的方案');
      return true;
    } catch (e) { toast('分享链接打不开'); return false; }
  }
  function renderSaved() {
    var box = $('#savedList');
    if (!box) return;
    if (!state.saved.length) { box.innerHTML = '<p class="empty">还没有收藏。在配色方案上点一下 ☆ 就存到这里。</p>'; return; }
    box.innerHTML = state.saved.map(function (s) {
      var colors = s.colors.map(function (id) { return CMAP[id]; }).filter(Boolean);
      var r = normalizeRatio(s);
      var html = '<article class="scheme compact" data-id="' + s.id + '">';
      html += '<div class="scheme-head"><div><span class="idx">收藏</span><h3>' + esc(s.title) + '</h3></div></div>';
      html += '<div class="ratio">' + colors.map(function (c, k) {
        return '<span style="width:' + (r[k] * 100).toFixed(1) + '%;background:' + c.hex + '"></span>';
      }).join('') + '</div>';
      html += '<div class="swatches" style="grid-template-columns:repeat(' + colors.length + ',1fr)">' + colors.map(function (c) {
        return '<button class="sw" data-hex="' + c.hex + '" type="button"><i style="background:' + c.hex + '"></i><b>' + esc(c.name) + '</b><small>' + c.hex.toUpperCase() + '</small></button>';
      }).join('') + '</div>';
      html += '<p class="line">' + esc(s.line || '') + '</p>';
      html += '<div class="actions">' +
        '<button class="ghost small" data-act="preview" type="button">预览</button>' +
        '<button class="ghost small" data-act="share" type="button">分享</button>' +
        '<button class="ghost small" data-act="export" type="button">存长图</button>' +
        '<button class="ghost small" data-act="remove" type="button">删除</button>' +
        '</div></article>';
      return html;
    }).join('');
  }
  function downloadJSON() {
    var blob = new Blob([JSON.stringify({ app: 'seche', version: 1, saved: state.saved }, null, 2)], { type: 'application/json' });
    downloadBlob(blob, '设色-收藏.json');
    toast('已导出');
  }
  function importJSON(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result || ''));
        var arr = Array.isArray(data) ? data : (data && Array.isArray(data.saved) ? data.saved : null);
        if (!arr) throw new Error('文件里没有收藏');
        var added = 0;
        arr.forEach(function (it) {
          if (!it || !Array.isArray(it.colors)) return;
          var ids = it.colors.filter(function (id) { return !!CMAP[id]; });
          if (ids.length < 3) return;
          state.saved.unshift({
            id: uid(), title: String(it.title || '导入的方案'), colors: ids,
            ratio: normalizeRatio({ colors: ids, ratio: it.ratio }), line: String(it.line || ''),
            use: it.use || '刺绣', at: Date.now()
          });
          added++;
        });
        saveSaved(); renderSaved();
        toast('导入了 ' + added + ' 套');
      } catch (e) { toast('导入失败：' + (e.message || e)); }
    };
    reader.readAsText(file, 'utf-8');
  }

  /* ---------------- 设置 ---------------- */
  function fillSettingsUI() {
    var s = state.settings;
    $('#setTextProvider').value = s.textProvider;
    $('#setTextEndpoint').value = s.textEndpoint;
    $('#setTextModel').value = s.textModel;
    $('#setTextKey').value = s.textKey;
    $('#setImageProvider').value = s.imageProvider;
    $('#setImageEndpoint').value = s.imageEndpoint;
    $('#setImageModel').value = s.imageModel;
    $('#setImageKey').value = s.imageKey;
    $('#setProxy').value = s.proxyBase || '';
    $('#setStatus').textContent = '';
  }
  function readSettingsUI() {
    return {
      textProvider: $('#setTextProvider').value,
      textEndpoint: $('#setTextEndpoint').value.trim(),
      textModel: $('#setTextModel').value.trim(),
      textKey: $('#setTextKey').value.trim(),
      imageProvider: $('#setImageProvider').value,
      imageEndpoint: $('#setImageEndpoint').value.trim(),
      imageModel: $('#setImageModel').value.trim(),
      imageKey: $('#setImageKey').value.trim(),
      proxyBase: $('#setProxy').value.trim().replace(/\/+$/, '')
    };
  }
  async function testTextFromUI() {
    var tmp = Object.assign({}, state.settings, readSettingsUI());
    var st = $('#setStatus');
    st.textContent = '测试中…';
    var old = state.settings;
    state.settings = tmp;
    try {
      var reply = await chat([{ role: 'user', content: '回复“连接成功”四个字，不要多说。' }], 0.1);
      st.textContent = '连接成功：' + String(reply).slice(0, 40);
    } catch (e) {
      st.textContent = '失败：' + (e.message || e);
    } finally {
      state.settings = old;
    }
  }

  /* ---------------- 视图切换 ---------------- */
  function switchView(name) {
    $$('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + name); });
    $$('#tabbar button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-view') === name); });
    if (name === 'preview') fillPreviewSchemes();
    if (name === 'library') renderLibrary();
    if (name === 'mine') renderSaved();
    window.scrollTo(0, 0);
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    TOTAL = 10;
    // 导航
    $$('#tabbar button').forEach(function (b) {
      b.addEventListener('click', function () { switchView(b.getAttribute('data-view')); });
    });

    // 首页
    $('#chips').innerHTML = CHIPS.map(function (t) { return '<button type="button" class="chip">' + t + '</button>'; }).join('');
    $('#chips').addEventListener('click', function (e) {
      var chip = e.target.closest('.chip'); if (!chip) return;
      $('#mood').value = chip.textContent;
      generate();
    });
    $$('#useSeg button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.use = b.getAttribute('data-use');
        $$('#useSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
        if (state.results.length) {
          state.results.forEach(function (s) { s.use = state.use; });
          renderResults();
        }
      });
    });
    $('#btnGen').addEventListener('click', generate);
    $('#btnMore').addEventListener('click', generate);
    $('#btnCompare').addEventListener('click', function () {
      if (state.results.length < 2) { toast('至少要有两套才能对比'); return; }
      var html = '<div class="cmp-grid" style="grid-template-columns:repeat(' + Math.min(state.results.length, 3) + ',1fr)">' +
        state.results.map(function (s) {
          var cs = s.colors.map(function (id) { return CMAP[id]; });
          var r = normalizeRatio(s);
          return '<div class="cmp-card"><h4>' + esc(s.title) + '</h4>' +
            '<div class="cmp-strip">' + cs.map(function (c, k) {
              return '<span style="width:' + (r[k] * 100).toFixed(1) + '%;background:' + c.hex + '"></span>';
            }).join('') + '</div>' +
            '<div>' + cs.map(function (c) { return '<span class="near" style="display:inline-flex;margin:2px 6px 2px 0"><i style="background:' + c.hex + '"></i><b>' + esc(c.name) + '</b></span>'; }).join('') + '</div>' +
            '<p>' + esc(s.line || '') + '</p></div>';
        }).join('') + '</div>';
      openModal('三套并排对比', html, null);
    });
    $('#results').addEventListener('click', function (e) {
      var sw = e.target.closest('.sw');
      if (sw) { copyText(sw.getAttribute('data-hex').toUpperCase()); return; }
      var act = e.target.closest('[data-act]');
      var art = e.target.closest('.scheme');
      if (!act || !art) return;
      var i = Number(art.getAttribute('data-i'));
      var s = state.results[i]; if (!s) return;
      var kind = act.getAttribute('data-act');
      if (kind === 'save') toggleSave(s, i);
      else if (kind === 'copy') copyText(s.colors.map(function (id) { return CMAP[id].hex.toUpperCase(); }).join(','));
      else if (kind === 'export') exportScheme(s);
      else if (kind === 'preview') { setPreviewFromScheme(s); switchView('preview'); }
      else if (kind === 'explain') doExplain(s);
      else if (kind === 'note') doNote(s);
    });

    // 取色
    $('#pickFile').addEventListener('change', async function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      try {
        var img = await loadImageFile(f);
        var cv = $('#pickCanvas');
        fitCanvas(cv, img.width || img.naturalWidth, img.height || img.naturalHeight, 1100);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        pk.canvas = cv; pk.ctx = cv.getContext('2d');
        pk.lastHex = null;
        $('#pickWrap').hidden = false;
        $('#pickHint').textContent = '点画面上的任意一点取色，或点“自动取主色”。';
        $('#pickResult').innerHTML = '';
      } catch (err) { toast(err.message || '图片打不开'); }
    });
    $('#wbFile').addEventListener('change', async function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      try {
        var img = await loadImageFile(f);
        var cv = document.createElement('canvas'); cv.width = 80; cv.height = 80;
        var iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight;
        var sx = iw * 0.25, sy = ih * 0.25, sw = iw * 0.5, sh = ih * 0.5;
        cv.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, 80, 80);
        var d = cv.getContext('2d').getImageData(0, 0, 80, 80).data;
        var r = 0, g = 0, b = 0, n = 0;
        for (var i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
        r /= n; g /= n; b /= n;
        if (r < 1 || g < 1 || b < 1) throw new Error('白纸照片太暗');
        pk.wb = { r: clamp(245 / r, 0.5, 2.2), g: clamp(245 / g, 0.5, 2.2), b: clamp(245 / b, 0.5, 2.2) };
        $('#wbStatus').textContent = '已校正 · 白纸区域平均 RGB ' + Math.round(r) + ', ' + Math.round(g) + ', ' + Math.round(b);
        toast('白平衡已校正');
      } catch (err) { toast('白纸照片没用上：' + (err.message || err)); }
    });
    $('#wbReset').addEventListener('click', function () { pk.wb = null; $('#wbStatus').textContent = '未校正 · 先拍白纸，颜色会更准。'; toast('已取消白平衡校正'); });
    $('#pickCanvas').addEventListener('click', pickCanvasClick);
    $('#btnAutoColors').addEventListener('click', autoPickColors);
    $('#btnPickCopy').addEventListener('click', function () { if (!pk.lastHex) { toast('先点一下画面取色'); return; } copyText(pk.lastHex.toUpperCase()); });

    // 预览
    $('#pvScheme').addEventListener('change', function () {
      var i = Number(this.value); if (pv.list[i]) { pv.scheme = pv.list[i].scheme; pv.target = pv.scheme.colors[0]; renderPvColors(); if (pv.base) recolor(); if (pv.tab === 'template') renderTemplate(); $('#pvAIImg').hidden = true; $('#pvSaveAI').hidden = true; $('#pvAIStatus').textContent = ''; }
    });
    $('#pvFile').addEventListener('change', async function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      try {
        var img = await loadImageFile(f);
        prepareBase(img);
        $('#pvFileInfo').textContent = '已选图';
        if (pv.tab === 'template') renderTemplate();
      } catch (err) { toast('图片打不开：' + (err.message || err)); }
    });
    $$('#pvTabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        pv.tab = b.getAttribute('data-tab');
        $$('#pvTabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
        ['recolor', 'template', 'ai'].forEach(function (t) {
          var pane = $('#pv' + (t === 'recolor' ? 'Recolor' : (t === 'template' ? 'Template' : 'AI')));
          if (pane) pane.hidden = t !== pv.tab;
        });
        if (pv.tab === 'template') renderTemplate();
      });
    });
    $('#pvColors').addEventListener('click', function (e) {
      var c = e.target.closest('[data-id2]'); if (!c) return;
      pv.target = c.getAttribute('data-id2'); renderPvColors(); recolor();
    });
    $('#pvTol').addEventListener('input', function () {
      pv.tol = Number(this.value); $('#pvTolVal').textContent = String(pv.tol); recolor();
    });
    $('#pvSrc').addEventListener('click', pvCanvasClick);
    $('#pvSaveRecolor').addEventListener('click', function () {
      if (!pv.scheme || !pv.base) { toast('先选配色和图片'); return; }
      downloadCanvas($('#pvOut'), '设色-换色预览.png');
    });
    $('#pvTplBtns').innerHTML = [['bag', '帆布袋'], ['robe', '汉服'], ['box', '包装盒'], ['card', '色卡']].map(function (t, i) {
      return '<button type="button" class="chip' + (i === 0 ? ' on' : '') + '" data-tpl="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
    $('#pvTplBtns').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tpl]'); if (!b) return;
      pv.tpl = b.getAttribute('data-tpl');
      $$('#pvTplBtns .chip').forEach(function (x) { x.classList.toggle('on', x === b); });
      renderTemplate();
    });
    $('#pvSaveTpl').addEventListener('click', function () { downloadCanvas($('#pvTplCanvas'), '设色-试色图.png'); });
    $('#pvGenAI').addEventListener('click', genAIPreview);
    $('#pvSaveAI').addEventListener('click', saveAIImage);

    // 色库
    renderLibraryGroups();
    $('#libGroups').addEventListener('click', function (e) {
      var b = e.target.closest('[data-group]'); if (!b) return;
      state.libGroup = b.getAttribute('data-group');
      renderLibraryGroups(); renderLibrary();
    });
    $('#libSearch').addEventListener('input', function () { state.libQuery = this.value; renderLibrary(); });
    $('#libGrid').addEventListener('click', function (e) {
      var el = e.target.closest('.lib-card'); if (!el) return;
      var c = CMAP[el.getAttribute('data-id')]; if (c) openDetail(c);
    });
    $('#libAIResult').addEventListener('click', function (e) {
      var el = e.target.closest('[data-id]'); if (!el) return;
      var c = CMAP[el.getAttribute('data-id')]; if (c) openDetail(c);
    });
    $('#btnLibAI').addEventListener('click', libAIFind);

    // 我的
    $('#savedList').addEventListener('click', function (e) {
      var sw = e.target.closest('.sw');
      if (sw) { copyText(sw.getAttribute('data-hex').toUpperCase()); return; }
      var act = e.target.closest('[data-act]'); var art = e.target.closest('.scheme');
      if (!act || !art) return;
      var id = art.getAttribute('data-id');
      var s = null;
      for (var i = 0; i < state.saved.length; i++) { if (state.saved[i].id === id) { s = state.saved[i]; break; } }
      if (!s) return;
      var kind = act.getAttribute('data-act');
      if (kind === 'preview') { setPreviewFromScheme(s); switchView('preview'); }
      else if (kind === 'share') shareScheme(s);
      else if (kind === 'export') exportScheme(s);
      else if (kind === 'remove') {
        state.saved = state.saved.filter(function (x) { return x.id !== id; });
        saveSaved(); renderSaved(); renderResults(); toast('已删除');
      }
    });
    $('#btnExport').addEventListener('click', downloadJSON);
    $('#importFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      importJSON(f); this.value = '';
    });
    $('#btnClearSaved').addEventListener('click', function () {
      if (!state.saved.length) return;
      if (!confirm('确定清空收藏吗？这个操作不能撤销。')) return;
      state.saved = []; saveSaved(); renderSaved(); renderResults(); toast('已清空');
    });

    // 设置
    $('#btnSettings').addEventListener('click', function () { fillSettingsUI(); $('#settingsDlg').showModal(); });
    $('#btnCloseSettings').addEventListener('click', function () { $('#settingsDlg').close(); });
    $('#setTextProvider').addEventListener('change', function () {
      var p = TEXT_PRESETS[this.value]; if (p) { $('#setTextEndpoint').value = p.endpoint; $('#setTextModel').value = p.model; }
    });
    $('#setImageProvider').addEventListener('change', function () {
      var p = IMAGE_PRESETS[this.value]; if (p) { $('#setImageEndpoint').value = p.endpoint; $('#setImageModel').value = p.model; }
    });
    $('#btnSaveSettings').addEventListener('click', function () {
      state.settings = readSettingsUI();
      STORE.save('seche.settings', state.settings);
      $('#settingsDlg').close();
      toast('设置已保存（只存在这台设备）');
    });
    $('#btnResetSettings').addEventListener('click', function () {
      if (!confirm('恢复默认设置？已填的 Key 会清空。')) return;
      state.settings = defaultSettings();
      STORE.save('seche.settings', state.settings);
      fillSettingsUI();
      toast('已恢复默认');
    });
    $('#btnTestText').addEventListener('click', testTextFromUI);

    // 弹窗关闭
    $('#modalClose').addEventListener('click', closeModal);
    $('#modal').addEventListener('click', function (e) { if (e.target === $('#modal')) closeModal(); });
    $('#settingsDlg').addEventListener('click', function (e) { if (e.target === $('#settingsDlg')) $('#settingsDlg').close(); });

    // 首屏
    state.saved = state.saved.filter(function (s) { return s && Array.isArray(s.colors) && s.colors.length >= 2; }).map(function (s) {
      if (!s.id) s.id = uid();
      if (!s.use) s.use = '刺绣';
      return s;
    });
    renderResults();
    renderLibrary();
    renderSaved();
    fillPreviewSchemes();
    const useBtn = document.querySelector('#useSeg button[data-use="' + state.use + '"]');
    if (useBtn) useBtn.classList.add('on');

    // 分享链接
    if (!readShare() && location.hash) { /* ignore */ }

    // PWA
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
