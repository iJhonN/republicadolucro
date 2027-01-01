"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [isStandalone, setIsStandalone] = useState(true);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    // Registra Service Worker para habilitar instalação PWA
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Ignora silenciosamente se bloqueado em modo privado
      });
    }

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true;
    setIsStandalone(standalone);

    // Tenta travar orientação horizontal quando aberto como app instalado (Android/Chrome)
    if (standalone && "orientation" in screen) {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      orientation.lock?.("landscape").catch(() => {
        // iOS e alguns navegadores ignoram lock sem fullscreen
      });
    }

    // Bloqueia pinch-zoom no Safari iOS (gesturestart)
    function preventGesture(e: Event) {
      e.preventDefault();
    }
    document.addEventListener("gesturestart", preventGesture);

    const ua = window.navigator.userAgent.toLowerCase();
    const iosDevice = /iphone|ipad|ipod/.test(ua);
    setIsIos(iosDevice);

    function handleBeforeInstall(e: Event) {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      document.removeEventListener("gesturestart", preventGesture);
    };
  }, []);

  if (isStandalone) return null;

  async function handleInstallClick() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setDeferredPrompt(null);
      }
      return;
    }
    if (isIos) {
      setShowIosGuide(true);
    }
  }

  // Só mostra o botão se o navegador suportar install prompt ou for iOS Safari
  if (!deferredPrompt && !isIos) return null;

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 transition cursor-pointer"
        title="Instalar República do Lucro na tela inicial"
      >
        <Download className="h-3.5 w-3.5" />
        <span>Instalar App</span>
      </button>

      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#0d1424] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">
                Instalar no iPhone / iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="text-xs text-slate-300 space-y-2.5 list-decimal list-inside leading-relaxed">
              <li>
                Toque no botão{" "}
                <strong className="inline-flex items-center gap-1 text-sky-300">
                  <Share className="h-3.5 w-3.5" /> Compartilhar
                </strong>{" "}
                na barra inferior do Safari.
              </li>
              <li>
                Role para baixo e toque em{" "}
                <strong className="text-white">
                  Adicionar à Tela de Início
                </strong>
                .
              </li>
              <li>
                Confirme em <strong className="text-emerald-300">Adicionar</strong>{" "}
                para abrir em tela cheia como um app nativo!
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
}
