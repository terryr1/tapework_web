// Reexport the native module. On web, it will be resolved to NativeAudioInterfaceModule.web.ts
// and on native platforms to NativeAudioInterfaceModule.ts
export * from './src/NativeAudioInterface.types';
export { default as NativeAudioInterfaceModule } from './src/NativeAudioInterfaceModule';
export { default as NativeAudioInterfaceView } from './src/NativeAudioInterfaceView';

