'use strict';
const {randomUUID} = require('node:crypto');
const mapa = require('./mapa.json');
const porSku = new Map(Object.values(mapa).map(v => [String(v.varianteYampi), v]));
class Divergencia extends Error {}
const revisao = mensagem => { throw new Divergencia(mensagem); };

function linhasPedido(pedido) {
  const linhas = pedido.items?.data ?? pedido.items;
  if (!Array.isArray(linhas) || !linhas.length) revisao('Pedido sem itens identificáveis.');
  const quantidades = {};
  for (const linha of linhas) {
    const v = porSku.get(String(linha.sku_id));
    if (!v || String(linha.product_id) !== v.produtoYampi || linha.item_sku !== v.sku ||
        !Number.isSafeInteger(linha.quantity) || linha.quantity < 1 || linha.bundle_id) revisao('Conferir variante, kit ou quantidade do pedido.');
    quantidades[v.varianteShopify] = (quantidades[v.varianteShopify] || 0) + linha.quantity;
  }
  return Object.fromEntries(Object.entries(quantidades).sort(([a],[b])=>a.localeCompare(b)));
}

function acao(estado, status) {
  if (['cancelled','canceled'].includes(status)) {
    if (estado === 'expedido') revisao('Cancelamento após expedição. Conferir retorno físico.');
    return estado === 'reservado' ? 'liberar' : 'cancelado';
  }
  if (['refunded','partially_refunded','chargeback','refused'].includes(status)) revisao('Conferir pagamento, cancelamento e retorno físico.');
  if (estado === 'cancelado') revisao('Pedido cancelado voltou a um estado comercial ativo.');
  if (['shipped','delivered'].includes(status)) {
    if (estado === 'expedido') return 'igual';
    return estado === 'reservado' ? 'expedir' : 'reservar';
  }
  if (!['waiting_payment','authorized','paid','handling','invoiced'].includes(status)) revisao('Status Yampi requer conferência: ' + String(status).slice(0,40));
  if (estado === 'expedido') revisao('Pedido expedido voltou a uma etapa anterior.');
  return estado === 'reservado' ? 'igual' : 'reservar';
}

function movimento(tipo, quantidades, variantes, local, documento) {
  const chave = randomUUID();
  const expedicao = tipo === 'expedir';
  const changes = Object.entries(quantidades).map(([id, quantidade]) => {
    const variante = variantes.find(v => v?.id === id);
    const cadastro = Object.values(mapa).find(v => v.varianteShopify === id);
    if (!cadastro || variante?.sku !== cadastro.sku || !variante?.inventoryItem?.tracked || variante.requiresComponents) revisao('SKU, componentes ou rastreamento divergentes.');
    const item = variante.inventoryItem;
    const q = Object.fromEntries((item.inventoryLevel?.quantities || []).map(x=>[x.name,x.quantity]));
    if (!Number.isInteger(q.available) || !Number.isInteger(q.reserved)) revisao('Local sem saldo rastreável.');
    const origem = tipo === 'reservar' ? 'available' : 'reserved';
    if (q[origem] < quantidade) revisao('Saldo insuficiente. Equipe deve tratar com o cliente.');
    if (expedicao) return {inventoryItemId:item.id,locationId:local,delta:-quantidade,changeFromQuantity:q.reserved,ledgerDocumentUri:documento};
    const destino = origem === 'available' ? 'reserved' : 'available';
    const lado = nome => ({locationId:local,name:nome,changeFromQuantity:q[nome],ledgerDocumentUri:nome === 'reserved' ? documento : null});
    return {inventoryItemId:item.id,quantity:quantidade,from:lado(origem),to:lado(destino)};
  });
  const input = {reason:'correction',referenceDocumentUri:documento,changes};
  if (expedicao) input.name='reserved';
  return {tipo,chave,input,quantidades,criado:Date.now()};
}
module.exports={Divergencia,linhasPedido,acao,movimento};
