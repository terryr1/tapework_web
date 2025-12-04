import * as React from 'react';

import { NativeAudioInterfaceViewProps } from './NativeAudioInterface.types';

export default function NativeAudioInterfaceView(props: NativeAudioInterfaceViewProps) {
  return (
    <div>
      <iframe
        style={{ flex: 1 }}
        src={props.url}
        onLoad={() => props.onLoad({ nativeEvent: { url: props.url } })}
      />
    </div>
  );
}
