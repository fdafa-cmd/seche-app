/* 图像模型代理（Vercel Node Function）
 * 环境变量：AGNES_API_KEY / ZHIPU_API_KEY
 * 可选：AGNES_IMAGE_MODEL(默认 agnes-image-2.1-flash)、ZHIPU_IMAGE_MODEL(默认 cogview-3-flash)
 */
var PROVIDERS = {
  agnes: {
    url: process.env.AGNES_IMAGE_URL || 'https://apihub.agnes-ai.com/v1/images/generations',
    model: process.env.AGNES_IMAGE_MODEL || 'agnes-image-2.1-flash',
    key: process.env.AGNES_API_KEY
  },
  zhipu: {
    url: process.env.ZHIPU_IMAGE_URL || 'https://open.bigmodel.cn/api/paas/v4/images/generations',
    model: process.env.ZHIPU_IMAGE_MODEL || 'cogview-3-flash',
    key: process.env.ZHIPU_API_KEY
  }
};

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST only' }); return; }
  try {
    var body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    var provider = body.provider === 'zhipu' ? 'zhipu' : 'agnes';
    var cfg = PROVIDERS[provider];
    if (!cfg.key) throw new Error('服务端缺少环境变量 ' + (provider === 'agnes' ? 'AGNES_API_KEY' : 'ZHIPU_API_KEY'));
    if (!body.prompt) throw new Error('缺少 prompt');
    var payload = { model: cfg.model, prompt: body.prompt };
    if (provider === 'agnes') {
      if (Array.isArray(body.image) && body.image.length) payload.image = body.image;
    } else {
      payload.size = '1024x1024';
    }
    var upstream = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
      body: JSON.stringify(payload)
    });
    var text = await upstream.text();
    var data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('图像接口返回不是 JSON：' + text.slice(0, 120)); }
    if (!upstream.ok) {
      var msg = (data && data.error && (data.error.message || data.error.code)) || ('HTTP ' + upstream.status);
      throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
    res.status(200).json(data);
  } catch (err) {
    res.status(500).json({ error: (err && err.message) ? err.message : String(err) });
  }
};

module.exports.config = { maxDuration: 60 };
