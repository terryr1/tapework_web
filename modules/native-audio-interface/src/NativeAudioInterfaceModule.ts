import { NativeModule, requireNativeModule } from 'expo';

import { NativeAudioInterfaceModuleEvents } from './NativeAudioInterface.types';

declare class NativeAudioInterfaceModule extends NativeModule<NativeAudioInterfaceModuleEvents> {
  PI: number;
  playAudioInSync(audioUris: string[]): Promise<void>;
  setValueAsync(value: string): Promise<void>;
}

// This call loads the native module object from the JSI.
export default requireNativeModule<NativeAudioInterfaceModule>('NativeAudioInterface');
