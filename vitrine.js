'use strict';

const products = [
  { id: 'gotas-105g', name: 'Gotas de Será Cacau', weight: '105 g', cents: null, available: 0,
    image: 'img/gotas-105g-frente.jpg', description: 'Cacau 100% puro e orgânico em gotas. Prático para preparar bebidas quentes e usar em receitas.' },
  { id: 'gotas-210g', name: 'Gotas de Será Cacau', weight: '210 g', cents: null, available: 0,
    image: 'img/gotas-de-sera-cacau-210g.jpg', description: 'Gotas de cacau puro para preparar na xícara ou acrescentar às suas receitas.' },
  { id: 'nibs-75g', name: 'Nibs de Será Cacau', weight: '75 g', cents: null, available: 0,
    image: 'img/nibs-sera-cacau-75g.jpg', description: 'Pedaços de grãos de cacau com sabor intenso e textura crocante.' },
  { id: 'barra-200g', name: 'Barra de Será Cacau', weight: '200 g', cents: null, available: 0,
    image: 'img/barra-sera-cacau-200g.jpg', description: 'Cacau 100% puro e orgânico em barra. Sabor intenso para degustar ou usar em preparos.' },
  { id: 'barra-450g', name: 'Barra de Será Cacau', weight: '450 g', cents: null, available: 0,
    image: 'img/barra-sera-cacau-450g.jpg', description: 'Barra de cacau puro em formato maior, para degustar e usar na cozinha.' },
  { id: 'gotas-1kg', name: 'Gotas de Será Cacau', weight: '1 kg', cents: null, available: 0,
    image: 'img/gotas-sera-cacau-1kg.jpg', description: 'Formato de 1 kg para quem usa cacau em gotas no preparo de bebidas e receitas.' },
  { id: 'disco-36g', name: 'Disco de Será Cacau', weight: '36 g', cents: null, available: 0,
    image: 'img/disco-sera-cacau-36g.jpg', description: 'Cacau em disco para experimentar o sabor intenso em um formato compacto.' },
  { id: 'cha-75g', name: 'Chá de Casca de Cacau', weight: '75 g', cents: null, available: 0,
    image: 'img/cha-casca-de-cacau-75g.jpg', description: 'Casca de cacau para preparar uma infusão aromática.' },
  { id: 'nibs-250g', name: 'Nibs de Será Cacau', weight: '250 g', cents: null, available: 0,
    image: 'img/nibs-sera-cacau-250g.jpg', description: 'Nibs crocantes em um pacote de 250 g para finalizar bebidas, frutas e receitas.' },
  { id: 'kit-inicio', name: 'Kit Início Será', weight: 'Gotas 105 g e xícara', cents: null, available: 0,
    image: 'img/kit-inicio-gotas-105g-xicara.jpg', description: 'Gotas de cacau e uma xícara para começar o ritual Será.' }
];
let catalogReady = false;
let checkingOut = false;
let notice = '';
const minimum = 75000;
const storageKey = 'sera-cacau-atacado-cart-v1';
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const money = cents => brl.format(cents / 100);

function cartTotal(items) {
  return products.reduce((total, product) => total + product.cents * (items[product.id] || 0), 0);
}

function displayPrice(product) {
  return product.cents == null ? 'Preço indisponível' : money(product.cents);
}

async function loadCatalog() {
  try {
    const response = await fetch('/api/comercio', {cache: 'no-store'});
    if (!response.ok) throw new Error();
    const data = await response.json();
    for (const product of products) {
      const entry = data.items.find(item => item.id === product.id);
      product.cents = Number.isSafeInteger(entry?.cents) && entry.cents > 0 ? entry.cents : null;
      product.available = product.cents && Number.isSafeInteger(entry.available) ? entry.available : 0;
    }
    catalogReady = true;
  } catch {
    catalogReady = false;
    for (const product of products) { product.available = 0; product.cents = null; }
    notice = 'Preços e estoque indisponíveis. Tente atualizar o catálogo.';
  }
  render();
}

