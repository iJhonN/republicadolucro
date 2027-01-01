// Motor leve de efeitos sonoros via Web Audio API (zero arquivos MP3 externos)

export type SoundKind = "dice" | "coin" | "pay" | "notify" | "gavel";

let audioCtx: AudioContext | null = null;
let soundEnabled = true;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function setSoundEnabled(enabled: boolean) {
  soundEnabled = enabled;
  if (typeof window !== "undefined") {
    window.localStorage.setItem("rl_sound", enabled ? "on" : "off");
  }
}

export function getSavedSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  const saved = window.localStorage.getItem("rl_sound");
  const enabled = saved !== "off";
  soundEnabled = enabled;
  return enabled;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = "sine",
  gainPeak = 0.14
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playSound(kind: SoundKind) {
  if (!soundEnabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  try {
    switch (kind) {
      case "dice":
        // Batida rápida de dados rolando
        playTone(ctx, 280, 0.0, 0.055, "triangle", 0.12);
        playTone(ctx, 360, 0.065, 0.055, "triangle", 0.12);
        playTone(ctx, 440, 0.13, 0.06, "triangle", 0.13);
        playTone(ctx, 560, 0.2, 0.09, "sine", 0.14);
        break;

      case "coin":
        // Moeda / compra / evolução
        playTone(ctx, 987.77, 0.0, 0.1, "sine", 0.12); // B5
        playTone(ctx, 1318.51, 0.085, 0.22, "sine", 0.14); // E6
        break;

      case "pay":
        // Pagamento de aluguel / imposto
        playTone(ctx, 330, 0.0, 0.12, "triangle", 0.11);
        playTone(ctx, 247, 0.1, 0.18, "triangle", 0.11);
        break;

      case "notify":
        // Toque suave de notificação / chat
        playTone(ctx, 784, 0.0, 0.09, "sine", 0.1); // G5
        playTone(ctx, 1046.5, 0.08, 0.16, "sine", 0.1); // C6
        break;

      case "gavel":
        // Martelo de leilão / tribunal / evento
        playTone(ctx, 190, 0.0, 0.09, "square", 0.08);
        playTone(ctx, 165, 0.12, 0.14, "square", 0.08);
        break;
    }
  } catch {
    // Ignora erros de autoplay bloqueado antes da primeira interação
  }
}
