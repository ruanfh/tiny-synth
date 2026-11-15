import { createInstrument } from "./audio/instrument.js";

const CLEANUP_MARGIN = 0.15;
const LEVEL_SMOOTHING = 0.015;
const INSTRUMENT_NAMES = ["bass", "melody", "harmony"];

/**
 * Create a synthesizer with bass, melody and harmony instruments.
 *
 * The host owns the AudioContext and the connection to destination.
 *
 * Instrument levels are relative weights. Each bus gain is that
 * instrument's level divided by the sum of all three levels.
 */
export function createSynth({ audioContext }) {
  if (!audioContext) {
    throw new TypeError("audioContext is required");
  }

  const output = audioContext.createGain();

  const bassBus = audioContext.createGain();
  const melodyBus = audioContext.createGain();
  const harmonyBus = audioContext.createGain();

  bassBus.connect(output);
  melodyBus.connect(output);
  harmonyBus.connect(output);

  const levels = {
    bass: 1,
    melody: 1,
    harmony: 1,
  };

  const buses = {
    bass: bassBus,
    melody: melodyBus,
    harmony: harmonyBus,
  };

  function normalizeLevels() {
    const sum = INSTRUMENT_NAMES.reduce(
      (total, name) => total + levels[name],
      0
    );

    if (sum === 0) {
      return {
        bass: 0,
        melody: 0,
        harmony: 0,
      };
    }

    return {
      bass: levels.bass / sum,
      melody: levels.melody / sum,
      harmony: levels.harmony / sum,
    };
  }

  function applyLevels(when = audioContext.currentTime, smooth = false) {
    const normalized = normalizeLevels();

    for (const name of INSTRUMENT_NAMES) {
      const param = buses[name].gain;

      param.cancelScheduledValues(when);

      if (smooth) {
        param.setTargetAtTime(
          normalized[name],
          when,
          LEVEL_SMOOTHING
        );
      } else {
        param.setValueAtTime(normalized[name], when);
      }
    }
  }

  function setLevel(name, nextLevel) {
    if (!Number.isFinite(nextLevel) || nextLevel < 0) {
      throw new RangeError("level must be a non-negative finite number");
    }

    levels[name] = nextLevel;
    applyLevels(audioContext.currentTime, true);
  }

  applyLevels();

  const bass = createInstrument({
    audioContext,
    output: bassBus,
    polyphony: 2,
    voiceDefaults: {
      amplitudes: [1, 0.27, 0.18, 0.09, 0.05],
      attack: 0.08,
      release: 0.3,
      vibratoDepth: 4,
      vibratoRate: 2,
    },
  });

  const melody = createInstrument({
    audioContext,
    output: melodyBus,
    polyphony: 4,
    voiceDefaults: {
      amplitudes: [1, 0.2, 0.1, 0.05, 0.025],
      attack: 0.1,
      release: 0.2,
      vibratoDepth: 20,
      vibratoRate: 5,
    },
  });

  const harmony = createInstrument({
    audioContext,
    output: harmonyBus,
    polyphony: 8,
    voiceDefaults: {
      amplitudes: [1, 0.5, 0.25, 0.125, 0.0625],
      attack: 0.1,
      release: 0.2,
      vibratoDepth: 15,
      vibratoRate: 1,
    },
  });

  bass.setLevel = (level) => setLevel("bass", level);
  melody.setLevel = (level) => setLevel("melody", level);
  harmony.setLevel = (level) => setLevel("harmony", level);

  let disposed = false;

  function dispose() {
    if (disposed) return;
    disposed = true;

    const bassTail = bass.dispose();
    const melodyTail = melody.dispose();
    const harmonyTail = harmony.dispose();

    const tailDuration = Math.max(bassTail, melodyTail, harmonyTail);

    window.setTimeout(() => {
      bassBus.disconnect();
      melodyBus.disconnect();
      harmonyBus.disconnect();
      output.disconnect();
    }, (tailDuration + CLEANUP_MARGIN) * 1000);
  }

  return {
    output,

    instruments: {
      bass,
      melody,
      harmony,
    },

    dispose,

    get disposed() {
      return disposed;
    },
  };
}