async function checkout() {
  if (checkingOut) return;
  checkingOut = true;
  notice = '';
  render();
  try {
    const items = products.filter(p => cart[p.id]).map(p => ({id:p.id, quantity:cart[p.id], cents:p.cents}));
    const response = await fetch('/api/comercio', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({items})});
    const data = await response.json();
    if (!response.ok) {
      notice = data.error || 'Não foi possível finalizar a compra.';
      await loadCatalog();
      return;
    }
    location.assign(data.url);
  } catch {
    notice = 'Não foi possível abrir o checkout. Tente novamente.';
  } finally {
    checkingOut = false;
    render();
  }
}

function restoreCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return Object.fromEntries(products.flatMap(({ id }) => {
      const quantity = saved?.[id];
      return Number.isInteger(quantity) && quantity > 0 && quantity <= 999 ? [[id, quantity]] : [];
    }));
  } catch {
    return {};
  }
}

let cart = restoreCart();
const page = document.querySelector('#page');
const status = document.querySelector('#status');
const cartLink = document.querySelector('#cart-link');

function setQuantity(id, quantity) {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 999) return false;
  if (quantity === 0) delete cart[id];
  else cart[id] = quantity;
  try { localStorage.setItem(storageKey, JSON.stringify(cart)); } catch { /* Carrinho segue disponível na sessão. */ }
  return true;
}

function productCards(items) {
  return `<div class="grid">${items.map(product => `
      <article class="card">
        <a class="card-media" href="#produto/${product.id}"><span class="badge">Atacado</span><img src="${product.image}" loading="lazy" alt="${product.name}, ${product.weight}"></a>
        <div class="card-body">
          <h3><a href="#produto/${product.id}">${product.name}</a></h3>
          <p class="muted">${product.weight}</p>
          ${reviewBadge(product)}
          <p class="price">${displayPrice(product)} <small class="muted">/ un.</small></p>
          <a class="button outline" href="#produto/${product.id}">Detalhes do produto</a>
          <button class="button" type="button" data-add="${product.id}" ${product.available > 0 ? '' : 'disabled'}>${product.available > 0 ? 'Comprar agora' : 'Indisponível'}</button>
        </div>
      </article>`).join('')}</div>`;
}

function escapeReview(value) {
  return String(value).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
}

function reviewBadge(product) {
  const reviews = productReviews[product.id];
  if (!reviews) return '';
  const average = reviews.average.toLocaleString('pt-BR', {minimumFractionDigits: 1});
  return `<a class="review-badge" href="#avaliacoes/${product.id}" aria-label="${average} de 5 estrelas. ${reviews.total} avaliações de clientes"><span aria-hidden="true">★</span> ${average} <span class="rating-count">(${reviews.total} avaliações)</span></a>`;
}

function reviewsSection(product, homeSelection = false) {
  const reviews = productReviews[product.id];
  if (!reviews?.items.length) return '';
  const items = reviews.items;
  const average = reviews.average.toLocaleString('pt-BR', {minimumFractionDigits: 1});
  return `<section class="wrap reviews" id="avaliacoes-${product.id}">
    <div class="eyebrow">Quem já experimentou</div>
    <h2>Avaliações de clientes</h2>
    <p class="review-context">${escapeReview(product.name)} · ${escapeReview(product.weight)} <span class="review-score">★ ${average}/5 · ${reviews.total} ${reviews.total === 1 ? 'avaliação' : 'avaliações'}</span></p>
    <div class="review-grid" id="review-list-${product.id}">${items.map((review, index) => `
      <figure class="review-card"${index >= 3 ? ' hidden' : ''}>
        <div class="review-stars" role="img" aria-label="${review.stars} de 5 estrelas"><span aria-hidden="true">${'★'.repeat(review.stars)}<span class="empty-star">${'☆'.repeat(5-review.stars)}</span></span></div>
        ${review.title ? `<strong>${escapeReview(review.title)}</strong>` : ''}<blockquote>${escapeReview(review.text)}</blockquote>
        <figcaption>${escapeReview(review.author)}</figcaption>
      </figure>`).join('')}</div>
    <p class="review-progress" aria-live="polite">Mostrando <span>${Math.min(3, items.length)}</span> de ${items.length} avaliações</p>
    ${items.length > 3 ? `<button class="button review-more" type="button" data-more-reviews="${product.id}" aria-controls="review-list-${product.id}">Ver mais avaliações ↓</button>` : ''}
  </section>`;
}

