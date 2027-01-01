<div align="center">

# 🏛️ República do Lucro

**Jogo 2D casual de economia, política e trapaça para grupos fechados de 2 a 5 amigos.**

[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Realtime-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![PWA](https://img.shields.io/badge/PWA-Instalável-F59E0B?style=for-the-badge)](https://web.dev/progressive-web-apps/)

</div>

---

## 🎯 Sobre o jogo

Você começa como um cidadão com pouco dinheiro (**R$ 15.000**). Ao longo da temporada, pode se tornar empresário, prefeito, juiz, fiscal, jornalista ou chefe de um esquema.

Vence quem acumular mais **Legado** ao fim da temporada:

$$\text{Legado} = \text{Patrimônio} + \text{Reputação} + \text{Influência}$$

Assim, enriquecer no esquema funciona — mas gera pistas e risco —, enquanto jogar limpo e investir na cidade também leva à vitória.

---

## ✨ O que já está pronto

- 🔐 **Autenticação e Salas Privadas (2 a 5 amigos):** login com Supabase Auth, criação de salas com código de convite de 6 letras, duração configurável da temporada e **Modo Noite de Jogo** (rolagens ilimitadas ao vivo) ou **Modo Casual** (1 rolagem a cada 3h, acumulando até 5).
- 🗺️ **Tabuleiro 2D interativo (40 casas em 5 bairros):** *Periferia*, *Centro*, *Porto*, *Orla* e *Distrito do Poder*, além de casas especiais (*Prefeitura*, *Tribunal*, *Delegacia*, *Cadeia*, *Cartório*, *Banco*, *Casa de Leilões*, *Jornal*, *Bolsa*, *Impostos* e *Sorte/Azar*).
- 🎲 **Lógica 100% autoritativa no servidor (Postgres RPC):** dados `2d6`, salários, compras, evoluções (`Terreno → Casa → Prédio → Comércio → Arranha-céu`), aluguéis com bônus de monopólio (+50%), conservação/reforma e resgate bancário (sem eliminação) rodam diretamente no banco com **Row Level Security (RLS)** em todas as tabelas.
- ⚡ **Tempo Real (Supabase Realtime):** movimentos no tabuleiro, imóveis, ranking de Legado, Jornal da República e Chat da sala atualizam ao vivo para todos os jogadores.
- 📖 **Manual Integrado & Guia Explicativo por Casa:** modal de Regras & Dicas + painel que explica em tempo real o que é cada espaço onde você cai e qual a melhor ação para quem nunca jogou.
- 📱 **PWA Instalável & Otimizado para Celular Deitado (Landscape):** instalável no Android e iOS, zoom travado para evitar bugs de toque e layout lado a lado no modo paisagem.

---

## 🏗️ Arquitetura

```mermaid
flowchart LR
  J[Jogadores Web / PWA] --> V[Next.js 16 na Vercel]
  V -->|Auth & RPC| R[Funções Postgres Security Definer]
  R --> B[(Supabase Postgres + RLS)]
  B -->|Realtime| J
```

---

## 🚀 Como rodar localmente

### 1. Clonar e instalar dependências

```bash
git clone https://github.com/iJhonN/republicadolucro.git
cd republicadolucro
npm install
```

### 2. Configurar o banco de dados no Supabase

1. Crie um projeto gratuito em [supabase.com](https://supabase.com/).
2. Abra o **SQL Editor**, cole todo o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e clique em **Run**.
3. *(Opcional para testes mais rápidos)* Em **Authentication → Providers → Email**, desative **Confirm email**.

### 3. Configurar variáveis de ambiente

Copie `.env.local.example` para `.env.local` e preencha com os dados de **Project Settings → API** do Supabase:

```env
NEXT_PUBLIC_SUPABASE_URL=https://SEU-PROJETO.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sua-chave-anon-publica
```

### 4. Iniciar o servidor de desenvolvimento

```bash
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000) no navegador.

---

## 🗺️ Roadmap de construção

- [x] **Fase 1 — Base:** login, salas privadas com código de convite e Realtime.
- [x] **Fase 2 — Jogo mínimo:** tabuleiro 2D de 40 casas, dado no servidor, compra, evolução, conservação, aluguel, ranking de Legado, Jornal, Chat e PWA.
- [x] **Fase 3 — Mercado:** leilões (Inglês, Holandês, Lance Fechado), empréstimos bancários (8%), hipoteca e contratos entre jogadores (formais e "de boca").
- [x] **Fase 4 — Tempo longo:** cron diário (`pg_cron`), inflação dinâmica, imposto progressivo/antimonopólio, resumo "Enquanto você estava fora", procurador e encerramento/reinício de temporada.
- [x] **Fase 5 — Política:** eleições para Prefeito, Juiz e Fiscal-Delegado, impeachment, alíquotas de impostos, Cofre Público e licitações de obras com propostas secretas e Construtora NPC.
- [x] **Fase 6 — Crime:** corrupção (sonegação, suborno, desvio de verba), dinheiro sujo, lavagem por empresa de fachada, pistas ocultas, Delegacia, Tribunal e Cadeia (fiança, delação premiada e fuga).
- [x] **Fase 7 — Extras:** Bolsa de Valores (IPO e ações), Jornal escrito por jogadores (com fake news sujeita a processo), Chat privado, Eventos globais da cidade, profissões iniciais e conquistas.

---

## ☁️ Deploy na Vercel

1. Importe este repositório na [Vercel](https://vercel.com/).
2. Adicione as variáveis `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Faça o deploy — com HTTPS ativo na Vercel, o botão **Instalar App (PWA)** funcionará automaticamente no celular dos seus amigos!
