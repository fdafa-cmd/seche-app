/* Netlify Function · 图像模型代理（Node 20 / 全局 fetch） */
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
  if (provider === 'zhipu') return {
    url: 'https://open.bigmodel.cn/api/paas/v4/images/generations',
    model: process.env.ZHIPU_IMAGE_MODEL || 'cogview-3-flash',
    key: process.env.ZHIPU_API_KEY, envName: 'ZHIPU_API_KEY'
  };
  return {
    url: AGNES_BASE + '/images/generations',
    model: process.env.AGNES_IMAGE_MODEL || 'agnes-image-2.1-flash',
    key: process.env.AGNES_API_KEY, envName: 'AGNES_API_KEY'
  };
}

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
  if (event.httpMethod !== 'POST') return resp(405, { error: 'POST only' });
  try {
    const body = JSON.parse(event.body || '{}');
    if (!body.prompt) return resp(400, { error: '缺少 prompt' });
    const provider = body.provider === 'zhipu' ? 'zhipu' : 'agnes';
    const cfg = cfgOf(provider);
    if (!cfg.key) return resp(500, { error: 'Netlify 环境变量缺少 ' + cfg.envName });
    const payload = { model: cfg.model, prompt: body.prompt };
    if (provider === 'agnes') {
      payload.size = process.env.AGNES_IMAGE_SIZE || '1K';
      payload.ratio = '1:1';
      const extra = { response_format: 'url' };
      if (Array.isArray(body.image) && body.image.length) extra.image = body.image;
      payload.extra_body = extra;
    } else {
      payload.size = '1024x1024';
    }
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
      body: JSON.stringify(payload)
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch (e) { return resp(502, { error: '图像接口返回不是 JSON：' + text.slice(0, 200) }); }
    if (!res.ok) {
      var msg = 'HTTP ' + res.status;
      if (data && data.error) msg = typeof data.error === 'string' ? data.error : (data.error.message || data.error.code || msg);
      else if (data && data.message) msg = data.message;
      return resp(res.status, { error: typeof msg === 'string' ? msg : JSON.stringify(msg) });
    }
    return resp(200, data);
  } catch (err) {
    return resp(500, { error: err.message || String(err) });
  }
};
