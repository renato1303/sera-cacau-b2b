'use strict';
let cache;
async function tokenShopify(env) {
  if (env.SHOPIFY_ADMIN_ACCESS_TOKEN) return env.SHOPIFY_ADMIN_ACCESS_TOKEN;
  if (!env.SHOPIFY_CLIENT_ID || !env.SHOPIFY_CLIENT_SECRET || !/^[a-z0-9-]+\.myshopify\.com$/i.test(env.SHOPIFY_SHOP_DOMAIN || '')) throw Error('shopify_configuration');
  if (cache?.shop === env.SHOPIFY_SHOP_DOMAIN && cache.until > Date.now()) return cache.token;
  const res = await fetch('https://' + env.SHOPIFY_SHOP_DOMAIN + '/admin/oauth/access_token', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(6500),
    body:new URLSearchParams({grant_type:'client_credentials', client_id:env.SHOPIFY_CLIENT_ID, client_secret:env.SHOPIFY_CLIENT_SECRET})
  });
  if (!res.ok) throw Error('shopify_auth');
  const data = await res.json();
  if (!data.access_token || !(data.expires_in > 0)) throw Error('shopify_auth');
  cache = {shop:env.SHOPIFY_SHOP_DOMAIN,token:data.access_token,until:Date.now() + (data.expires_in - 90)*1000};
  return cache.token;
}
module.exports = {tokenShopify};
