# Será Cacau B2B na Vercel

## Publicar um Preview

1. Extraia o ZIP da vitrine. No projeto Vercel existente, use a pasta que contém `index.html`, `api/` e `lib/` como raiz. Use o preset **Other**, Node.js 22 ou superior, sem comando de build. Preserve as imagens, as fontes e as funções.
2. Para publicar pelo Git, envie os arquivos em uma branch de Preview. Pela CLI, execute `vercel link`, selecione o projeto existente e rode `vercel` nessa pasta. A primeira publicação já serve para conferir a interface e obter o endereço HTTPS.
3. Cadastre as variáveis abaixo no ambiente **Preview**. Marque as credenciais como **Sensitive**. Faça novo deploy após alterar valores. O catálogo consulta as APIs no servidor. Na falta de configuração, os produtos aparecem indisponíveis.
4. Envie à equipe a URL exata de Preview. Para webhooks, a rota precisa estar acessível à Yampi. Se o projeto usar Deployment Protection, valide o acesso externo antes de cadastrar o webhook. A função de webhook valida a assinatura da Yampi.
5. Valide o SKU piloto, o preço e o saldo antes de liberar o seu ID em `B2B_CHECKOUT_ITENS`. A compra mínima original é R$ 750 em produtos. Uma publicação em produção depende do teste de compra e estoque combinado com a loja.

## Variáveis

| Nome | Finalidade e valor |
| --- | --- |
| SHOPIFY_SHOP_DOMAIN | 47c06b-49.myshopify.com |
| SHOPIFY_LOCATION_ID | gid://shopify/Location/94267834713, SERA CACAU LTDA |
| SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET | App privado Será Cacau B2B Estoque. Usar o par do app instalado na própria loja. O servidor obtém e renova o token de curta duração. |
| SHOPIFY_ADMIN_ACCESS_TOKEN | Alternativa para um token administrativo válido. Omitir quando usar client credentials. |
| YAMPI_ALIAS | sera-cacau-b2b |
| YAMPI_USER_TOKEN, YAMPI_USER_SECRET_KEY | Credencial da conta B2B. Inserir diretamente no ambiente protegido. |
| YAMPI_MERCHANT_ID | 1550911, confirmado pela consulta autenticada da Yampi B2B. |
| YAMPI_CHECKOUT_ORIGIN | https://sera-cacau-b2b.pay.yampi.com.br, confirmado no link de compra emitido para o SKU piloto. |
| B2B_CHECKOUT_ITENS | IDs internos separados por vírgula. Deixar vazio inicialmente. Para piloto das Gotas 210 g usar gotas-210g somente após liberação. |
| YAMPI_WEBHOOK_SECRET | Segredo próprio do webhook de pedidos B2B. |
| N8N_EVENT_URL | https://serabots-n8n.lxaaj4.easypanel.host/webhook/sera-cacau-b2b-eventos-v1 |
| N8N_EVENT_SECRET | Valor aleatório do cabeçalho X-Evento-Interno. Deve coincidir com a credencial Header Auth do workflow de recepção. |
| B2B_WORKER_SECRET | Outro valor aleatório para o cabeçalho X-B2B-Worker da chamada do n8n ao processamento. |
| B2B_MOVIMENTAR_ESTOQUE | Começar com nao. O valor sim permite escritas reais na Shopify. Ativar somente para o teste combinado. |
| B2B_STOCK_TEST_SECRET | Opcional, exclusivo da função histórica estoque-teste. Essa função original usa SHOPIFY_ADMIN_ACCESS_TOKEN. |

O arquivo `lib/mapa.json` contém os dez vínculos por SKU. Ao trocar uma variante, confira os IDs das duas lojas e o código físico. O servidor compara os IDs e SKUs a cada consulta, usa o menor saldo vendável confirmado e rejeita alterações de preço antes de montar o link. O preço final e as regras de frete, pagamento, desconto e mínimo precisam ser conferidos no próprio checkout, inclusive quando o cliente alterar um link de compra.

O processador usa a Shopify como estoque físico. Cancelamento anterior à expedição libera a reserva. Pagamento não repete a reserva. Expedição consome a reserva. Reembolso, divergência de kit, disputa por saldo e situação de expedição ambígua vão para revisão da equipe. O pacote não estorna pagamentos. O checkout é assíncrono com relação ao webhook e a consulta do carrinho não constitui uma reserva.

Consulte a documentação oficial. [Checkout com vários produtos](https://help.yampi.com.br/pt-BR/articles/6067074-como-gerar-um-link-de-compra-para-varios-produtos), [webhooks da Yampi](https://docs.yampi.com.br/api-reference/introduction-webhook), [idempotência da Shopify](https://shopify.dev/docs/api/usage/idempotent-requests), [credenciais de cliente da Shopify](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant), [variáveis da Vercel](https://vercel.com/docs/environment-variables).
