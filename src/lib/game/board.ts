import type { DistrictId, Player, Property, TileConfig } from "./types";

export const PLAYER_EMOJIS = [
  "🎩",
  "🦁",
  "🦊",
  "🦉",
  "🦅",
  "🦈",
  "🐉",
  "👑",
  "💎",
  "🚀",
  "🎯",
  "🤖",
] as const;

export const DISTRICTS: Record<
  DistrictId,
  { name: string; color: string; bgClass: string; borderClass: string }
> = {
  periferia: {
    name: "Periferia",
    color: "#d97706",
    bgClass: "bg-amber-600",
    borderClass: "border-amber-500",
  },
  centro: {
    name: "Centro",
    color: "#0ea5e9",
    bgClass: "bg-sky-500",
    borderClass: "border-sky-400",
  },
  porto: {
    name: "Porto",
    color: "#10b981",
    bgClass: "bg-emerald-500",
    borderClass: "border-emerald-400",
  },
  orla: {
    name: "Orla",
    color: "#ec4899",
    bgClass: "bg-pink-500",
    borderClass: "border-pink-400",
  },
  distrito_poder: {
    name: "Distrito do Poder",
    color: "#8b5cf6",
    bgClass: "bg-violet-500",
    borderClass: "border-violet-400",
  },
};

export const LEVEL_NAMES = [
  "Terreno",
  "Casa",
  "Prédio",
  "Comércio",
  "Arranha-céu",
] as const;

export const LEVEL_EMOJIS = ["🌱", "🏠", "🏢", "🏬", "🏙️"] as const;

