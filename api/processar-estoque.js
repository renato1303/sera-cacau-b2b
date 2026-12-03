'use strict';
const {createHash, timingSafeEqual} = require('node:crypto');
const {tokenShopify} = require('../lib/shopify');
const {Divergencia, linhasPedido, acao, movimento} = require('../lib/movimentos');
const detalhes = `query Conferir($ids:[ID!]!,$local:ID!) {
  nodes(ids:$ids) { ... on ProductVariant {id sku requiresComponents inventoryItem {
    id tracked inventoryLevel(locationId:$local) { quantities(names:["available","reserved"]) {name quantity} }
  } } }
}`;
const mutacoes = {
  mover: `mutation Mover($input:InventoryMoveQuantitiesInput!,$chave:String!) {
    resultado:inventoryMoveQuantities(input:$input) @idempotent(key:$chave) {userErrors {code} inventoryAdjustmentGroup {createdAt}}
  }`,
  expedir: `mutation Expedir($input:InventoryAdjustQuantitiesInput!,$chave:String!) {
    resultado:inventoryAdjustQuantities(input:$input) @idempotent(key:$chave) {userErrors {code} inventoryAdjustmentGroup {createdAt}}
  }`
};
async function shopify(query,variables) {
  const env=process.env;
  if (!/^[a-z0-9-]+\.myshopify\.com$/i.test(env.SHOPIFY_SHOP_DOMAIN || '')) throw Error();
  const token=await tokenShopify(env);
  const res=await fetch('https://'+env.SHOPIFY_SHOP_DOMAIN+'/admin/api/2026-10/graphql.json',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/json','X-Shopify-Access-Token':token},
    body:JSON.stringify({query,variables})
  });
  if (!res.ok) throw Error();
  const data=await res.json();
  if (!data.data || data.errors?.length) throw Error();
  return data.data;
}
async function planejar(job) {
  const env=process.env;
  if (!/^[a-z0-9-]+$/i.test(env.YAMPI_ALIAS || '') || !env.YAMPI_USER_SECRET_KEY || !env.YAMPI_USER_TOKEN) throw Error();
  const res=await fetch('https://api.dooki.com.br/v2/'+env.YAMPI_ALIAS+'/orders/'+job.pedido+'?include=status,items,transactions',{
    headers:{'User-Token':env.YAMPI_USER_TOKEN,'User-Secret-Key':env.YAMPI_USER_SECRET_KEY},redirect:'error',signal:AbortSignal.timeout(6500)
  });
  if (!res.ok) throw Error();
  const {data}=await res.json();
  const p=Array.isArray(data)?data.find(r=>String(r.id)===job.pedido):data;
  if (String(p?.id)!==job.pedido || String(p.merchant_id)!==job.merchant) throw new Divergencia('Identidade do pedido não confere.');
  const transacoes=p.transactions?.data ?? p.transactions;
  if (!Array.isArray(transacoes)) throw new Divergencia('Dados financeiros incompletos.');
  if (transacoes.some(t=>/refund|chargeback|estorn/i.test(t.status)||Number(t.refunded_amount)>0)) throw new Divergencia('Conferir reembolso e retorno físico antes de qualquer reposição.');
  const status=p.status?.data?.alias ?? p.status?.alias;
  const tipo=acao(job.estado,status);
  const quantidades=linhasPedido(p);
  if (job.estado==='reservado' && (Object.keys(quantidades).length!==Object.keys(job.itens).length ||
      Object.entries(quantidades).some(([id,n])=>job.itens[id]!==n))) throw new Divergencia('Itens de pedido já reservado foram alterados.');
  if (tipo==='igual' || tipo==='cancelado') return {resultado:'conferido',estado:tipo==='cancelado'?'cancelado':job.estado};
  const local=env.SHOPIFY_LOCATION_ID;
  if (!/^gid:\/\/shopify\/Location\/[1-9]\d*$/.test(local || '')) throw Error();
  const {nodes}=await shopify(detalhes,{ids:Object.keys(quantidades),local});
  const op=movimento(tipo,quantidades,nodes,local,'seracacau://yampi/'+job.merchant+'/pedidos/'+job.pedido);
  return {resultado:'planejado',operacao:op};
}
async function executar(op) {
  if (!Number.isSafeInteger(op.criado) || Date.now()-op.criado>30*60000) throw new Divergencia('Operação sem confirmação dentro de 30 minutos. Conferir o histórico da Shopify antes de repetir.');
  if (!['reservar','liberar','expedir'].includes(op.tipo)) throw new Divergencia('Tipo de operação desconhecido.');
  const {resultado}=await shopify(op.tipo==='expedir'?mutacoes.expedir:mutacoes.mover,{chave:op.chave,input:op.input});
  if (resultado?.inventoryAdjustmentGroup && resultado.userErrors?.length===0) {
    return {resultado:'aplicado',estado:{reservar:'reservado',liberar:'cancelado',expedir:'expedido'}[op.tipo],itens:op.quantidades};
  }
  const erros=resultado?.userErrors;
  if (!erros?.length) throw Error();
  if (erros.every(e=>e.code==='CHANGE_FROM_QUANTITY_STALE')) return {resultado:'replanejar',motivo:'Concorrência no saldo'};
  throw new Divergencia('Shopify recusou a operação: '+erros.map(e=>e.code || 'erro').join(',').slice(0,160));
}
module.exports=async function processar(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).end();
  const key=process.env.B2B_WORKER_SECRET;
  const header=req.headers['x-b2b-worker'];
  const hash=s=>createHash('sha256').update(s).digest();
  if (!key || typeof header!=='string' || !timingSafeEqual(hash(header),hash(key))) return res.status(401).end();
  const job=req.body;
  if (!job || !/^[1-9]\d*$/.test(job.pedido) || !process.env.YAMPI_MERCHANT_ID || job.merchant!==process.env.YAMPI_MERCHANT_ID) return res.status(400).end();
  try {
    if (job.operacao && process.env.B2B_MOVIMENTAR_ESTOQUE!=='sim') return res.json({resultado:'aguardar',motivo:'Escrita desabilitada'});
    const dado=job.operacao?await executar(job.operacao):await planejar(job);
    if (dado.resultado==='planejado' && process.env.B2B_MOVIMENTAR_ESTOQUE!=='sim') return res.json({resultado:'aguardar',motivo:'Plano conferido em leitura. Escrita desabilitada.'});
    return res.json(dado);
  } catch(e) {
    return res.json(e instanceof Divergencia?{resultado:'divergencia',motivo:e.message}:{resultado:'repetir',motivo:'Falha temporária ao consultar ou confirmar operação'});
  }
};
