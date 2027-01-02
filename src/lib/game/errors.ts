/**
 * Extrai a mensagem real de erros do Supabase (PostgrestError, AuthError)
 * ou Error padrão do JavaScript.
 *
 * No @supabase/supabase-js, erros de RPC/PostgREST são objetos simples
 * `{ message, details, hint, code }` e NÃO são `instanceof Error` — sem este
 * helper, a mensagem real do banco era descartada e virava texto genérico.
 */
export function getErrorMessage(err: unknown, fallback: string): string {
  if (!err) return fallback;

  let raw = "";
  if (typeof err === "string") {
    raw = err.trim();
  } else if (err instanceof Error) {
    raw = err.message?.trim() ?? "";
  } else if (typeof err === "object") {
    const obj = err as {
      message?: unknown;
      error_description?: unknown;
      details?: unknown;
      hint?: unknown;
    };
    if (typeof obj.message === "string" && obj.message.trim()) {
      raw = obj.message.trim();
    } else if (
      typeof obj.error_description === "string" &&
      obj.error_description.trim()
    ) {
      raw = obj.error_description.trim();
    } else if (typeof obj.details === "string" && obj.details.trim()) {
      raw = obj.details.trim();
    }
  }

  if (!raw) return fallback;

  // Traduções amigáveis para erros comuns de rede/sessão
  const lower = raw.toLowerCase();
  if (lower.includes("failed to fetch") || lower.includes("networkerror")) {
    return "Sem conexão com o servidor. Verifique sua internet e tente novamente.";
  }
  if (lower.includes("jwt expired") || lower.includes("invalid jwt")) {
    return "Sua sessão expirou. Recarregue a página ou faça login novamente.";
  }
  if (lower.includes("invalid login credentials")) {
    return "E-mail ou senha incorretos.";
  }

  return raw;
}