export const BOARD_TILES: TileConfig[] = [
  // PERIFERIA (0..7)
  { index: 0, name: "Praça da República (Início)", shortName: "Início", kind: "start", district: null, price: 0, baseRent: 0, emoji: "🏁" },
  { index: 1, name: "Vila Esperança", shortName: "Vila Esp.", kind: "property", district: "periferia", price: 1200, baseRent: 140, emoji: "🏘️" },
  { index: 2, name: "Jornal Popular", shortName: "Jornal", kind: "news", district: null, price: 0, baseRent: 0, emoji: "📰" },
  { index: 3, name: "Beco do Comércio", shortName: "Beco Com.", kind: "property", district: "periferia", price: 1400, baseRent: 160, emoji: "🏪" },
  { index: 4, name: "Imposto Predial", shortName: "Imposto", kind: "tax", district: null, price: 0, baseRent: 600, emoji: "💸" },
  { index: 5, name: "Estação Periferia", shortName: "Estação", kind: "property", district: "periferia", price: 1800, baseRent: 220, emoji: "🚉" },
  { index: 6, name: "Largo da Feira", shortName: "Feira", kind: "property", district: "periferia", price: 1600, baseRent: 190, emoji: "🧺" },
  { index: 7, name: "Sorte ou Azar", shortName: "Sorte", kind: "chance", district: null, price: 0, baseRent: 0, emoji: "🎲" },

  // CENTRO (8..15)
  { index: 8, name: "Delegacia Central", shortName: "Delegacia", kind: "police", district: null, price: 0, baseRent: 0, emoji: "🚓" },
  { index: 9, name: "Rua Direita", shortName: "R. Direita", kind: "property", district: "centro", price: 2400, baseRent: 280, emoji: "🏙️" },
  { index: 10, name: "Cadeia Municipal", shortName: "Cadeia", kind: "jail", district: null, price: 0, baseRent: 0, emoji: "⛓️" },
  { index: 11, name: "Galeria do Relógio", shortName: "Galeria", kind: "property", district: "centro", price: 2600, baseRent: 310, emoji: "🕰️" },
  { index: 12, name: "Cartório Central", shortName: "Cartório", kind: "notary", district: null, price: 0, baseRent: 0, emoji: "📜" },
  { index: 13, name: "Av. dos Bancários", shortName: "Bancários", kind: "property", district: "centro", price: 2900, baseRent: 350, emoji: "🏦" },
  { index: 14, name: "Banco da República", shortName: "Banco", kind: "bank", district: null, price: 0, baseRent: 0, emoji: "💰" },
  { index: 15, name: "Praça do Mercado", shortName: "Mercado", kind: "property", district: "centro", price: 3100, baseRent: 380, emoji: "🛒" },

  // PORTO (16..23)
  { index: 16, name: "Cais Antigo", shortName: "Cais", kind: "property", district: "porto", price: 3600, baseRent: 440, emoji: "⚓" },
  { index: 17, name: "Sorte ou Azar", shortName: "Sorte", kind: "chance", district: null, price: 0, baseRent: 0, emoji: "🎲" },
  { index: 18, name: "Armazém Alfandegário", shortName: "Armazém", kind: "property", district: "porto", price: 3900, baseRent: 480, emoji: "📦" },
  { index: 19, name: "Casa de Leilões", shortName: "Leilões", kind: "auction", district: null, price: 0, baseRent: 0, emoji: "🔨" },
  { index: 20, name: "Prefeitura Municipal", shortName: "Prefeitura", kind: "city_hall", district: null, price: 0, baseRent: 0, emoji: "🏛️" },
  { index: 21, name: "Terminal de Contêineres", shortName: "Terminal", kind: "property", district: "porto", price: 4200, baseRent: 520, emoji: "🚢" },
  { index: 22, name: "Jornal da Cidade", shortName: "Jornal", kind: "news", district: null, price: 0, baseRent: 0, emoji: "📰" },
  { index: 23, name: "Doca Sul", shortName: "Doca Sul", kind: "property", district: "porto", price: 4500, baseRent: 560, emoji: "🏗️" },

  // ORLA (24..31)
  { index: 24, name: "Calçadão das Palmeiras", shortName: "Palmeiras", kind: "property", district: "orla", price: 5200, baseRent: 650, emoji: "🌴" },
  { index: 25, name: "Bolsa de Valores", shortName: "Bolsa", kind: "exchange", district: null, price: 0, baseRent: 0, emoji: "📈" },
  { index: 26, name: "Marina do Sol", shortName: "Marina", kind: "property", district: "orla", price: 5600, baseRent: 700, emoji: "⛵" },
  { index: 27, name: "Mirante Atlântico", shortName: "Mirante", kind: "property", district: "orla", price: 6000, baseRent: 760, emoji: "🌊" },
  { index: 28, name: "Sorte ou Azar", shortName: "Sorte", kind: "chance", district: null, price: 0, baseRent: 0, emoji: "🎲" },
  { index: 29, name: "Hotel Beira-Mar", shortName: "Hotel", kind: "property", district: "orla", price: 6400, baseRent: 820, emoji: "🏨" },
  { index: 30, name: "Tribunal de Contas", shortName: "Tribunal", kind: "court", district: null, price: 0, baseRent: 0, emoji: "⚖️" },
  { index: 31, name: "Píer Imperial", shortName: "Píer", kind: "property", district: "orla", price: 6800, baseRent: 880, emoji: "🎡" },

  // DISTRITO DO PODER (32..39)
  { index: 32, name: "Alameda dos Ministérios", shortName: "Ministérios", kind: "property", district: "distrito_poder", price: 7800, baseRent: 1020, emoji: "🏛️" },
  { index: 33, name: "Sorte ou Azar", shortName: "Sorte", kind: "chance", district: null, price: 0, baseRent: 0, emoji: "🎲" },
  { index: 34, name: "Edifício das Embaixadas", shortName: "Embaixadas", kind: "property", district: "distrito_poder", price: 8400, baseRent: 1120, emoji: "🌐" },
  { index: 35, name: "Imposto sobre Grandes Fortunas", shortName: "IGF", kind: "tax", district: null, price: 0, baseRent: 1400, emoji: "💸" },
  { index: 36, name: "Torre do Tesouro", shortName: "Tesouro", kind: "property", district: "distrito_poder", price: 9200, baseRent: 1250, emoji: "🏦" },
  { index: 37, name: "Palácio das Licitações", shortName: "Licitações", kind: "city_hall", district: null, price: 0, baseRent: 0, emoji: "📋" },
  { index: 38, name: "Cobertura Presidencial", shortName: "Cobertura", kind: "property", district: "distrito_poder", price: 10500, baseRent: 1480, emoji: "👑" },
  { index: 39, name: "Praça dos Três Poderes", shortName: "3 Poderes", kind: "property", district: "distrito_poder", price: 12000, baseRent: 1750, emoji: "⭐" },
];

