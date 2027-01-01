"use client";

import { useState } from "react";
import {
  BookOpen,
  Building2,
  Coins,
  Crown,
  Lightbulb,
  Scale,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

type SectionId = "objetivo" | "tabuleiro" | "economia" | "politica" | "dicas";

const SECTIONS: { id: SectionId; label: string; icon: typeof Trophy }[] = [
  { id: "objetivo", label: "Objetivo", icon: Trophy },
  { id: "tabuleiro", label: "Tabuleiro", icon: Building2 },
  { id: "economia", label: "Economia", icon: Coins },
  { id: "politica", label: "Política", icon: Scale },
  { id: "dicas", label: "Dicas", icon: Lightbulb },
];

export default function RulesModal({ open, onClose }: RulesModalProps) {
  const [section, setSection] = useState<SectionId>("objetivo");

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-white/10 bg-[#0d1424] shadow-2xl shadow-black/60 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-gradient-to-r from-emerald-500/15 via-slate-900 to-amber-500/15">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-300">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">
                Manual da República do Lucro
              </h2>
              <p className="text-xs text-slate-400">
                Regras oficiais, mecânicas e dicas de estratégia
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700 transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Abas */}
        <div className="flex gap-1.5 overflow-x-auto px-4 py-2.5 border-b border-white/10 bg-slate-950/60 shrink-0">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                section === id
                  ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/25"
                  : "bg-slate-900/80 text-slate-400 hover:text-white hover:bg-slate-800"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Conteúdo */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm text-slate-300 leading-relaxed">
          {section === "objetivo" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 to-emerald-500/5 p-4 space-y-2">
                <div className="flex items-center gap-2 text-amber-300 font-bold">
                  <Crown className="h-4 w-4" />
                  Como vencer a temporada
                </div>
                <p className="text-xs sm:text-sm text-slate-200">
                  Vence quem acumular mais{" "}
                  <strong className="text-amber-300">Legado</strong> ao final da
                  temporada:
                </p>
                <div className="rounded-xl bg-slate-950/80 border border-white/10 px-4 py-2.5 text-center font-mono text-xs sm:text-sm text-emerald-300">
                  Legado = Patrimônio + Reputação + Influência
                </div>
                <p className="text-xs text-slate-400">
                  Ficar rico no esquema funciona, mas derruba reputação e gera
                  risco. Jogar limpo e investir na cidade também vence!
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-3.5 space-y-1">
                  <h3 className="font-bold text-white text-xs uppercase tracking-wider">
                    ⏳ Ritmo Casual ou Ao Vivo
                  </h3>
                  <p className="text-xs text-slate-400">
                    No modo <strong>Casual</strong>, você ganha 1 rolagem a cada
                    3 horas (acumulando até 5). Na{" "}
                    <strong className="text-amber-300">Noite de Jogo</strong>,
                    as rolagens ficam ilimitadas para jogar ao vivo com o grupo.
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-3.5 space-y-1">
                  <h3 className="font-bold text-white text-xs uppercase tracking-wider">
                    🛟 Sem Eliminação
                  </h3>
                  <p className="text-xs text-slate-400">
                    Ninguém fica de fora da temporada: se você zerar o caixa ao
                    pagar um aluguel pesado, o Banco concede um resgate
                    emergencial de <strong>R$ 2.500</strong> (com perda de 5 de
                    reputação).
                  </p>
                </div>
              </div>
            </div>
          )}

          {section === "tabuleiro" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4 space-y-2.5">
                <h3 className="font-bold text-white text-sm">
                  🗺️ 40 casas em 5 bairros
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center gap-2 rounded-lg bg-slate-950/70 p-2">
                    <span className="h-3 w-3 rounded-sm bg-amber-600 shrink-0" />
                    <span>
                      <strong className="text-white">Periferia:</strong> barato,
                      retorno rápido
                    </span>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-slate-950/70 p-2">
                    <span className="h-3 w-3 rounded-sm bg-sky-500 shrink-0" />
                    <span>
                      <strong className="text-white">Centro:</strong> fluxo
                      constante
                    </span>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-slate-950/70 p-2">
                    <span className="h-3 w-3 rounded-sm bg-emerald-500 shrink-0" />
                    <span>
                      <strong className="text-white">Porto:</strong> forte em
                      comércio
                    </span>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-slate-950/70 p-2">
                    <span className="h-3 w-3 rounded-sm bg-pink-500 shrink-0" />
                    <span>
                      <strong className="text-white">Orla:</strong> aluguéis
                      altos
                    </span>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-slate-950/70 p-2 sm:col-span-2">
                    <span className="h-3 w-3 rounded-sm bg-violet-500 shrink-0" />
                    <span>
                      <strong className="text-white">Distrito do Poder:</strong>{" "}
                      os imóveis mais valiosos da República
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4 space-y-2">
                <h3 className="font-bold text-white text-sm">
                  🏗️ Evolução e Conservação
                </h3>
                <p className="text-xs text-slate-300">
                  Evolua seus terrenos tocando neles no tabuleiro ou na aba{" "}
                  <strong>Imóveis</strong>:
                </p>
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                  <span className="rounded-lg bg-slate-800 px-2.5 py-1">
                    🌱 Terreno (1x)
                  </span>
                  <span className="text-slate-500">→</span>
                  <span className="rounded-lg bg-slate-800 px-2.5 py-1">
                    🏠 Casa (2.2x)
                  </span>
                  <span className="text-slate-500">→</span>
                  <span className="rounded-lg bg-slate-800 px-2.5 py-1">
                    🏢 Prédio (4x)
                  </span>
                  <span className="text-slate-500">→</span>
                  <span className="rounded-lg bg-slate-800 px-2.5 py-1">
                    🏬 Comércio (6.5x)
                  </span>
                  <span className="text-slate-500">→</span>
                  <span className="rounded-lg bg-amber-500/20 text-amber-200 border border-amber-500/30 px-2.5 py-1">
                    🏙️ Arranha-céu (10x)
                  </span>
                </div>
                <ul className="text-xs text-slate-400 space-y-1 list-disc list-inside pt-1">
                  <li>
                    <strong className="text-emerald-300">
                      Monopólio de bairro (+50%):
                    </strong>{" "}
                    possuir todos os imóveis do mesmo bairro multiplica o
                    aluguel em 1,5x.
                  </li>
                  <li>
                    <strong className="text-sky-300">Conservação:</strong> cada
                    aluguel recebido desgasta 4% do imóvel. Se cair demais, o
                    aluguel diminui — use <strong>Reformar</strong> para voltar
                    a 100%.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {section === "economia" && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4 space-y-2">
                <h3 className="font-bold text-white text-sm">
                  💵 Salário, Impostos e Cofre Público
                </h3>
                <ul className="text-xs text-slate-300 space-y-1.5 list-disc list-inside">
                  <li>
                    Todos começam com <strong>R$ 15.000</strong> em dinheiro
                    limpo.
                  </li>
                  <li>
                    Sempre que completar uma volta passando pela{" "}
                    <strong>Praça da República (casa 0)</strong>, você recebe{" "}
                    <strong className="text-emerald-400">+R$ 2.000</strong> de
                    salário.
                  </li>
                  <li>
                    Impostos pagos no tabuleiro vão direto para o{" "}
                    <strong>Cofre Público</strong>, que financia obras e
                    licitações da cidade.
                  </li>
                  <li>
                    <strong>Dinheiro limpo vs. sujo:</strong> dinheiro sujo não
                    pode ser usado diretamente no Cartório para comprar imóveis
                    sem ser lavado antes.
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 text-xs text-emerald-200">
                <strong>Segurança no servidor:</strong> dados, saldos, compras e
                aluguéis são calculados no banco de dados (Postgres), impedindo
                alterações pelo console do navegador.
              </div>
            </div>
          )}

          {section === "politica" && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4 space-y-2.5">
                <h3 className="font-bold text-white text-sm">
                  🏛️ Cargos Públicos & Esquemas (Próximas Fases)
                </h3>
                <p className="text-xs text-slate-400">
                  O jogo está sendo construído por fases para testar o
                  equilíbrio com seu grupo. Veja o que entra a seguir:
                </p>
                <div className="grid gap-2 text-xs">
                  <div className="rounded-xl bg-slate-950/70 p-2.5 border border-white/5">
                    <strong className="text-amber-300">Prefeito:</strong>{" "}
                    define alíquotas de impostos, abre editais de obras e
                    licitações.
                  </div>
                  <div className="rounded-xl bg-slate-950/70 p-2.5 border border-white/5">
                    <strong className="text-sky-300">Juiz:</strong> julga
                    processos, aplica multas, confisco e cadeia.
                  </div>
                  <div className="rounded-xl bg-slate-950/70 p-2.5 border border-white/5">
                    <strong className="text-emerald-300">
                      Fiscal-Delegado:
                    </strong>{" "}
                    investiga pistas de corrupção, audita obras e faz prisões.
                  </div>
                  <div className="rounded-xl bg-slate-950/70 p-2.5 border border-white/5">
                    <strong className="text-pink-300">Oposição:</strong>{" "}
                    denuncia esquemas, publica matérias no Jornal e pede
                    impeachment.
                  </div>
                </div>
              </div>
            </div>
          )}

          {section === "dicas" && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
                  <Sparkles className="h-4 w-4" />
                  Dicas de Ouro para dominar a República
                </div>
                <ol className="text-xs text-slate-200 space-y-2 list-decimal list-inside">
                  <li>
                    <strong>Compre cedo:</strong> nos primeiros turnos, garantir
                    terrenos na <em>Periferia</em> e no <em>Centro</em> cria
                    renda passiva rápida e soma <strong>+2 de Influência</strong>{" "}
                    por imóvel.
                  </li>
                  <li>
                    <strong>Mire um bairro inteiro:</strong> completar um bairro
                    dá <strong>+50% de aluguel</strong> em todas as propriedades
                    dele.
                  </li>
                  <li>
                    <strong>Evoluir vale ouro:</strong> subir um terreno para{" "}
                    <em>Casa</em> já mais que dobra o aluguel e dá{" "}
                    <strong>+3 de Influência</strong> (aumentando seu Legado).
                  </li>
                  <li>
                    <strong>Olho na conservação:</strong> reformar é bem mais
                    barato do que perder aluguel por imóvel deteriorado.
                  </li>
                  <li>
                    <strong>Use a Noite de Jogo:</strong> quando os amigos
                    estiverem juntos, o anfitrião pode ativar o botão{" "}
                    <em>Noite de Jogo</em> no topo para rolar sem esperar 3h.
                  </li>
                </ol>
              </div>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="px-5 py-3 border-t border-white/10 bg-slate-950/70 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2 text-xs font-bold text-white transition cursor-pointer"
          >
            Entendi, bora jogar!
          </button>
        </div>
      </div>
    </div>
  );
}
