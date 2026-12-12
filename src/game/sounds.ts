import type { GameResult } from '../chess/outcome';
import type { PlayedMove } from './types';

/** Sons synthétisés : un choc de bois pour les coups, quelques notes pour les événements. */
class SoundBoard {
  private context: AudioContext | null = null;
  private noise: AudioBuffer | null = null;

  /** Les navigateurs n'autorisent le son qu'après un geste de l'utilisateur. */
  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    this.context ??= new AudioContext();
    if (this.context.state === 'suspended') void this.context.resume();
  }

  move(move: PlayedMove): void {
    if (move.castling) {
      this.knock(0, 0.8, 1500);
      this.knock(0.11, 0.9, 1300);
    } else if (move.captured) {
      this.knock(0, 1, 2300);
      this.knock(0.035, 0.8, 950);
    } else {
      this.knock(0, 0.85, 1500);
    }
    if (move.promotion) this.notes([523, 659, 784], 0.07, 0.1);
    if (move.check) this.notes([880], 0, 0.11);
  }

  /** Coup refusé : deux notes descendantes, discrètes. */
  wrong(): void {
    this.notes([330, 247], 0.11, 0.1);
  }

  step(): void {
    this.knock(0, 0.45, 1500);
  }

  start(): void {
    this.notes([392, 523], 0.09, 0.12);
  }

  end(result: GameResult, playerWon: boolean): void {
    if (!result.winner) this.notes([440, 440], 0.16, 0.12);
    else if (playerWon) this.notes([523, 659, 784, 1047], 0.1, 0.13);
    else this.notes([392, 330, 262], 0.15, 0.12);
  }

  private knock(delay: number, volume: number, brightness: number): void {
    const context = this.ready();
    if (!context) return;
    const at = context.currentTime + delay;

    const click = context.createBufferSource();
    click.buffer = this.noise ??= createNoise(context);
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = brightness;
    filter.Q.value = 1.1;
    click.connect(filter).connect(this.envelope(context, at, 0.5 * volume, 0.045));
    click.start(at);

    const body = context.createOscillator();
    body.frequency.setValueAtTime(240, at);
    body.frequency.exponentialRampToValueAtTime(130, at + 0.07);
    body.connect(this.envelope(context, at, 0.34 * volume, 0.09));
    body.start(at);
    body.stop(at + 0.12);
  }

  private notes(frequencies: number[], interval: number, volume: number): void {
    const context = this.ready();
    if (!context) return;
    frequencies.forEach((frequency, i) => {
      const at = context.currentTime + 0.05 + i * interval;
      const tone = context.createOscillator();
      tone.type = 'triangle';
      tone.frequency.value = frequency;
      tone.connect(this.envelope(context, at, volume, 0.32));
      tone.start(at);
      tone.stop(at + 0.4);
    });
  }

  private envelope(context: AudioContext, at: number, peak: number, decay: number): GainNode {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    gain.connect(context.destination);
    return gain;
  }

  private ready(): AudioContext | null {
    return this.context?.state === 'running' ? this.context : null;
  }
}

function createNoise(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * 0.1, context.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
  return buffer;
}

export const sounds = new SoundBoard();
