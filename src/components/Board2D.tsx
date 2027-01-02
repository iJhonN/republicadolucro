"use client";

import {
  BOARD_TILES,
  DISTRICTS,
  LEVEL_EMOJIS,
  formatMoney,
  getTileGridPosition,
} from "@/lib/game/board";
import type { Loan, Player, Property, RollResult } from "@/lib/game/types";
import { BookOpen, Dices, Gavel, Landmark, Lightbulb, Loader2, Repeat, ShoppingBag, SkipForward } from "lucide-react";

interface Board2DProps {
  players: Player[];
  properties: Property[];
  loans?: Loan[];
  me: Player | undefined;
  selectedTile: number | null;
  onSelectTile: (index: number) => void;
  onRoll: () => void;
  onBuyCurrent: () => void;
  onBuyWithLoan?: () => void;
  onAuctionCurrent: () => void;
  onEndTurn?: () => void;
  autoRoll?: boolean;
  onToggleAutoRoll?: () => void;
  onOpenRules: () => void;
  lastRoll: RollResult | null;
  busyAction: string | null;
  liveMode: boolean;
  currentTurnPlayerId?: string | null;
  awaitingTurnAction?: boolean;
  isHost?: boolean;
  compactMobileLandscape?: boolean;
}

const PIP_POSITIONS: Record<number, number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function DieFace({ value }: { value: number }) {
  const pips = PIP_POSITIONS[value] ?? PIP_POSITIONS[1];
  return (
    <div className="grid grid-cols-3 grid-rows-3 gap-0.5 h-7 w-7 sm:h-10 sm:w-10 rounded-lg sm:rounded-xl bg-gradient-to-br from-white to-slate-200 p-1 sm:p-1.5 shadow-lg shadow-black/40 border border-white/80">
      {Array.from({ length: 9 }).map((_, idx) => (
        <span
          key={idx}
          className={`rounded-full ${
            pips.includes(idx) ? "bg-slate-900" : "bg-transparent"
          }`}
        />
      ))}
    </div>
  );
}

