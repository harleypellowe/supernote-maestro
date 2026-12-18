import {NativeModules} from 'react-native';

/** The native part of the metronome, in BardSoundPackage.kt. */
interface BardSound {
  /** Resolves with when beat 1 is played, in Date.now() time. */
  start(bpm: number, pattern: number[]): Promise<number>;
  /** Resolves with when the next beat 1, with the new bar, is played, or null if none runs. */
  setPattern(pattern: number[]): Promise<number | null>;
  stop(): Promise<void>;
  /** Resolves with whether the screen is kept on now. */
  keepAwake(isOn: boolean): Promise<boolean>;
}

const native = () => NativeModules.BardSound as BardSound | undefined;

function sound(): BardSound {
  const module = native();
  if (!module) {
    throw new Error(
      'This copy of Bard was built without the part that plays the metronome. Please install the latest version of Bard again, or turn the sound off.',
    );
  }
  return module;
}

/** Starts clicking. Resolves with when beat 1 is played, in Date.now() time. */
export const startClicks = (bpm: number, pattern: number[]) =>
  sound().start(bpm, pattern);

/** Changes the bar from the next beat 1. Resolves with its time, or null if nothing clicks. */
export const changeClicks = (pattern: number[]) => sound().setPattern(pattern);

/** Stops clicking, if the module is there at all. Never throws. */
export async function stopClicks(): Promise<void> {
  try {
    await native()?.stop();
  } catch (e) {
    console.warn('Stopping the metronome failed', e);
  }
}

/** Keeps the screen on while Performance runs, if it can. Never throws. */
export async function keepAwake(isOn: boolean): Promise<void> {
  try {
    await native()?.keepAwake(isOn);
  } catch (e) {
    console.warn('Keeping the screen on failed', e);
  }
}
