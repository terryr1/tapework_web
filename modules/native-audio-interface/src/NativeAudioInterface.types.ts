
export type OnLoadEventPayload = {
  url: string;
};

export type RemoteCommand = 'play' | 'pause' | 'toggle' | 'next' | 'previous' | 'seek';

export type RemoteCommandPayload = {
  command: RemoteCommand;
  // seconds, for "seek"
  position?: number;
};

export type NativeAudioInterfaceModuleEvents = {
  onChange: (params: ChangeEventPayload) => void;
  // A lock screen / Control Center / headphone button
  onRemoteCommand: (params: RemoteCommandPayload) => void;
};

export type ChangeEventPayload = {
  value: string;
};
