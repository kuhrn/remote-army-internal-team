// Soft interface sounds, synthesised with the Web Audio API (no sound files).
// Each person can turn them off or change the volume in Appearance.

export type Sound = 'tap' | 'complete' | 'undo' | 'error';

let ctx: AudioContext | null = null;
let enabled = true;
let volume = 0.6; // 0..1, scaled down further below so sounds stay subtle

export function setSoundPrefs(on: boolean, vol: number) {
  enabled = on;
  volume = Math.min(1, Math.max(0, vol));
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** One soft note: quick attack, smooth exponential fade. */
function note(ac: AudioContext, freq: number, start: number, length: number, level: number, type: OscillatorType = 'sine') {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(level, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(ac.destination);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

export function play(sound: Sound) {
  if (!enabled || volume === 0) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.005;
  const v = 0.12 * volume; // master level: deliberately quiet
  switch (sound) {
    case 'tap': // short glassy click
      note(ac, 1760, t, 0.05, v * 0.35);
      note(ac, 3520, t, 0.03, v * 0.12);
      break;
    case 'complete': // rising two-note chime (A5 → E6) with a soft shimmer
      note(ac, 880, t, 0.22, v * 0.7);
      note(ac, 1318.5, t + 0.09, 0.32, v * 0.7);
      note(ac, 2637, t + 0.09, 0.18, v * 0.12);
      break;
    case 'undo': // soft falling note
      note(ac, 740, t, 0.12, v * 0.4);
      note(ac, 554, t + 0.07, 0.16, v * 0.35);
      break;
    case 'error': // low, muted double tone
      note(ac, 196, t, 0.14, v * 0.6, 'triangle');
      note(ac, 185, t + 0.16, 0.18, v * 0.5, 'triangle');
      break;
  }
}

/**
 * Plays the tap sound for any button, tab, chip or toggle the person clicks or presses.
 * Elements (or their parents) with data-sound="off" are skipped, e.g. buttons that
 * trigger their own sound.
 */
export function installTapSounds() {
  document.addEventListener('click', (e) => {
    const el = (e.target as Element | null)?.closest?.('button, a.tab, a.dept-card, a.brand, summary, [role="tab"]');
    if (!el || el.closest('[data-sound="off"]')) return;
    if ((el as HTMLButtonElement).disabled) return;
    play('tap');
  }, { capture: true });
}
