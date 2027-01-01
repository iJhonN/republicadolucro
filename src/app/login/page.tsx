"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import RulesModal from "@/components/RulesModal";
import {
  BookOpen,
  Landmark,
  Loader2,
  LogIn,
  Sparkles,
  UserPlus,
} from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);

    try {
      const supabase = createClient();

      if (mode === "signup") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              display_name: displayName.trim() || email.split("@")[0],
            },
          },
        });

        if (signUpError) throw signUpError;

        if (data.session) {
          router.push("/lobby");
          router.refresh();
        } else {
          setInfo(
            "Conta criada! Se a confirmação por e-mail estiver ativa no Supabase, verifique sua caixa de entrada (ou desative em Auth → Providers → Email para testar mais rápido)."
          );
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
        router.push("/lobby");
        router.refresh();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao autenticar. Tente novamente."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        {/* Marca */}
        <div className="text-center space-y-3">
          <div className="relative inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/25 to-amber-500/20 border border-amber-400/30 text-amber-300 shadow-xl shadow-emerald-500/15">
            <Landmark className="h-8 w-8" />
          </div>
          <div className="space-y-1">
            <h1 className="text-3xl font-black tracking-tight bg-gradient-to-r from-white via-emerald-100 to-amber-200 bg-clip-text text-transparent">
              República do Lucro
            </h1>
            <p className="text-sm text-slate-400">
              Economia, política e trapaça para grupos de 2 a 5 amigos.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-slate-300">
            <span className="rounded-full border border-white/10 bg-slate-900/80 px-2.5 py-0.5">
              🗺️ 40 casas • 5 bairros
            </span>
            <span className="rounded-full border border-white/10 bg-slate-900/80 px-2.5 py-0.5">
              🏆 Vença por Legado
            </span>
            <span className="rounded-full border border-white/10 bg-slate-900/80 px-2.5 py-0.5">
              ⚡ Casual ou Ao Vivo
            </span>
          </div>
        </div>

        {/* Cartão de Login */}
        <div className="rounded-3xl border border-white/10 bg-slate-900/75 backdrop-blur-xl p-6 shadow-2xl shadow-black/60 space-y-5">
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-950/90 p-1.5 border border-white/5">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
                setInfo(null);
              }}
              className={`rounded-xl py-2 text-sm font-bold transition cursor-pointer ${
                mode === "login"
                  ? "bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-md shadow-emerald-600/25"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
                setInfo(null);
              }}
              className={`rounded-xl py-2 text-sm font-bold transition cursor-pointer ${
                mode === "signup"
                  ? "bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-md shadow-emerald-600/25"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Criar conta
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Nome do cidadão
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ex: Dr. Silva"
                  className="w-full rounded-xl border border-white/10 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none transition"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                E-mail
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@exemplo.com"
                className="w-full rounded-xl border border-white/10 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none transition"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Senha
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="w-full rounded-xl border border-white/10 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none transition"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
                {error}
              </div>
            )}

            {info && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
                {info}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 active:translate-y-0.5 disabled:opacity-50 py-3 text-sm font-extrabold text-white shadow-lg shadow-emerald-600/25 border-b-2 border-emerald-800 transition cursor-pointer"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : mode === "login" ? (
                <LogIn className="h-4 w-4" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              {mode === "login" ? "Entrar na República" : "Criar minha conta"}
            </button>
          </form>

          <div className="pt-2 border-t border-white/10 flex justify-center">
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 hover:text-amber-200 transition cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Como funciona? Ler Regras & Dicas
              <Sparkles className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </main>
  );
}
