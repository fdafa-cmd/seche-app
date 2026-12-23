/* 文本模型代理（Vercel Node Function）
 * 环境变量：ZHIPU_API_KEY / AGNES_API_KEY
 * 可选：ZHIPU_CHAT_MODEL(默认 glm-4-flash)、AGNES_CHAT_MODEL(默认 agnes-3.0-flash)
 */
var PROVIDERS = {
  deepseek: {
    url: process.env.DEEPSEEK_CHAT_URL || 'https://api.deepseek.com/chat/completions',
    model: process.env.DEEPSEEK_CHAT_MODEL || 'deepseek-chat',
    key: process.env.DEEPSEEK_API_KEY
  },
  zhipu: {
    url: process.env.ZHIPU_CHAT_URL || 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    model: process.env.ZHIPU_CHAT_MODEL || 'glm-4-flash',
    key: process.env.ZHIPU_API_KEY
  },
  agnes: {
    url: process.env.AGNES_CHAT_URL || 'https://apihub.agnes-ai.com/v1/chat/completions',
    model: process.env.AGNES_CHAT_MODEL || 'agnes-3.0-flash',
    key: process.env.AGNES_API_KEY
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
    var provider = body.provider === 'agnes' ? 'agnes' : (body.provider === 'zhipu' ? 'zhipu' : 'deepseek');
    var cfg = PROVIDERS[provider];
    if (!cfg.key) throw new Error('服务端缺少环境变量 ' + (provider === 'agnes' ? 'AGNES_API_KEY' : (provider === 'zhipu' ? 'ZHIPU_API_KEY' : 'DEEPSEEK_API_KEY')));
    if (!Array.isArray(body.messages)) throw new Error('缺少 messages');
    var upstream = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
      body: JSON.stringify({
        model: cfg.model,
        messages: body.messages,
        temperature: body.temperature == null ? 0.7 : body.temperature
      })
    });
    var text = await upstream.text();
    var data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('模型返回不是 JSON：' + text.slice(0, 120)); }
    if (!upstream.ok) {
      var msg = (data && data.error && (data.error.message || data.error.code)) || ('HTTP ' + upstream.status);
      throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
    var content = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    var out = '';
    if (typeof content === 'string') out = content;
    else if (Array.isArray(content)) out = content.map(function (p) { return (p && p.text) || ''; }).join('');
    if (!out) throw new Error('模型没有返回文本');
    res.status(200).json({ content: out });
  } catch (err) {
    res.status(500).json({ error: (err && err.message) ? err.message : String(err) });
  }
};
