export type NetraEarconKind = 'tap' | 'listen_start' | 'listen_stop' | 'success' | 'error'

let sharedAudioCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (!import.meta.client) return null
  const win = window as unknown as {
    AudioContext?: typeof AudioContext
    webkitAudioContext?: typeof AudioContext
  }
  const Ctor = win.AudioContext || win.webkitAudioContext
  if (!Ctor) return null

  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor()
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {})
  }
  return sharedAudioCtx
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  peakGain: number
) {
  const startAt = ctx.currentTime + startOffset
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = 'sine'
  osc.frequency.setValueAtTime(freq, startAt)

  gain.gain.setValueAtTime(0.0001, startAt)
  gain.gain.exponentialRampToValueAtTime(peakGain, startAt + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration)

  osc.connect(gain)
  gain.connect(ctx.destination)

  osc.start(startAt)
  osc.stop(startAt + duration + 0.01)
}

export function playNetraEarcon(kind: NetraEarconKind = 'tap'): void {
  try {
    const ctx = getAudioContext()
    if (!ctx) return

    switch (kind) {
      case 'listen_start':
        scheduleTone(ctx, 523.25, 0, 0.09, 0.08)
        scheduleTone(ctx, 659.25, 0.08, 0.11, 0.08)
        break
      case 'listen_stop':
        scheduleTone(ctx, 587.33, 0, 0.08, 0.07)
        scheduleTone(ctx, 440.0, 0.07, 0.1, 0.07)
        break
      case 'success':
        scheduleTone(ctx, 523.25, 0, 0.08, 0.07)
        scheduleTone(ctx, 659.25, 0.07, 0.08, 0.07)
        scheduleTone(ctx, 783.99, 0.14, 0.12, 0.07)
        break
      case 'error':
        scheduleTone(ctx, 330.0, 0, 0.09, 0.07)
        scheduleTone(ctx, 277.18, 0.09, 0.12, 0.07)
        break
      case 'tap':
      default:
        scheduleTone(ctx, 520.0, 0, 0.055, 0.065)
        break
    }
  } catch {
    // Graceful no-op when Web Audio is blocked
  }
}

