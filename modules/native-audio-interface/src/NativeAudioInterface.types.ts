
export type OnLoadEventPayload = {
  url: string;
};

/** A mic the recorder can use */
export type RecordingInput = {
  id: string; // "builtin:<n>", "port:<uid>" or "bluetooth"
  name: string;
  kind: 'builtin' | 'plugged' | 'bluetooth';
  active: boolean; // the one recording right now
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
