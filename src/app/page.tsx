import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function HomePage() {
  const hasEnv = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  if (!hasEnv) {
    return (
      <main className="min-h-screen flex items-center justify-center p-4">
        <div className="max-w-lg w-full rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-3">
            <span className="text-3xl">🏛️</span>
            <div>
              <h1 className="text-xl font-bold text-white">
                República do Lucro
              </h1>
              <p className="text-sm text-slate-400">
                Configuração inicial do Supabase
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-4 text-sm text-amber-200 space-y-2">
            <p className="font-semibold">Falta configurar o arquivo .env.local</p>
            <p>
              Copie <code className="bg-slate-800 px-1.5 py-0.5 rounded">.env.local.example</code>{" "}
              para <code className="bg-slate-800 px-1.5 py-0.5 rounded">.env.local</code> e
              preencha com a URL e a Anon Key do seu projeto Supabase.
            </p>
          </div>

          <ol className="text-sm text-slate-300 space-y-2 list-decimal list-inside">
            <li>
              No Supabase, abra <strong>SQL Editor</strong> e execute o código de{" "}
              <code className="bg-slate-800 px-1.5 py-0.5 rounded">supabase/schema.sql</code>.
            </li>
            <li>
              Em <strong>Project Settings → API</strong>, copie a{" "}
              <em>Project URL</em> e a chave <em>anon / public</em> para{" "}
              <code className="bg-slate-800 px-1.5 py-0.5 rounded">.env.local</code>.
            </li>
            <li>
              Reinicie o servidor (<code className="bg-slate-800 px-1.5 py-0.5 rounded">npm run dev</code>) e recarregue esta página.
            </li>
          </ol>
        </div>
      </main>
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/lobby");
  }

  redirect("/login");
}
