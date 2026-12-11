import type { Color } from 'chess.js';
import type { ClockState, ClockTimes, TimeControl } from './types';

export const TIME_CONTROLS: readonly { label: string; hint: string; time: TimeControl | null }[] = [
  { label: 'Libre', hint: 'Sans pendule', time: null },
  { label: '3 + 2', hint: 'Blitz', time: { initial: 180_000, increment: 2_000 } },
  { label: '10 min', hint: 'Rapide', time: { initial: 600_000, increment: 0 } },
  { label: '15 + 10', hint: 'Rapide', time: { initial: 900_000, increment: 10_000 } },
];

export const sameTime = (a: TimeControl | null, b: TimeControl | null): boolean =>
  a?.initial === b?.initial && a?.increment === b?.increment;

export function remaining(clock: ClockState, color: Color, now: number): number {
  const elapsed = clock.running === color ? Math.max(now - clock.since, 0) : 0;
  return Math.max(clock[color] - elapsed, 0);
}

export const readTimes = (clock: ClockState, now: number): ClockTimes => ({
  w: remaining(clock, 'w', now),
  b: remaining(clock, 'b', now),
});

/** `12:05`, puis `0:09.4` sous les vingt secondes, quand chaque dixième compte. */
export function formatClock(ms: number): string {
  if (ms < 20_000) {
    const tenths = Math.floor(ms / 100);
    return `0:${String(Math.floor(tenths / 10)).padStart(2, '0')}.${tenths % 10}`;
  }
  const seconds = Math.ceil(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}
