let audioCtx = null;

function getCtx() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, startOffset, duration, gainVal = 0.22, type = 'triangle') {
  const ctx = getCtx();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);

  gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(gainVal, ctx.currentTime + startOffset + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
}

/** Campana de cocina (doble chime vibrante) para nuevos pedidos */
export function playNewOrderChime() {
  try {
    playTone(880, 0, 0.24, 0.25, 'triangle');
    playTone(1174.66, 0.16, 0.34, 0.26, 'sine');
    playTone(1318.51, 0.36, 0.42, 0.22, 'triangle');
  } catch {
    // ignore autoplay restriction
  }
}

export function playSuccessDing() {
  try {
    playTone(659.25, 0, 0.14, 0.16, 'sine');
    playTone(987.77, 0.1, 0.22, 0.16, 'sine');
  } catch {
    // ignore
  }
}

export function playStatusTick() {
  try {
    playTone(520, 0, 0.08, 0.12, 'sine');
  } catch {
    // ignore
  }
}

export function playErrorBuzz() {
  try {
    playTone(190, 0, 0.18, 0.18, 'sawtooth');
    playTone(160, 0.16, 0.22, 0.16, 'sawtooth');
  } catch {
    // ignore
  }
}
