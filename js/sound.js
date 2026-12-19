// Short beeps made with the Web Audio API (no sound files needed).
// Browsers only allow audio after a click, so unlock() is called from the
// Connect button's click handler.

let ctx = null;

function tone(freq, startOffset, duration, type = 'sine', volume = 0.25) {
  if (!ctx) return;
  const t0 = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

export const sound = {
  enabled: localStorage.getItem('obd.sound') !== '0',

  setEnabled(on) {
    this.enabled = on;
    localStorage.setItem('obd.sound', on ? '1' : '0');
  },

  unlock() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!ctx) ctx = new AC();
      if (ctx.state === 'suspended') ctx.resume();
    } catch (_) { /* audio not available */ }
  },

  // Rising two-note beep: connected to the car.
  connected() {
    if (!this.enabled) return;
    tone(880, 0, 0.14);
    tone(1320, 0.16, 0.2);
  },

  // Single soft beep: codes found, none urgent.
  notice() {
    if (!this.enabled) return;
    tone(660, 0, 0.22);
  },

  // Three low beeps: at least one urgent code.
  alert() {
    if (!this.enabled) return;
    for (let i = 0; i < 3; i++) tone(440, i * 0.22, 0.16, 'square', 0.12);
  },
};
