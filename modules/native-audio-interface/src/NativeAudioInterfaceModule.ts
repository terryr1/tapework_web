import { NativeModule, requireNativeModule } from 'expo';

import { NativeAudioInterfaceModuleEvents, RecordingInput, TakeFiles } from './NativeAudioInterface.types';

declare class NativeAudioInterfaceModule extends NativeModule<NativeAudioInterfaceModuleEvents> {
  PI: number;
  loadAudioInSync(audioUris: string[], enabled: boolean[]): Promise<void>;
  play(): Promise<void>;
  setLoop(loop: boolean): Promise<void>;
  getCurrentTime(): Promise<number>;
  getDuration(): Promise<number>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seekTo(timeInSeconds: number): Promise<void>;
  setValueAsync(value: string): Promise<void>;
  stop(): Promise<void>;
  isPlaying(): Promise<boolean>;
  // How loud 7 frequency bands are right now, bass first (raw, 0 = silent).
  // Synchronous. Only in builds made after it was added.
  getLevels?(): number[];
  // Seconds from rendering audio to hearing it (route latency + one buffer).
  // Synchronous. Only in builds made after it was added.
  getOutputLatency?(): number;
  // How loud each loaded track (layer) is right now, in load order (raw,
  // 0 = silent or muted). Synchronous. Only in builds made after it was added.
  getTrackLevels?(): number[];
  // Each track's own 7 bands (flat: track after track, bass first), and the
  // switch that turns that meter on while the bars are visible.
  // Synchronous. Only in builds made after they were added.
  getTrackBands?(): number[];
  // A track's volume, 0..1 (capped at full volume). Synchronous. Only in
  // builds made after it was added.
  setTrackVolume?(index: number, volume: number): void;
  // Lock screen / Control Center "now playing". Only in builds made after
  // they were added.
  setNowPlaying?(title: string, artist: string, artworkUri: string, duration: number, elapsed: number, isPlaying: boolean): void;
  updateNowPlaying?(elapsed: number, isPlaying: boolean): void;
  clearNowPlaying?(): void;
  setTrackBandsEnabled?(enabled: boolean): void;
  // Recording (the recorder page). Only in builds made after they were added.
  // enterRecordMode while the recorder is open (with the chosen mic id, see
  // getInputs), prepareRecording before the count-in, startRecording right
  // before the tape plays, stopRecording for the files (raw, and with
  // background noise reduced). A take longer than maxSeconds comes back with
  // raw empty: trimRecording writes the window to keep.
  enterRecordMode?(inputId: string): Promise<void>;
  exitRecordMode?(): Promise<void>;
  getInputs?(): Promise<RecordingInput[]>;
  prepareRecording?(): Promise<void>;
  startRecording?(): void;
  getRecordingTime?(): number;
  stopRecording?(maxSeconds?: number): Promise<TakeFiles | null>;
  // keepPosition (recording over layers): the part keeps its place in the
  // take, silent before start, so it still lines up with the layers
  trimRecording?(start: number, end: number, keepPosition?: boolean): Promise<TakeFiles | null>;
  cancelRecording?(): void;
  getDominantColor(imageUri: string): Promise<string>;
  toggleTrack(index: number, enabled: boolean): Promise<void>;
  // Reel scrubbing (iOS only). rate is signed speed: 1 = normal forward, -1 = normal backward.
  beginScrub(): void;
  scrubTo(timeInSeconds: number, rate: number): void;
  endScrub(timeInSeconds: number): void;
}

// This call loads the native module object from the JSI.
export default requireNativeModule<NativeAudioInterfaceModule>('NativeAudioInterface');
