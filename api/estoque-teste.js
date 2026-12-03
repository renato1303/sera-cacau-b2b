const { createHash, timingSafeEqual } = require('node:crypto');

const sku = 'BR-DRP-CAB-100-0105-V1';
const query = `query Stock($filter: String!, $locationId: ID!) {
  productVariants(first: 2, query: $filter) {
    pageInfo { hasNextPage }
    nodes {
      sku
      inventoryItem {
        tracked
        inventoryLevel(locationId: $locationId) {
          location { id name }
          quantities(names: ["available"]) { name quantity }
        }
      }
    }
  }
}`;

function matchesSecret(header, secret) {
  const digest = value => createHash('sha256').update(value).digest();
  return typeof header === 'string' &&
    timingSafeEqual(digest(header), digest('Bearer ' + secret));
}

module.exports = async function stockTest(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'method_not_allowed' });
  }
  const secret = process.env.B2B_STOCK_TEST_SECRET;
  if (!secret || secret.length < 32 || !matchesSecret(req.headers.authorization, secret)) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  const shop = process.env.SHOPIFY_SHOP_DOMAIN;
  const token = process.env.SHOPIFY_ADMIN_ACCESS_TOKEN;
  const location = process.env.SHOPIFY_LOCATION_ID;
  if (!shop || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(shop) ||
      !token || !/^gid:\/\/shopify\/Location\/[1-9][0-9]*$/.test(location || '')) {
    return res.status(503).json({ error: 'invalid_server_configuration' });
  }
  try {
    const response = await fetch('https://' + shop + '/admin/api/2026-10/graphql.json', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
      body: JSON.stringify({ query, variables: { filter: 'sku:"' + sku + '"', locationId: location } }),
    });
    if (!response.ok) return res.status(502).json({ error: 'shopify_http_error', upstreamStatus: response.status });
    const result = await response.json();
    const variants = result.data?.productVariants;
    if (result.errors?.length || !Array.isArray(variants?.nodes)) {
      return res.status(502).json({ error: 'shopify_query_error' });
    }
    const exact = variants.nodes.filter(variant => variant.sku === sku);
    if (variants.pageInfo.hasNextPage || exact.length > 1) {
      return res.status(409).json({ error: 'ambiguous_sku' });
    }
    if (!exact.length) return res.status(404).json({ error: 'sku_not_found' });
    const item = exact[0].inventoryItem;
    const level = item?.inventoryLevel;
    const available = level?.quantities.find(entry => entry.name === 'available')?.quantity;
    if (!item?.tracked || level?.location?.id !== location || !Number.isInteger(available)) {
      return res.status(409).json({ error: 'inventory_not_available_for_location' });
    }
    return res.status(200).json({ sku, location: level.location, available });
  } catch {
    return res.status(502).json({ error: 'shopify_unreachable' });
  }
};
