import type { MicError } from '../../audio/microphone';
import type { RunError } from '../../audio/session';
import type { FailureReason } from '../../measure/analyze';

export const MESSAGES: Record<MicError | RunError | FailureReason, string> = {
  refused: 'Microphone access is blocked. Allow it in your browser’s site settings, then try again.',
  none: 'No microphone found. Plug one in, then try again.',
  busy: 'The microphone wouldn’t start. Close any other app that is using it, then try again.',
  unsupported: 'This browser can’t record here. Use a current version of Chrome, Edge, Firefox or Safari.',
  unplugged: 'The microphone was disconnected, so this measurement wasn’t saved. Plug it back in and turn it on again.',
  sampleRate: 'This browser can’t use this microphone with these speakers. Set both to 48 kHz in your computer’s sound settings.',
  lowRate: 'Your computer is playing at phone-call quality, so high pitches can’t be measured. Disconnect any Bluetooth headset, or set your speakers to 48 kHz in your computer’s sound settings.',
  mono: 'This computer is playing one channel, so left and right can’t be compared. Connect a stereo output, then try again.',
  lost: 'Some of the sound was lost, so this measurement wasn’t saved. Close other busy apps, then repeat. If it keeps happening, turn off noise suppression.',
  stopped: 'Stopped. Nothing was saved.',
  silent: 'The microphone went silent. Check that it isn’t muted, that the right one is chosen, and that no noise gate or noise suppression is on.',
  clipped: 'Too loud for the microphone. Lower the level or the microphone gain, then repeat.',
  noisy: 'The room was too noisy for a clear result. Wait for quiet or go one step louder, then repeat.',
  unheard: 'The microphone didn’t hear the sweep. Check that the speakers are on, the microphone isn’t muted, and the right one is chosen. On an audio interface, use input 1. Keep the room quiet, then repeat.',
  oneSide: 'Only one side was heard. Use Play left and Play right to check both speakers, then repeat.',
  noChirp: 'The test tone wasn’t heard clearly. Check that the left speaker is on, then repeat.',
  drift: 'The timing between your microphone and speakers was unstable, so this measurement wasn’t saved. Close other busy apps, then repeat. Using one audio interface for both also helps.',
  subwoofer: 'One side has no treble, so it looks like a subwoofer. This version can’t time subwoofers reliably.',
};
