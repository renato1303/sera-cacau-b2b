'use strict';
const { Falha, configuracao, consultar, validarCarrinho, finalizar } = require('../lib/comercio');

module.exports = async function comercio(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET','POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).end();
  }
  try {
    const config = configuracao(process.env);
    const permitidos = new Set((process.env.B2B_CHECKOUT_ITENS || '').split(',').map(s => s.trim()));
    if (req.method === 'GET') {
      const itens = await consultar(Object.keys(config.mapa), config, process.env);
      return res.status(200).json({ items: itens.map(({id, available, cents}) => ({id, available: permitidos.has(id) ? available : 0, cents})) });
    }
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw new Falha(415, 'Envie JSON.');
    const linhas = req.body?.items;
    validarCarrinho(linhas, config.mapa);
    if (!linhas.every(l => permitidos.has(l.id))) throw new Falha(409, 'Este item ainda não está liberado para o checkout.');
    const itens = await consultar(linhas.map(l => l.id), config, process.env);
    return res.status(200).json({ url: finalizar(linhas, itens, config.origem) });
  } catch (e) {
    return res.status(e instanceof Falha ? e.status : 503).json({ error: e instanceof Falha ? e.message : 'Catálogo temporariamente indisponível.' });
  }
};
