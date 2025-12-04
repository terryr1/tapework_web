import { registerWebModule, NativeModule } from 'expo';

import { ChangeEventPayload } from './NativeAudioInterface.types';

type NativeAudioInterfaceModuleEvents = {
  onChange: (params: ChangeEventPayload) => void;
}

class NativeAudioInterfaceModule extends NativeModule<NativeAudioInterfaceModuleEvents> {
  PI = Math.PI;
  async setValueAsync(value: string): Promise<void> {
    this.emit('onChange', { value });
  }
  hello() {
    return 'Hello world! 👋';
  }
};

export default registerWebModule(NativeAudioInterfaceModule, 'NativeAudioInterfaceModule');
