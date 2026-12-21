"use client";

export type SoundCue =
  | "clue"
  | "reveal_own"
  | "reveal_neutral"
  | "reveal_opp"
  | "assassin"
  | "victory"
  | "timeout";

const STORAGE_KEY = "mc_sfx_muted";

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        this.muted = window.localStorage.getItem(STORAGE_KEY) === "1";
      } catch {
        this.muted = false;
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage restrictions
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    ctx: AudioContext,
    freq: number,
    durationSec: number,
    type: OscillatorType,
    delaySec = 0,
    gainPeak = 0.12
  ): void {
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  }

  public play(cue: SoundCue): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    switch (cue) {
      case "clue":
        this.tone(ctx, 523.25, 0.12, "triangle", 0, 0.1);
        this.tone(ctx, 659.25, 0.16, "triangle", 0.08, 0.1);
        break;
      case "reveal_own":
        this.tone(ctx, 587.33, 0.14, "sine", 0, 0.12);
        this.tone(ctx, 880, 0.22, "sine", 0.07, 0.12);
        break;
      case "reveal_neutral":
        this.tone(ctx, 330, 0.18, "sine", 0, 0.09);
        break;
      case "reveal_opp":
        this.tone(ctx, 293.66, 0.16, "sawtooth", 0, 0.08);
        this.tone(ctx, 220, 0.22, "sawtooth", 0.1, 0.08);
        break;
      case "assassin":
        this.tone(ctx, 196, 0.25, "sawtooth", 0, 0.14);
        this.tone(ctx, 146.83, 0.35, "sawtooth", 0.16, 0.14);
        this.tone(ctx, 110, 0.5, "triangle", 0.32, 0.15);
        break;
      case "victory":
        this.tone(ctx, 523.25, 0.15, "triangle", 0, 0.12);
        this.tone(ctx, 659.25, 0.15, "triangle", 0.12, 0.12);
        this.tone(ctx, 783.99, 0.18, "triangle", 0.24, 0.12);
        this.tone(ctx, 1046.5, 0.4, "triangle", 0.38, 0.14);
        break;
      case "timeout":
        this.tone(ctx, 440, 0.14, "square", 0, 0.06);
        this.tone(ctx, 349.23, 0.22, "square", 0.14, 0.06);
        break;
    }
  }
}

export const soundEngine = new SoundEngine();