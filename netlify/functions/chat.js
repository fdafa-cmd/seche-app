/* Netlify Function · 文本模型代理（Node 20 / 全局 fetch） */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const AGNES_BASE = (process.env.AGNES_API_BASE || 'https://api.agnes-ai.cn/v1').replace(/\/+$/, '');

function resp(statusCode, data) {
  return {
    statusCode,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, CORS),
    body: JSON.stringify(data)
  };
}

function cfgOf(provider) {
  if (provider === 'agnes') return {
    url: AGNES_BASE + '/chat/completions',
    model: process.env.AGNES_CHAT_MODEL || 'agnes-3.0-flash',
    key: process.env.AGNES_API_KEY, envName: 'AGNES_API_KEY'
  };
  if (provider === 'zhipu') return {
    url: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    model: process.env.ZHIPU_CHAT_MODEL || 'glm-4-flash',
    key: process.env.ZHIPU_API_KEY, envName: 'ZHIPU_API_KEY'
  };
  return {
    url: 'https://api.deepseek.com/chat/completions',
    model: process.env.DEEPSEEK_CHAT_MODEL || 'deepseek-chat',
    key: process.env.DEEPSEEK_API_KEY, envName: 'DEEPSEEK_API_KEY'
  };
}

function getContent(msg) {
  if (!msg) return '';
  if (typeof msg.content === 'string') return msg.content;
  if (Array.isArray(msg.content)) return msg.content.map(p => (p && p.text) || '').join('');
  return '';
}

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
  if (event.httpMethod !== 'POST') return resp(405, { error: 'POST only' });
  try {
    const body = JSON.parse(event.body || '{}');
    if (!Array.isArray(body.messages)) return resp(400, { error: '缺少 messages' });
    const provider = ['deepseek', 'zhipu', 'agnes'].includes(body.provider) ? body.provider : 'deepseek';
    const cfg = cfgOf(provider);
    if (!cfg.key) return resp(500, { error: 'Netlify 环境变量缺少 ' + cfg.envName });
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
      body: JSON.stringify({
        model: cfg.model,
        messages: body.messages,
        temperature: body.temperature == null ? 0.7 : body.temperature
      })
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch (e) { return resp(502, { error: '模型返回不是 JSON：' + text.slice(0, 200) }); }
    if (!res.ok) {
      var msg = 'HTTP ' + res.status;
      if (data && data.error) msg = typeof data.error === 'string' ? data.error : (data.error.message || data.error.code || msg);
      else if (data && data.message) msg = data.message;
      return resp(res.status, { error: typeof msg === 'string' ? msg : JSON.stringify(msg) });
    }
    const out = getContent(data.choices && data.choices[0] && data.choices[0].message);
    if (!out) return resp(502, { error: '模型没有返回内容' });
    return resp(200, { content: out });
  } catch (err) {
    return resp(500, { error: err.message || String(err) });
  }
};
