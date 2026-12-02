// All sound is synthesized with WebAudio — no audio files, no network. A soft pad
// hums under the garden once the player first interacts (browsers block audio
// before a gesture), and each action plays a short cue.

export function createAudio() {
  let ctx = null;
  let pad = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    return ctx;
  }

  function tone(freq, dur, type, gain, when = 0, slideTo = null) {
    if (muted || !ensure()) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function startPad() {
    if (muted || !ensure() || pad) return;
    pad = [];
    for (const [freq, gain] of [[174.6, 0.018], [261.6, 0.012], [349.2, 0.008]]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.value = gain;
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = 0.07 + Math.random() * 0.05;
      lg.gain.value = gain * 0.5;
      lfo.connect(lg).connect(g.gain);
      osc.connect(g).connect(ctx.destination);
      osc.start();
      lfo.start();
      pad.push(osc, lfo);
    }
  }

  return {
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
      startPad();
    },
    setMuted(value) {
      muted = value;
      if (pad) {
        for (const o of pad) {
          try { o.stop(); } catch { /* already stopped */ }
        }
        pad = null;
      }
      if (!muted) startPad();
    },
    isMuted() {
      return muted;
    },
    play(name) {
      if (muted) return;
      switch (name) {
        case 'click': tone(660, 0.07, 'triangle', 0.08); break;
        case 'plant': tone(392, 0.12, 'triangle', 0.1, 0, 523); break;
        case 'water':
          tone(880, 0.1, 'sine', 0.07, 0, 660);
          tone(1108, 0.1, 'sine', 0.05, 0.08, 880);
          tone(1318, 0.14, 'sine', 0.05, 0.16, 988);
          break;
        case 'harvest':
          tone(523, 0.1, 'triangle', 0.09);
          tone(659, 0.1, 'triangle', 0.09, 0.09);
          tone(784, 0.18, 'triangle', 0.1, 0.18);
          break;
        case 'coin':
          tone(988, 0.09, 'square', 0.05);
          tone(1319, 0.16, 'square', 0.05, 0.08);
          break;
        case 'clear': tone(330, 0.1, 'triangle', 0.08, 0, 220); break;
        case 'day':
          tone(392, 0.12, 'sine', 0.07);
          tone(494, 0.12, 'sine', 0.07, 0.11);
          tone(587, 0.2, 'sine', 0.08, 0.22);
          break;
        case 'start':
          tone(262, 0.12, 'triangle', 0.09);
          tone(392, 0.12, 'triangle', 0.09, 0.1);
          tone(523, 0.2, 'triangle', 0.1, 0.2);
          break;
        case 'error': tone(160, 0.16, 'sawtooth', 0.05, 0, 110); break;
        default: break;
      }
    },
  };
}
