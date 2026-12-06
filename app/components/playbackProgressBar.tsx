import Color from 'color';
import React, { useRef, useState } from 'react';
import { PanResponder, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Text } from './text';

type Props = {
  progress: number; // 0 to 1
  currentTime: number; // in seconds
  duration: number; // in seconds
  onSeek?: (position: number) => void;
  style?: StyleProp<ViewStyle>;
  isRecording?: boolean;
};

// Helper function to format seconds as MM:SS
function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

const recorderColor = '#FF2400' //#FC3158;

// Height of the invisible touch area around the 6pt track. 44pt is Apple's
// minimum comfortable touch target; the visible bar is unchanged.
const TOUCH_HEIGHT = 44;
// The visible 6pt track sits this far inside the touch area, top and bottom
export const TRACK_INSET = (TOUCH_HEIGHT - 6) / 2;

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

export default function PlaybackProgressBar(props: Props) {
  // While dragging, the bar and time label follow the finger. The song only
  // seeks on release, so dragging the bar is silent.
  const [dragProgress, setDragProgress] = useState<number | null>(null);
  const [trackWidth, setTrackWidth] = useState(0);

  // The PanResponder is created once, so it reads current values from refs
  // instead of capturing the first render's props.
  const onSeekRef = useRef(props.onSeek);
  onSeekRef.current = props.onSeek;
  const widthRef = useRef(0);
  widthRef.current = trackWidth;

  const drag = useRef({ startX: 0, progress: 0 }).current;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Don't let a parent (like a scroll view) take the drag over midway
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        // Touching anywhere on the bar jumps the thumb to that spot
        drag.startX = evt.nativeEvent.locationX;
        drag.progress = widthRef.current > 0 ? clamp01(drag.startX / widthRef.current) : 0;
        setDragProgress(drag.progress);
      },
      onPanResponderMove: (_, gesture) => {
        if (widthRef.current <= 0) return;
        drag.progress = clamp01((drag.startX + gesture.dx) / widthRef.current);
        setDragProgress(drag.progress);
      },
      onPanResponderRelease: () => {
        onSeekRef.current?.(drag.progress);
        setDragProgress(null);
      },
      onPanResponderTerminate: () => {
        setDragProgress(null);
      },
    }),
  ).current;

  const dragging = dragProgress !== null;
  const shownProgress = clamp01(dragging ? dragProgress : props.progress || 0);
  const shownTime = dragging ? dragProgress * props.duration : props.currentTime;
  const fillColor = props.isRecording ? recorderColor : 'white';
  const trackColor = props.isRecording ? Color(recorderColor).alpha(.4).hexa() : 'rgba(255,255,255,.4)';
  const thumbX = trackWidth * shownProgress;

  return (
    <View style={[styles.wrapper, props.style]}>
      {/* Current time (follows the thumb while dragging) */}
      <Text style={[styles.timeText, { color: 'white' }]}>
        {formatTime(shownTime)}
      </Text>

      {/* Tall invisible touch area; the visible track sits centered inside it */}
      <View
        style={styles.touchArea}
        onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
        {...panResponder.panHandlers}
      >
        <View pointerEvents="none" style={[styles.container, { backgroundColor: trackColor }]}>
          <View style={[styles.bar, { width: thumbX, backgroundColor: fillColor }]} />
          <View
            style={[
              styles.box,
              { backgroundColor: fillColor, transform: [{ translateX: thumbX }] },
            ]}
          />
        </View>
      </View>

      {/* Duration */}
      <Text style={[styles.timeText, { color: 'white', textAlign: 'right' }]}>
        {formatTime(props.duration)}
      </Text>
    </View>)
}

const styles = StyleSheet.create({
  touchArea: {
    flex: 1,
    height: TOUCH_HEIGHT,
    justifyContent: 'center',
  },
  container: {
    height: 6,
    borderRadius: 5,
  },
  bar: {
    height: 6,
    borderTopLeftRadius: 5,
    borderBottomLeftRadius: 5,
  },
  box: {
    position: 'absolute',
    bottom: -4,
    left: -2.5,
    height: 15,
    width: 5,
    borderRadius: 5,
  },
  timeText: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    minWidth: 40,
  },
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    justifyContent: 'space-between',
  },
});