/**
 * Converte o índice da casa (0..39) para coordenadas (row, col) 1-indexed em um grid 11x11.
 * 0 fica no canto inferior direito (11,11), seguindo no sentido horário:
 * - 0..10: linha inferior, da direita para a esquerda
 * - 10..20: coluna esquerda, de baixo para cima
 * - 20..30: linha superior, da esquerda para a direita
 * - 30..39: coluna direita, de cima para baixo
 */
export function getTileGridPosition(index: number): { row: number; col: number } {
  if (index <= 10) return { row: 11, col: 11 - index };
  if (index <= 20) return { row: 11 - (index - 10), col: 1 };
  if (index <= 30) return { row: 1, col: 1 + (index - 20) };
  return { row: 1 + (index - 30), col: 11 };
}

export function getUpgradeCost(tileIndex: number, currentLevel: number): number {
  const tile = BOARD_TILES[tileIndex];
  if (!tile || tile.kind !== "property") return 0;
  return Math.round(tile.price * (0.55 + currentLevel * 0.25));
}

export function getMaintenanceCost(tileIndex: number, condition: number): number {
  const tile = BOARD_TILES[tileIndex];
  if (!tile || condition >= 100) return 0;
  return Math.max(100, Math.round(tile.price * ((100 - condition) / 100) * 0.2));
}

export function computeNetWorth(player: Player, properties: Property[]): number {
  const ownedValue = properties
    .filter((p) => p.owner_id === player.id)
    .reduce((acc, p) => {
      const tile = BOARD_TILES[p.tile_index];
      if (!tile) return acc;
      return acc + Math.round(tile.price * (1 + p.level * 0.5));
    }, 0);

  return player.balance + ownedValue;
}

/**
 * Legado = patrimônio (em pontos) + reputação + influência
 */
export function computeLegacy(player: Player, properties: Property[]): number {
  const netWorth = computeNetWorth(player, properties);
  return Math.round(netWorth / 200) + player.reputation * 2 + player.influence * 3;
}

export function formatMoney(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(value);
}

export interface TileGuide {
  roleTitle: string;
  whatIsIt: string;
  whatToDo: string;
  proTip: string;
}

const DISTRICT_STRATEGY: Record<DistrictId, string> = {
  periferia:
    "Bairro barato com retorno rápido — ótimo para começar a receber aluguel já nos primeiros turnos.",
  centro:
    "Coração comercial da cidade, com alto fluxo de jogadores e equilíbrio entre preço e aluguel.",
  porto:
    "Zona logística forte: excelente para multiplicar renda quando evoluída para Comércio.",
  orla:
    "Bairro nobre com aluguéis pesados — ótimo para pressionar o caixa dos rivais.",
  distrito_poder:
    "O metro quadrado mais caro da República. Exige caixa forte, mas um único aluguel pode virar o jogo!",
};

