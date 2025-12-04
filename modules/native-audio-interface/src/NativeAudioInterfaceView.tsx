import { requireNativeView } from 'expo';
import * as React from 'react';

import { NativeAudioInterfaceViewProps } from './NativeAudioInterface.types';

const NativeView: React.ComponentType<NativeAudioInterfaceViewProps> =
  requireNativeView('NativeAudioInterface');

export default function NativeAudioInterfaceView(props: NativeAudioInterfaceViewProps) {
  return <NativeView {...props} />;
}