function formatShortPrice(price: number): string {
  if (price >= 1000) {
    const k = price / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `${price}`;
}

export default function Board2D({
  players,
  properties,
  loans = [],
  me,
  selectedTile,
  onSelectTile,
  onRoll,
  onBuyCurrent,
  onBuyWithLoan,
  onAuctionCurrent,
  onEndTurn,
  autoRoll = false,
  onToggleAutoRoll,
  onOpenRules,
  lastRoll,
  busyAction,
  liveMode,
  currentTurnPlayerId,
  awaitingTurnAction = false,
  isHost = false,
  compactMobileLandscape = false,
}: Board2DProps) {
  const propByTile = new Map<number, Property>();
  for (const p of properties) {
    propByTile.set(p.tile_index, p);
  }

  const playerById = new Map<string, Player>();
  for (const pl of players) {
    playerById.set(pl.id, pl);
  }

  const currentTile = me ? BOARD_TILES[me.position] : BOARD_TILES[0];
  const currentProp = me ? propByTile.get(me.position) : undefined;
  const turnPlayer = currentTurnPlayerId
    ? playerById.get(currentTurnPlayerId)
    : players[0];
  const isMyTurn =
    !currentTurnPlayerId || !me || currentTurnPlayerId === me.id;
  const orderedPlayers = [...players]
    .filter((p) => !p.is_bankrupt)
    .sort((a, b) => a.turn_order - b.turn_order);
  const isFreeProperty =
    Boolean(me) &&
    currentTile.kind === "property" &&
    (!currentProp || !currentProp.owner_id);
  const canBuyCurrent =
    isFreeProperty && (me?.balance ?? 0) >= currentTile.price;

  const myProps = me ? properties.filter((p) => p.owner_id === me.id) : [];

  // Crédito bancário disponível (mesma regra do Banco: 50% do patrimônio, mínimo R$ 5.000)
  const loanShortfall = Math.max(0, currentTile.price - (me?.balance ?? 0));
  const myPropsValue = myProps.reduce((sum, pr) => {
    const t = BOARD_TILES[pr.tile_index];
    return sum + Math.round((t?.price ?? 0) * (1 + pr.level * 0.5));
  }, 0);
  const bankNetWorth = Math.max(0, me?.balance ?? 0) + myPropsValue;
  const bankCreditLimit = Math.max(5000, Math.round(bankNetWorth * 0.5));
  const currentBankDebt = me
    ? loans
        .filter(
          (l) =>
            l.borrower_player_id === me.id &&
            !l.lender_player_id &&
            l.remaining > 0
        )
        .reduce((sum, l) => sum + l.remaining, 0)
    : 0;
  const availableBankCredit = Math.max(0, bankCreditLimit - currentBankDebt);
  const canBuyWithLoan =
    isFreeProperty &&
    !canBuyCurrent &&
    loanShortfall > 0 &&
    availableBankCredit >= loanShortfall &&
    Boolean(onBuyWithLoan);
  const lowConditionProp = myProps.find((p) => p.condition < 70);

  let contextualTip =
    "Toque em qualquer casa do tabuleiro para ver detalhes, aluguel ou evoluir seus imóveis.";
  if (canBuyCurrent) {
    contextualTip = `Oportunidade! ${currentTile.name} está livre — comprar rende aluguel e +2 de Influência.`;
  } else if (lowConditionProp) {
    const t = BOARD_TILES[lowConditionProp.tile_index];
    contextualTip = `Atenção: ${t.shortName} está com ${lowConditionProp.condition}% de conservação. Reforme para manter o aluguel alto!`;
  } else if (myProps.length === 0) {
    contextualTip =
      "Dica inicial: compre imóveis cedo na Periferia ou Centro para gerar renda passiva.";
  } else if (myProps.length >= 2) {
    contextualTip =
      "Dica: dominar todos os imóveis do mesmo bairro dá +50% de bônus nos aluguéis!";
  }

  return (
    <div
      className={`w-full max-w-[min(660px,calc(100dvh-115px))] lg:w-full lg:max-w-[min(660px,calc(100dvh-115px))] mx-auto select-none transition-all duration-300 ${
        compactMobileLandscape
          ? "landscape:max-lg:w-[min(calc(100dvh-54px-env(safe-area-inset-top)-env(safe-area-inset-bottom)),42vw)]"
          : "landscape:max-lg:w-[min(calc(100dvh-52px-env(safe-area-inset-top)-env(safe-area-inset-bottom)),78vw)]"
      }`}
    >
      {/* Moldura luxuosa do tabuleiro */}
      <div className="relative aspect-square w-full rounded-[22px] border border-amber-500/25 bg-gradient-to-br from-slate-900 via-[#0a1020] to-slate-950 p-1.5 sm:p-2 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.85)] ring-1 ring-white/5">
        <div className="grid grid-cols-11 grid-rows-11 gap-0.5 sm:gap-1 h-full w-full">
          {BOARD_TILES.map((tile) => {
            const { row, col } = getTileGridPosition(tile.index);
            const prop = propByTile.get(tile.index);
            const owner = prop?.owner_id ? playerById.get(prop.owner_id) : undefined;
            const playersHere = players.filter(
              (p) => p.position === tile.index && !p.is_bankrupt
            );
            const district = tile.district ? DISTRICTS[tile.district] : null;
            const isSelected = selectedTile === tile.index;
            const isMyPos = me?.position === tile.index;
            const isCorner = tile.index % 10 === 0;

            return (
              <button
                key={tile.index}
                type="button"
                onClick={() => onSelectTile(tile.index)}
                style={{
                  gridRow: row,
                  gridColumn: col,
                  ...(district
                    ? {
                        background: `linear-gradient(160deg, ${district.color}d9 0%, ${district.color}88 100%)`,
                        borderColor: isSelected
                          ? "#34d399"
                          : isMyPos
                          ? "#fbbf24"
                          : `${district.color}`,
                      }
                    : {}),
                }}
                className={`group relative flex flex-col items-center justify-between overflow-hidden rounded-[6px] sm:rounded-lg border text-center transition-all cursor-pointer p-0.5 ${
                  isSelected
                    ? "ring-2 ring-emerald-300 z-10 scale-[1.04] shadow-lg"
                    : isMyPos
                    ? "ring-1 ring-amber-300 shadow-md shadow-amber-500/20"
                    : district
                    ? "hover:brightness-110"
                    : isCorner
                    ? "border-amber-500/35 bg-gradient-to-br from-slate-800/95 to-slate-950 hover:border-amber-400/60"
                    : "border-white/[0.1] bg-slate-900/90 hover:border-white/25 hover:bg-slate-800/85"
                }`}
                title={`#${tile.index} ${tile.name}`}
              >
                {/* Faixa superior sutil (apenas para casas especiais sem bairro) */}
                {!district && (
                  <div
                    className={`w-full h-1 sm:h-1.5 shrink-0 rounded-t-[3px] ${
                      isCorner ? "bg-amber-500/45" : "bg-slate-800/70"
                    }`}
                  />
                )}

                {/* Conteúdo central da casa */}
                <div className="flex flex-col items-center justify-center flex-1 min-h-0 leading-none w-full">
                  <span className="text-[11px] sm:text-sm leading-none drop-shadow">
                    {prop?.owner_id ? LEVEL_EMOJIS[prop.level] : tile.emoji}
                  </span>
                  <span
                    className={`hidden sm:block text-[7.5px] font-bold truncate max-w-full px-0.5 mt-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] ${
                      district ? "text-white" : "text-slate-200"
                    }`}
                  >
                    {tile.shortName}
                  </span>
                  {tile.kind === "property" && !owner && (
                    <span className="hidden md:block text-[7px] font-mono font-extrabold text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] leading-none mt-0.5">
                      {formatShortPrice(tile.price)}
                    </span>
                  )}
                </div>

                {/* Barra de cor do proprietário */}
                {owner && (
                  <div
                    className="w-full h-1.5 sm:h-2 rounded-b-[3px] shrink-0 border-t border-white/60"
                    style={{ backgroundColor: owner.avatar_color }}
                  />
                )}

                {/* Peões dos jogadores nesta casa */}
                {playersHere.length > 0 && (
                  <div className="absolute inset-0 flex items-center justify-center flex-wrap gap-0.5 pointer-events-none">
                    {playersHere.map((pl) => {
                      const isMeToken = me && pl.id === me.id;
                      return (
                        <span
                          key={pl.id}
                          className={`flex h-4 w-4 sm:h-5 sm:w-5 items-center justify-center rounded-full border-2 border-white text-[9px] sm:text-[11px] shadow-lg ${
                            isMeToken ? "token-pulse scale-110 z-20" : ""
                          }`}
                          style={{ backgroundColor: pl.avatar_color }}
                        >
                          {pl.avatar_emoji}
                        </span>
                      );
                    })}
                  </div>
                )}
              </button>
            );
          })}

          {/* Praça Central do Tabuleiro (grid 9x9 interno) */}
          <div
            style={{ gridRow: "2 / 11", gridColumn: "2 / 11" }}
            className="relative flex flex-col items-center justify-between overflow-hidden rounded-xl sm:rounded-2xl border border-white/10 bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.16),_rgba(10,16,32,0.96)_65%)] p-2 lg:p-5 text-center"
          >
            {/* Marca d'água sutil */}
            <div className="pointer-events-none absolute -top-12 right-0 h-32 w-32 rounded-full bg-amber-500/10 blur-3xl" />

            {/* Topo do centro */}
            <div className="relative z-10 w-full flex flex-col items-center gap-0.5 sm:gap-1">
              <div className="inline-flex items-center gap-1 rounded-full border border-amber-400/25 bg-amber-500/10 px-2 sm:px-3 py-0.5 text-[9px] sm:text-[11px] uppercase tracking-[0.14em] sm:tracking-[0.18em] text-amber-300 font-extrabold">
                🏛️ República do Lucro
              </div>
              {turnPlayer && (
                <div className="flex items-center justify-center gap-1 flex-wrap">
                  <div
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] sm:text-[11px] font-extrabold border ${
                      isMyTurn && awaitingTurnAction
                        ? "border-amber-400/60 bg-amber-500/20 text-amber-200"
                        : isMyTurn
                        ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                        : "border-white/10 bg-slate-900/90 text-slate-300"
                    }`}
                  >
                    {isMyTurn && awaitingTurnAction
                      ? "⚡ SUA DECISÃO: Comprar, Leiloar ou Passar"
                      : isMyTurn
                      ? "🎲 SUA VEZ DE ROLAR!"
                      : turnPlayer.is_bot
                      ? `🤖 ${turnPlayer.display_name} está jogando...`
                      : awaitingTurnAction
                      ? `⏳ ${turnPlayer.avatar_emoji} ${turnPlayer.display_name} está decidindo...`
                      : `⏳ Vez de ${turnPlayer.avatar_emoji} ${turnPlayer.display_name}`}
                  </div>
                  {!isMyTurn && isHost && players.length > 1 && onEndTurn && (
                    <button
                      type="button"
                      onClick={onEndTurn}
                      disabled={busyAction !== null}
                      title="Anfitrião: pular vez se o jogador estiver ausente"
                      className="inline-flex items-center gap-0.5 rounded-full border border-white/15 bg-slate-900/90 hover:bg-slate-800 px-2 py-0.5 text-[9px] sm:text-[10px] font-bold text-slate-300 hover:text-amber-200 transition cursor-pointer"
                    >
                      <SkipForward className="h-2.5 w-2.5" />
                      Pular
                    </button>
                  )}
                </div>
              )}
              {orderedPlayers.length > 1 && (
                <div className="hidden sm:flex items-center justify-center flex-wrap gap-1 text-[9px] text-slate-400">
                  {orderedPlayers.map((pl, idx) => (
                    <span
                      key={pl.id}
                      className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 ${
                        pl.id === turnPlayer?.id
                          ? "bg-emerald-500/20 text-emerald-200 font-bold ring-1 ring-emerald-400/40"
                          : "bg-slate-900/70"
                      }`}
                    >
                      {idx + 1}º {pl.avatar_emoji}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Resultado da última rolagem ou Boas-vindas */}
            <div className="relative z-10 w-full max-w-xs space-y-1.5 sm:space-y-2">
              {lastRoll ? (
                <div className="rounded-xl sm:rounded-2xl border border-white/10 bg-slate-950/80 backdrop-blur p-2 sm:p-3 space-y-1 sm:space-y-2 shadow-inner">
                  <div className="flex items-center justify-center gap-1.5 sm:gap-2.5">
                    <DieFace value={lastRoll.die1} />
                    <span className="text-slate-500 font-bold text-xs sm:text-sm">+</span>
                    <DieFace value={lastRoll.die2} />
                    <span className="rounded-md sm:rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-1.5 sm:px-2 py-0.5 sm:py-1 font-mono text-[11px] sm:text-xs font-extrabold text-emerald-300">
                      = {lastRoll.total}
                    </span>
                  </div>
                  <p className="text-[10px] sm:text-xs text-slate-200 leading-snug line-clamp-2">
                    {lastRoll.message}
                  </p>
                  {lastRoll.passed_start && (
                    <p className="text-[9px] sm:text-[10px] font-bold text-emerald-400">
                      ✨ +R$ 2.000 de salário!
                    </p>
                  )}
                </div>
              ) : (
                <div className="rounded-xl sm:rounded-2xl border border-white/10 bg-slate-950/60 p-2 sm:p-3 space-y-0.5 sm:space-y-1.5">
                  <p className="text-[11px] sm:text-xs font-bold text-white">
                    Pronto para jogar?
                  </p>
                  <p className="text-[10px] sm:text-[11px] text-slate-400 leading-snug">
                    Role os dados e veja abaixo o guia de cada casa onde cair.
                  </p>
                </div>
              )}

              {/* Dica contextual (apenas em telas altas/desktop; no celular deitado fica no painel lateral para não cortar o botão Rolar Dados!) */}
              <div className="hidden lg:flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/[0.07] px-3 py-2 text-left">
                <Lightbulb className="h-3.5 w-3.5 text-amber-300 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-100/90 leading-snug">
                  {contextualTip}
                </p>
              </div>
            </div>

            {/* Botões de ação principais */}
            <div className="relative z-10 w-full max-w-xs space-y-1.5 sm:space-y-2">
              {isFreeProperty && isMyTurn && (
                <div className="flex gap-1.5">
                  {canBuyCurrent && (
                    <button
                      type="button"
                      onClick={onBuyCurrent}
                      disabled={busyAction !== null}
                      className="flex-1 flex items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 active:translate-y-0.5 disabled:opacity-50 py-1.5 sm:py-2 px-2 text-[10px] sm:text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-500/25 transition cursor-pointer"
                    >
                      {busyAction === "buy" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ShoppingBag className="h-3.5 w-3.5" />
                      )}
                      <span className="truncate">
                        Comprar ({formatMoney(currentTile.price)})
                      </span>
                    </button>
                  )}
                  {canBuyWithLoan && onBuyWithLoan && (
                    <button
                      type="button"
                      onClick={onBuyWithLoan}
                      disabled={busyAction !== null}
                      title={`Pede ${formatMoney(loanShortfall)} emprestado no Banco (8% juros) e compra ${currentTile.name} agora!`}
                      className="flex-1 flex items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-400 hover:to-indigo-400 active:translate-y-0.5 disabled:opacity-50 py-1.5 sm:py-2 px-2 text-[10px] sm:text-xs font-extrabold text-white shadow-lg shadow-sky-500/25 transition cursor-pointer"
                    >
                      {busyAction === "buy-loan" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Landmark className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span className="truncate">
                        Empréstimo + Comprar ({formatMoney(loanShortfall)})
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onAuctionCurrent}
                    disabled={busyAction !== null}
                    title="Mandar este terreno livre para leilão (todos podem dar lance!)"
                    className="flex items-center justify-center gap-1 rounded-xl border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-50 py-1.5 sm:py-2 px-2.5 text-[10px] sm:text-xs font-extrabold text-amber-200 transition cursor-pointer shrink-0"
                  >
                    {busyAction === "auction-current" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Gavel className="h-3.5 w-3.5" />
                    )}
                    <span>Leiloar</span>
                  </button>
                </div>
              )}

              <div className="flex gap-1.5 sm:gap-2">
                {isMyTurn && awaitingTurnAction && onEndTurn ? (
                  <button
                    type="button"
                    onClick={onEndTurn}
                    disabled={busyAction !== null}
                    className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-slate-700 to-slate-800 hover:from-slate-600 hover:to-slate-700 active:translate-y-0.5 disabled:opacity-40 py-2 sm:py-3 px-3 text-[11px] sm:text-sm font-extrabold text-white shadow-lg border border-white/15 transition cursor-pointer"
                  >
                    {busyAction === "end-turn" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <SkipForward className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    )}
                    <span className="truncate">Passar a vez</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onRoll}
                    disabled={
                      busyAction !== null ||
                      !isMyTurn ||
                      awaitingTurnAction ||
                      (!liveMode && (me?.rolls_available ?? 0) <= 0)
                    }
                    className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 active:translate-y-0.5 disabled:opacity-40 py-2 sm:py-3 px-3 text-[11px] sm:text-sm font-extrabold text-white shadow-lg shadow-emerald-600/30 border-b-2 border-emerald-800 transition cursor-pointer"
                  >
                    {busyAction === "roll" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Dices className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    )}
                    <span className="truncate">
                      {!isMyTurn && turnPlayer
                        ? turnPlayer.is_bot
                          ? `🤖 ${turnPlayer.display_name} jogando...`
                          : awaitingTurnAction
                          ? `${turnPlayer.display_name} decidindo...`
                          : `Vez de ${turnPlayer.display_name}`
                        : liveMode
                        ? "Rolar Dados"
                        : `Rolar (${me?.rolls_available ?? 0}/5)`}
                    </span>
                  </button>
                )}

                {onToggleAutoRoll && (
                  <button
                    type="button"
                    onClick={onToggleAutoRoll}
                    title={
                      autoRoll
                        ? "Auto-rolar ATIVO (clique para desligar)"
                        : "Jogar dado automaticamente na sua vez"
                    }
                    className={`flex items-center justify-center gap-1 rounded-xl border px-2 sm:px-2.5 text-[10px] sm:text-xs font-extrabold transition cursor-pointer shrink-0 ${
                      autoRoll
                        ? "border-emerald-400 bg-emerald-500/25 text-emerald-200 shadow-md shadow-emerald-500/20"
                        : "border-white/10 bg-slate-900/90 hover:bg-slate-800 text-slate-300"
                    }`}
                  >
                    <Repeat
                      className={`h-3.5 w-3.5 ${autoRoll ? "animate-spin" : ""}`}
                    />
                    <span className="hidden sm:inline">
                      {autoRoll ? "Auto ON" : "Auto"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onOpenRules}
                  title="Ver Regras e Dicas"
                  className="flex items-center justify-center rounded-xl border border-white/10 bg-slate-900/90 hover:bg-slate-800 px-2.5 sm:px-3 text-xs font-semibold text-amber-300 transition cursor-pointer"
                >
                  <BookOpen className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Legenda dos 5 bairros em pílulas (oculta em celular deitado muito baixo para priorizar o tabuleiro) */}
      <div className="mt-2.5 flex landscape:hidden lg:landscape:flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
        {Object.entries(DISTRICTS).map(([id, d]) => (
          <span
            key={id}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-slate-900/70 px-2.5 py-0.5 text-slate-300"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: d.color }}
            />
            {d.name}
          </span>
        ))}
      </div>
    </div>
  );
}