export function getTileGuide(
  tile: TileConfig,
  property: Property | undefined,
  owner: Player | undefined,
  me: Player | undefined,
  allProperties: Property[]
): TileGuide {
  if (tile.kind === "property") {
    const districtName = tile.district ? DISTRICTS[tile.district].name : "Cidade";
    const strategy = tile.district ? DISTRICT_STRATEGY[tile.district] : "";

    if (!property || !owner) {
      const canAfford = (me?.balance ?? 0) >= tile.price;
      const isStandingHere = me?.position === tile.index;
      return {
        roleTitle: `Imóvel livre • ${districtName}`,
        whatIsIt: `Este terreno ainda não tem dono e custa ${formatMoney(tile.price)} (aluguel inicial de ${formatMoney(tile.baseRent)}).`,
        whatToDo: isStandingHere
          ? canAfford
            ? "Você está aqui e tem saldo limpo! Clique em Comprar para começar a cobrar aluguel de quem cair nesta casa e ganhar +2 de Influência."
            : `Você precisa de ${formatMoney(tile.price)} em dinheiro limpo para comprar. Continue girando o tabuleiro para juntar salário e aluguéis.`
          : "Quando cair nesta casa com dinheiro limpo suficiente, você poderá comprá-la no Cartório.",
        proTip: `${strategy} Se dominar todo o bairro ${districtName}, o aluguel ganha +50% de bônus!`,
      };
    }

    if (me && owner.id === me.id) {
      const upCost = getUpgradeCost(tile.index, property.level);
      const maintCost = getMaintenanceCost(tile.index, property.condition);
      const districtTiles = BOARD_TILES.filter((t) => t.district === tile.district);
      const ownedInDistrict = allProperties.filter(
        (p) =>
          p.owner_id === me.id &&
          BOARD_TILES[p.tile_index]?.district === tile.district
      ).length;

      return {
        roleTitle: `Seu imóvel • ${LEVEL_NAMES[property.level]}`,
        whatIsIt: `Você é dono deste espaço no bairro ${districtName} (${ownedInDistrict}/${districtTiles.length} do bairro). Conservação atual: ${property.condition}%.`,
        whatToDo:
          property.condition < 75
            ? `A conservação caiu para ${property.condition}% e está reduzindo seu aluguel. Clique em Reformar (${formatMoney(maintCost)}) para voltar a 100%.`
            : property.level < 4
            ? `Você pode evoluir para ${LEVEL_NAMES[property.level + 1]} por ${formatMoney(upCost)} — isso multiplica o aluguel e dá +3 de Influência!`
            : "Parabéns! Este imóvel já é um Arranha-céu (aluguel 10x). Mantenha a conservação alta!",
        proTip:
          ownedInDistrict >= districtTiles.length
            ? `Você domina todo o bairro ${districtName}! Seus aluguéis aqui já têm +50% de bônus.`
            : `Faltam ${districtTiles.length - ownedInDistrict} imóvel(is) para completar o bairro ${districtName} e ativar +50% de aluguel.`,
      };
    }

    return {
      roleTitle: `Imóvel de ${owner.display_name} • ${LEVEL_NAMES[property.level]}`,
      whatIsIt: `Propriedade privada no bairro ${districtName}. Quem cai aqui paga aluguel automático para ${owner.display_name}.`,
      whatToDo:
        me?.position === tile.index
          ? "O aluguel já foi descontado automaticamente ao cair aqui. Role novamente quando puder para sair da área rival."
          : "Evite acumular dívidas ao passar por bairros dominados por rivais — invista nos seus próprios terrenos para compensar.",
      proTip:
        "Quanto maior o nível da construção do rival, mais pesado o aluguel. Fique de olho no Ranking de Legado!",
    };
  }

  switch (tile.kind) {
    case "start":
      return {
        roleTitle: "Ponto de Partida",
        whatIsIt:
          "Marco zero da República. Toda vez que você completa uma volta no tabuleiro e passa por aqui, recebe salário.",
        whatToDo:
          "Aproveite o bônus de +R$ 2.000 em dinheiro limpo para comprar um novo terreno ou evoluir um imóvel seu.",
        proTip:
          "O salário cai automaticamente mesmo que você passe direto sem parar exatamente nesta casa.",
      };

    case "police":
      return {
        roleTitle: "Sede do Fiscal-Delegado",
        whatIsIt:
          "É a Delegacia Central da cidade, onde investigações de corrupção, auditorias e pistas ocultas são apuradas.",
        whatToDo:
          "Por enquanto você está apenas de passagem — não perde dinheiro nem turnos. Use a visita para acompanhar o Jornal e ver quem está enriquecendo rápido demais!",
        proTip:
          "Na fase de Política & Crime, o Fiscal-Delegado poderá investigar pistas aqui, pedir prisões ou até engavetar casos por propina.",
      };

    case "jail":
      return {
        roleTitle: "Presídio da República",
        whatIsIt:
          "Para onde vão os jogadores condenados pelo Tribunal por crimes descobertos.",
        whatToDo:
          "Cair aqui rolando os dados é só uma visita — você não fica preso! Siga sua próxima jogada normalmente.",
        proTip:
          "Quem realmente vai preso fica sem rolar dados por um período e recebe só metade dos aluguéis (podendo pagar fiança, fazer delação ou tentar fugir).",
      };

    case "notary":
      return {
        roleTitle: "Registro Oficial de Imóveis",
        whatIsIt:
          "O Cartório Central valida escrituras de compra, evolução e contratos formais entre jogadores.",
        whatToDo:
          "Nenhuma taxa é cobrada ao parar aqui. Aproveite para abrir a aba Imóveis e ver quais terrenos seus já podem subir de nível!",
        proTip:
          "Regra de ouro: o Cartório só aceita dinheiro limpo. Dinheiro sujo de esquemas precisa ser lavado antes de virar imóvel.",
      };

    case "bank":
      return {
        roleTitle: "Instituição Financeira Central",
        whatIsIt:
          "O Banco da República paga salários, garante o resgate emergencial (sem eliminação) e administrará empréstimos e hipotecas.",
        whatToDo:
          "Confira seu saldo no topo da tela. Se estiver com caixa sobrando, investir em evoluções costuma render mais do que dinheiro parado.",
        proTip:
          "Se um dia seu saldo zerar num aluguel, o Banco te socorre com R$ 2.500 (com pequena perda de reputação) para você continuar no jogo.",
      };

    case "city_hall":
      return {
        roleTitle: "Sede do Governo & Obras",
        whatIsIt:
          "Aqui o Prefeito administra o Cofre Público, define alíquotas de impostos e lança editais de licitação para obras da cidade.",
        whatToDo:
          "Observe o valor do Cofre Público no topo da tela — todos os impostos pagos no tabuleiro vão para lá!",
        proTip:
          "Obras como Asfalto, Hospital, Escola, Porto e Estádio valorizam a cidade inteira (e rendem muito para quem vence a licitação).",
      };

    case "court":
      return {
        roleTitle: "Justiça da República",
        whatIsIt:
          "No Tribunal de Contas o Juiz julga processos de corrupção, aplica multas, confisco de bens e perda de cargo.",
        whatToDo:
          "Você está em situação regular! Nenhuma penalidade ao passar aqui. Continue acumulando reputação e patrimônio.",
        proTip:
          "Ninguém pode julgar em causa própria — quando o Juiz é réu, um NPC imparcial assume a sentença.",
      };

    case "auction":
      return {
        roleTitle: "Pregão de Bens e Imóveis",
        whatIsIt:
          "Espaço dedicado a leilões de terrenos disputados e bens confiscados pela Justiça (Inglês, Holandês e Lance Fechado).",
        whatToDo:
          "Sem leilão aberto agora — guarde uma reserva em dinheiro limpo para dar lances quando imóveis valiosos forem a pregão.",
        proTip:
          "Nos leilões ingleses, um lance no último minuto estende o prazo em 60 segundos para evitar roubos no segundo final.",
      };

    case "news":
      return {
        roleTitle: "Imprensa da Cidade",
        whatIsIt:
          "O Jornal registra automaticamente compras, obras, aluguéis e escândalos — e serve de palco para a oposição.",
        whatToDo:
          "Abra a aba Jornal para ver o resumo 'enquanto você estava fora' e acompanhar os últimos passos dos seus amigos.",
        proTip:
          "Manchetes mexem diretamente com a Reputação, que conta pontos importantes no seu Legado final!",
      };

    case "exchange":
      return {
        roleTitle: "Mercado Financeiro",
        whatIsIt:
          "Na Bolsa de Valores os jogadores poderão abrir empresas, vender ações e lucrar com dividendos (ou informação privilegiada).",
        whatToDo:
          "Casa neutra nesta fase — aproveite para checar o Ranking de Legado e planejar qual bairro atacar a seguir.",
        proTip:
          "Diversificar renda entre imóveis e mercado protege você contra eventos econômicos e inflação.",
      };

    case "tax":
      return {
        roleTitle: "Arrecadação Municipal",
        whatIsIt: `Casa de imposto obrigatório (${formatMoney(tile.baseRent)}). Diferente de outros jogos, o dinheiro NÃO desaparece: vai para o Cofre Público!`,
        whatToDo:
          "O imposto já é recolhido automaticamente ao cair aqui. Fique atento ao Cofre Público no topo da tela.",
        proTip:
          "Quanto mais cheio o Cofre Público, maiores serão as obras e licitações que a Prefeitura poderá financiar.",
      };

    case "chance":
    default:
      return {
        roleTitle: "Evento Imprevisível",
        whatIsIt:
          "A cidade sempre surpreende: pode render dividendos inesperados ou trazer despesas emergenciais.",
        whatToDo:
          "O resultado do evento já foi aplicado ao seu saldo automaticamente. Confira o detalhe no cartão da rolagem ou no Jornal.",
        proTip:
          "Manter pelo menos R$ 1.500 em caixa ajuda a absorver azares e impostos sem precisar de resgate bancário.",
      };
  }
}

