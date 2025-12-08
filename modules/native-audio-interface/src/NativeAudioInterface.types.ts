
export type OnLoadEventPayload = {
  url: string;
};

export type NativeAudioInterfaceModuleEvents = {
  onChange: (params: ChangeEventPayload) => void;
};

export type ChangeEventPayload = {
  value: string;
};
