'use strict';

const {tokenShopify} = require('./shopify');

class Falha extends Error {
  constructor(status, mensagem) { super(mensagem); this.status = status; }
}
const indisponivel = () => new Falha(503, 'Não foi possível consultar o catálogo agora. Tente novamente.');
const minimo = 75000;

function configuracao(env) {
  const mapa = env.B2B_MAPA_JSON ? JSON.parse(env.B2B_MAPA_JSON) : require('./mapa.json');
  const origem = new URL(env.YAMPI_CHECKOUT_ORIGIN);
  if (origem.protocol !== 'https:' || origem.href !== origem.origin + '/' ||
      !/^[a-z0-9-]+$/i.test(env.YAMPI_ALIAS || '') || !env.YAMPI_USER_TOKEN || !env.YAMPI_USER_SECRET_KEY || !/^[1-9]\d*$/.test(env.YAMPI_MERCHANT_ID || '') ||
      !/^[a-z0-9-]+\.myshopify\.com$/i.test(env.SHOPIFY_SHOP_DOMAIN || '') ||
      (!env.SHOPIFY_ADMIN_ACCESS_TOKEN && !(env.SHOPIFY_CLIENT_ID && env.SHOPIFY_CLIENT_SECRET)) || !/^gid:\/\/shopify\/Location\/[1-9]\d*$/.test(env.SHOPIFY_LOCATION_ID || '')) throw indisponivel();
  const itens = Object.entries(mapa);
  if (!itens.length || itens.length > 10) throw indisponivel();
  for (const [id, m] of itens) {
    if (!/^[a-z0-9-]+$/.test(id) || !m || typeof m.sku !== 'string' || !m.sku.trim() ||
        !/^[1-9]\d*$/.test(m.produtoYampi) || !/^[1-9]\d*$/.test(m.varianteYampi) ||
        !/^gid:\/\/shopify\/ProductVariant\/[1-9]\d*$/.test(m.varianteShopify)) throw indisponivel();
  }
  for (const campo of ['sku','varianteYampi','varianteShopify']) {
    if (new Set(itens.map(([, m]) => String(m[campo]))).size !== itens.length) throw indisponivel();
  }
  return { mapa, origem: origem.origin };
}

async function json(url, options) {
  const resposta = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(7000) });
  if (!resposta.ok) throw indisponivel();
  return resposta.json();
}
const consulta = `query Saldos($ids: [ID!]!, $local: ID!) {
  nodes(ids: $ids) { ... on ProductVariant {
    id sku product { status } inventoryItem { tracked inventoryLevel(locationId: $local) {
      quantities(names: ["available"]) { name quantity }
    } }
  } }
}`;
function centavos(valor) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(String(valor))) throw indisponivel();
  const n = Math.round(Number(valor) * 100);
  if (!Number.isSafeInteger(n)) throw indisponivel();
  return n;
}

async function consultar(ids, config, env) {
  const variantes = ids.map(id => config.mapa[id]);
  const produtos = [...new Set(variantes.map(v => String(v.produtoYampi)))];
  const [shop, yampi] = await Promise.all([
    json('https://' + env.SHOPIFY_SHOP_DOMAIN + '/admin/api/2026-10/graphql.json', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': await tokenShopify(env) },
      body: JSON.stringify({ query: consulta, variables: { ids: variantes.map(v => v.varianteShopify), local: env.SHOPIFY_LOCATION_ID } })
    }),
    Promise.all(produtos.map(p => json('https://api.dooki.com.br/v2/' + env.YAMPI_ALIAS + '/catalog/products/' + p + '?include=skus', {
      headers: { 'User-Token': env.YAMPI_USER_TOKEN, 'User-Secret-Key': env.YAMPI_USER_SECRET_KEY }
    })))
  ]);
  if (shop.errors?.length || !Array.isArray(shop.data?.nodes)) throw indisponivel();
  return ids.map((id, i) => {
    const v = variantes[i];
    const s = shop.data.nodes.find(n => n?.id === v.varianteShopify);
    const dados = yampi[produtos.indexOf(String(v.produtoYampi))].data;
    const produto = (Array.isArray(dados) ? dados : [dados]).find(p => String(p?.id) === String(v.produtoYampi));
    if (produto?.active !== true || String(produto.merchant_id) !== env.YAMPI_MERCHANT_ID) return {id, available: 0};
    const y = produto.skus?.data?.find(n => String(n.id) === String(v.varianteYampi) && String(n.product_id) === String(v.produtoYampi));
    if (!s || !y || s.sku !== v.sku || y.sku !== v.sku || s.product?.status !== 'ACTIVE' ||
        !s.inventoryItem?.tracked || y.blocked_sale !== false || !/^[A-Za-z0-9_-]+$/.test(y.token || '')) return { id, available: 0 };
    const saldo = s.inventoryItem.inventoryLevel?.quantities?.find(q => q.name === 'available')?.quantity;
    const preco = centavos(y.price_sale);
    const desconto = centavos(y.price_discount ?? 0);
    if (!Number.isSafeInteger(saldo) || preco <= 0 || desconto > preco) return { id, available: 0 };
    const saldoYampi = y.total_in_stock;
    if (y.quantity_managed !== true || !Number.isSafeInteger(saldoYampi)) return {id, available: 0};
    return { id, available: Math.max(0, Math.min(saldo, saldoYampi)), cents: desconto || preco, token: y.token };
  });
}
function validarCarrinho(linhas, mapa) {
  if (!Array.isArray(linhas) || !linhas.length || linhas.length > 10) throw new Falha(400, 'Carrinho inválido.');
  const ids = new Set();
  for (const l of linhas) {
    if (!l || typeof l.id !== 'string' || !Object.hasOwn(mapa, l.id) || ids.has(l.id) ||
        !Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > 999 ||
        !Number.isSafeInteger(l.cents) || l.cents <= 0) throw new Falha(400, 'Item ou quantidade inválida.');
    ids.add(l.id);
  }
}
function finalizar(linhas, itens, origem) {
  let total = 0;
  const partes = linhas.map(l => {
    const item = itens.find(i => i.id === l.id);
    if (!item || l.quantity > item.available) throw new Falha(409, 'O estoque mudou. Revise as quantidades do carrinho.');
    if (l.cents !== item.cents) throw new Falha(409, 'O preço mudou. Confira os novos valores antes de continuar.');
    total += item.cents * l.quantity;
    return item.token + ':' + l.quantity;
  });
  if (total < minimo) throw new Falha(422, 'O mínimo é R$ 750 em produtos.');
  return origem + '/r/' + partes.join(',');
}
module.exports = { Falha, configuracao, consultar, validarCarrinho, finalizar };
