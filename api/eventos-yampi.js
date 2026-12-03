'use strict';
const { createHmac, createHash, timingSafeEqual } = require('node:crypto');
const eventos = new Set(['order.created', 'order.paid', 'order.status.updated']);
module.exports = async function receber(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow','POST'); return res.status(405).end(); }
  const { YAMPI_WEBHOOK_SECRET: secret, YAMPI_ALIAS: alias, YAMPI_MERCHANT_ID: merchant,
    N8N_EVENT_URL: endpoint, N8N_EVENT_SECRET: interno } = process.env;
  if (!secret || !alias || !merchant || !interno || !endpoint) return res.status(503).end();
  try {
    const assinatura = req.headers['x-yampi-hmac-sha256'];
    if (typeof assinatura !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(assinatura)) return res.status(401).end();
    const partes = [];
    let bytes = 0;
    for await (const parte of req) {
      const chunk = Buffer.from(parte);
      bytes += chunk.length;
      if (bytes > 1024 * 1024) return res.status(413).end();
      partes.push(chunk);
    }
    const raw = Buffer.concat(partes);
    const digest = createHmac('sha256', secret).update(raw).digest();
    if (!timingSafeEqual(digest, Buffer.from(assinatura, 'base64'))) return res.status(401).end();
    let data;
    try { data = JSON.parse(raw); } catch { return res.status(400).end(); }
    if (data?.merchant?.alias !== alias || String(data?.merchant?.id) !== merchant ||
        String(data?.resource?.merchant_id) !== merchant) return res.status(403).end();
    if (!eventos.has(data.event)) return res.status(422).end();
    if (!Number.isSafeInteger(data.resource.id) || data.resource.id <= 0) return res.status(400).end();
    const destino = new URL(endpoint);
    if (destino.protocol !== 'https:' || destino.username || destino.password) return res.status(503).end();
    const resposta = await fetch(destino, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(3500),
      headers:{'Content-Type':'application/json','X-Evento-Interno':interno},
      body:JSON.stringify({merchant, order:String(data.resource.id), event:data.event, digest:createHash('sha256').update(raw).digest('hex')})
    });
    if (!resposta.ok || (await resposta.json()).persisted !== true) return res.status(503).end();
    return res.status(204).end();
  } catch { return res.status(503).end(); }
};
