# Vitrine B2B – Será Cacau

Vitrine de atacado publicada na Vercel (projeto `sera-cacau-b2b-preview`).

- **Publicação automática:** toda alteração salva na branch `main` publica sozinha na Vercel.
- **Senhas e chaves:** ficam só nas variáveis de ambiente da Vercel. Nunca coloque segredos neste repositório.
- **Produtos da vitrine:** lista em `lib/mapa.json`; quais aparecem para compra é definido pela variável `B2B_CHECKOUT_ITENS` na Vercel.
- **Estoque:** consultado em tempo real na Shopify e na Yampi B2B.

Detalhes técnicos em `LEIA-ME.md`.