function origin() {
  return `<section class="dark" id="origem"><div class="wrap split story">
    <img src="img/origem.jpg" alt="Paisagem da região de origem do cacau Será" loading="lazy">
    <div><div class="eyebrow">Origem e compromisso</div><h2>Mais do que um produto. Uma história que chega até o seu negócio.</h2>
    <p>Da Mata Atlântica da Bahia, a Será leva ao seu negócio cacau cultivado em Cabruca, num sistema que mantém o cacaueiro sob a sombra de árvores nativas.</p>
    <ul class="traits"><li>Cacau brasileiro</li><li>Cultivo orgânico</li><li>Da árvore à barra</li></ul></div>
  </div></section>`;
}

function questions() {
  return `<section class="wrap faq" id="duvidas">
    <div class="eyebrow">Perguntas frequentes</div><h2>Quer saber mais?</h2>
    <details><summary>Qual é o pedido mínimo?</summary><p>R$ 750 em produtos. Você pode combinar itens e quantidades do catálogo.</p></details>
    <details><summary>Como funciona o frete?</summary><p>O frete é cobrado à parte e calculado na finalização, conforme o endereço de entrega.</p></details>
    <details><summary>Preciso ter conta para ver os preços?</summary><p>Os valores de atacado estão na vitrine. Escolha seus produtos e preencha seus dados na finalização da compra.</p></details>
    <details><summary>Como posso usar o cacau no meu negócio?</summary><p>As gotas podem ser usadas em bebidas quentes e geladas. Barras e nibs também funcionam em receitas e finalizações.</p></details>
  </section>`;
}

function applications() {
  return `<section class="wrap">
    <div class="eyebrow">Da bebida à receita</div><h2>Um produto, diferentes oportunidades para o seu negócio.</h2>
    <div class="applications">
      <article><img src="img/cafeteria.jpg" alt="Interior de uma cafeteria" loading="lazy"><div><h3>Cafeterias</h3><p>Cacau quente, gelado e bebidas autorais.</p></div></article>
      <article><img src="img/emporio.jpg" alt="Prateleiras de um empório" loading="lazy"><div><h3>Empórios</h3><p>Gotas, barras e kits para ampliar a seleção.</p></div></article>
      <article><img src="img/hotel.jpg" alt="Área externa de um hotel" loading="lazy"><div><h3>Hotéis e pousadas</h3><p>Cacau para o café da manhã e para receber hóspedes.</p></div></article>
      <article><img src="img/restaurante.jpg" alt="Salão de um restaurante" loading="lazy"><div><h3>Restaurantes e confeitarias</h3><p>Sabor intenso em sobremesas e finalizações.</p></div></article>
    </div>
  </section>`;
}

function home() {
  const featured = products.find(product => product.id === 'gotas-105g');
  return `${productHighlight(featured)}
  <section class="wrap"><div class="eyebrow">Linha Será Cacau</div><h2>Complete seu pedido</h2>${productCards(products.filter(product => product.id !== featured.id).slice(0,4))}
    <p class="all-products"><a class="button outline" href="#catalogo">Ver catálogo completo</a></p>
  </section>${reviewsSection(featured, true)}${applications()}${origin()}${questions()}`;
}

function catalog() {
  return `<section class="wrap catalog"><div class="eyebrow">Será Cacau para empresas</div>
    <h1>Catálogo de atacado</h1><p class="catalog-intro">Explore a linha Será e combine os produtos para montar seu pedido.</p>
    ${productCards(products)}
  </section>`;
}

