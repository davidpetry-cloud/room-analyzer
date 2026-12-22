// Runs on the audio thread. Kept as its own file because the app's security policy allows only files it ships.
// Only the first channel is used: some browsers deliver sound in the left channel alone.
registerProcessor(
  'recorder',
  class extends AudioWorkletProcessor {
    process([input]) {
      this.port.postMessage({ frame: currentFrame, samples: input[0] ? input[0].slice() : new Float32Array(128) });
      return true;
    }
  },
);
