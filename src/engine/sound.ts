// Minimal synthesized Web Audio API sound effects (zero external assets)

class SoundFX {
  private ctx: AudioContext | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.14,
    delay = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.015);
  }

  public playJump(): void {
    this.tone(240, 560, 0.11, 'triangle', 0.13);
  }

  public playCoin(): void {
    this.tone(784, 988, 0.08, 'sine', 0.12, 0);
    this.tone(1046, 1318, 0.12, 'sine', 0.12, 0.06);
  }

  public playShoot(): void {
    this.tone(680, 190, 0.085, 'sawtooth', 0.08);
  }

  public playHit(): void {
    this.tone(180, 58, 0.14, 'square', 0.13);
  }

  public playEnemyPop(): void {
    this.tone(360, 140, 0.09, 'square', 0.09, 0);
    this.tone(540, 720, 0.09, 'triangle', 0.08, 0.05);
  }

  public playPoint(): void {
    this.tone(523, 659, 0.09, 'triangle', 0.13, 0);
    this.tone(659, 784, 0.13, 'triangle', 0.13, 0.08);
  }

  public playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, n * 1.01, 0.16, 'triangle', 0.13, idx * 0.085);
    });
  }

  public playScanTick(): void {
    this.tone(620, 880, 0.06, 'sine', 0.06);
  }

  public playScanDone(): void {
    this.tone(440, 660, 0.09, 'sine', 0.1, 0);
    this.tone(660, 990, 0.14, 'triangle', 0.12, 0.08);
  }

  public playEditClick(): void {
    this.tone(480, 520, 0.04, 'sine', 0.07);
  }
}

export const soundFX = new SoundFX();