function productHighlight(product, showBack = false) {
  const featured = product.id === 'gotas-105g';
  return `<section class="product-highlight"><div class="wrap">
    ${showBack ? '<a class="back" href="#catalogo">← Voltar ao catálogo</a>' : ''}
    <article class="highlight-grid">
      <div class="highlight-copy">
        <div class="eyebrow">${product.name} · ${product.weight}</div>
        <h1>${featured ? 'Seu ritual de cacau puro.' : product.name}</h1>
        ${reviewBadge(product)}
        <p>${featured ? 'Cacau orgânico em gotas. Simples de preparar, intenso no sabor.' : product.description}</p>
      </div>
      <img class="highlight-image${featured ? ' front-jar' : ''}" src="${product.image}" alt="${product.name}, ${product.weight}" fetchpriority="high">
      <div class="highlight-order">
        <div class="price">${displayPrice(product)} <small>/ un.</small></div>
        <p>Preço de atacado por embalagem. Frete calculado na compra.</p>
        <form class="purchase" data-product="${product.id}">
          <label>Quantidade <input name="quantity" type="number" min="1" max="999" step="1" value="1" required></label>
          <button class="button" type="submit" ${product.available > 0 ? '' : 'disabled'}>${product.available > 0 ? 'Comprar agora' : 'Indisponível'}</button>
          <div role="alert" class="muted"></div>
        </form>
        <p class="minimum-note">Pedido mínimo de R$ 750. Combine os produtos do catálogo.</p>
      </div>
    </article>
  </div></section>`;
}

function productPage(product) {
  return `${productHighlight(product, true)}
  <section class="wrap"><div class="eyebrow">Linha Será Cacau</div><h2>Complete seu pedido</h2>${productCards(products.filter(item => item.id !== product.id).slice(0,4))}</section>
  <section class="wrap split story"><img src="img/bebida.jpg" alt="Preparo com cacau Será" loading="lazy"><div>
  <div class="eyebrow">Para o seu negócio</div><h2>${product.name} · ${product.weight}</h2>
  <p>${product.description}</p><ul class="traits"><li>Preço de atacado</li><li>Combine com outros itens do catálogo</li><li>Frete calculado no checkout</li></ul>
  </div></section>
  ${reviewsSection(product)}${applications()}${origin()}
  ${questions()}`;
}

function cartPage() {
  const chosen = products.filter(product => cart[product.id] > 0);
  const total = cartTotal(cart);
  const remaining = Math.max(0, minimum - total);
  const canBuy = catalogReady && chosen.length && !remaining && chosen.every(p => p.cents && cart[p.id] <= p.available);
  return `<section class="wrap">
    <a class="muted" href="#catalogo">← Continuar comprando</a>
    <h1 class="cart-title">Seu pedido</h1>
    <div class="cart-layout">
      <div>${chosen.length ? chosen.map(product => `
        <article class="cart-row">
          <img src="${product.image}" alt="">
          <div><strong><a href="#produto/${product.id}">${product.name} · ${product.weight}</a></strong>
          <small>${product.cents ? money(product.cents * cart[product.id]) : 'Preço indisponível'}${catalogReady && cart[product.id] > product.available ? ' · Estoque insuficiente' : ''}</small>
          <button class="remove" type="button" data-remove="${product.id}">Remover</button></div>
          <label>Quantidade <input data-quantity="${product.id}" type="number" min="1" max="999" step="1" value="${cart[product.id]}" required></label>
        </article>`).join('') : '<p>Seu carrinho está vazio.</p>'}</div>
      <aside class="summary">
        <h3>Resumo do pedido</h3>
        <p>Subtotal <strong>${money(total)}</strong></p>
        <progress aria-label="Progresso até o pedido mínimo" value="${Math.min(total, minimum)}" max="${minimum}"></progress>
        <p>${remaining ? 'Faltam ' + money(remaining) + ' para o pedido mínimo.' : 'Pedido mínimo atingido.'}</p>
        <p class="muted">Frete calculado à parte.</p>
        <button class="button" type="button" data-checkout ${canBuy && !checkingOut ? '' : 'disabled'}>${checkingOut ? 'Conferindo pedido…' : 'Finalizar pedido'}</button>
        <p role="alert">${escapeReview(notice)}</p>
        ${!catalogReady ? '<button type="button" data-refresh>Atualizar catálogo</button>' : ''}
      </aside>
    </div>
  </section>`;
}

