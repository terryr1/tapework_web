import { NativeModule, requireNativeModule } from 'expo';

import { NativeAudioInterfaceModuleEvents } from './NativeAudioInterface.types';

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
  getDominantColor(imageUri: string): Promise<string>;
  toggleTrack(index: number, enabled: boolean): Promise<void>;
}

// This call loads the native module object from the JSI.
export default requireNativeModule<NativeAudioInterfaceModule>('NativeAudioInterface');