function render() {
  const route = location.hash.slice(1);
  const reviewProduct = products.find(item => route === 'avaliacoes/' + item.id);
  const product = reviewProduct || products.find(item => route === 'produto/' + item.id);
  page.innerHTML = product ? productPage(product) : route === 'carrinho' ? cartPage() : route === 'catalogo' ? catalog() : home();
  cartLink.textContent = 'Carrinho (' + Object.values(cart).reduce((sum, qty) => sum + qty, 0) + ')';
  if (reviewProduct) document.getElementById('avaliacoes-' + reviewProduct.id)?.scrollIntoView();
  else if (route === 'origem' || route === 'duvidas') document.getElementById(route)?.scrollIntoView();
  else window.scrollTo(0, 0);
}

page.addEventListener('submit', event => {
  const form = event.target;
  const product = products.find(item => item.id === form.dataset.product);
  if (!product) return;
  event.preventDefault();
  const quantity = Number(new FormData(form).get('quantity'));
  if (quantity + (cart[product.id] || 0) > product.available) {
    form.querySelector('[role=alert]').textContent = 'A quantidade supera o estoque disponível.';
    return;
  }
  if (quantity < 1 || !setQuantity(product.id, (cart[product.id] || 0) + quantity)) {
    form.querySelector('[role=alert]').textContent = 'Escolha uma quantidade válida, até 999 unidades no carrinho.';
    return;
  }
  status.textContent = product.name + ' adicionado ao carrinho.';
  location.hash = 'carrinho';
});

page.addEventListener('change', event => {
  const input = event.target;
  const id = input.dataset.quantity;
  if (!products.some(product => product.id === id)) return;
  if (!input.checkValidity()) {
    input.value = cart[id];
    return;
  }
  if (setQuantity(id, input.valueAsNumber)) {
    render();
    page.querySelector('[data-quantity="' + id + '"]')?.focus();
  }
});

page.addEventListener('click', event => {
  if (event.target.closest('[data-checkout]')) { checkout(); return; }
  if (event.target.closest('[data-refresh]')) { notice = ''; loadCatalog(); return; }
  const more = event.target.closest('[data-more-reviews]');
  if (more) {
    const section = more.closest('.reviews');
    const hidden = Array.from(section.querySelectorAll('.review-card[hidden]'));
    hidden.slice(0, 3).forEach(card => { card.hidden = false; });
    const remaining = section.querySelectorAll('.review-card[hidden]').length;
    section.querySelector('.review-progress span').textContent = section.querySelectorAll('.review-card').length - remaining;
    if (!remaining) more.hidden = true;
    hidden[0]?.setAttribute('tabindex', '-1');
    hidden[0]?.focus({preventScroll: true});
    return;
  }
  const add = event.target.closest('[data-add]');
  if (add && products.some(product => product.id === add.dataset.add)) {
    const id = add.dataset.add;
    if ((cart[id] || 0) >= products.find(p => p.id === id).available) { status.textContent = 'Estoque insuficiente.'; return; }
    if (setQuantity(id, (cart[id] || 0) + 1)) location.hash = 'carrinho';
    else status.textContent = 'Limite de 999 unidades por produto atingido.';
    return;
  }
  const button = event.target.closest('[data-remove]');
  if (button && products.some(product => product.id === button.dataset.remove)) {
    setQuantity(button.dataset.remove, 0);
    status.textContent = 'Produto removido.';
    render();
    cartLink.focus();
  }
});

window.addEventListener('hashchange', render);
render();

loadCatalog();
