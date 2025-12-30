import Color from 'color';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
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

export default function PlaybackProgressBar(props: Props) {
  const [isDragging, setIsDragging] = useState(false);
  const [dragProgress, setDragProgress] = useState(0);
  const containerWidth = useRef(0);

  const pan = useRef(new Animated.Value(0)).current;
  const progressXRef = useRef(0);
  const dragXRef = useRef(0);
  const progressPosition = containerWidth.current * props.progress;

  useEffect(() => {
    progressXRef.current = containerWidth.current * props.progress;
  }, [containerWidth, props.progress]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (_, { dx }) => {
        const clampedDx = Math.min(
          Math.max(dx, -progressXRef.current),
          containerWidth.current - progressXRef.current
        );

        dragXRef.current = clampedDx;
        pan.setValue(clampedDx);
      },
      onPanResponderGrant: (evt, gestureState) => {
        setIsDragging(true);
        // pan.setOffset(containerWidth * props.progress);
        pan.setValue(containerWidth.current * props.progress);
      },
      onPanResponderRelease: () => {
        // pan.setVa();
        setIsDragging(false);
        props.onSeek ? props.onSeek((progressXRef.current + dragXRef.current) / containerWidth.current) : null;
      },
    }),
  ).current;


  return (
    <View style={[styles.wrapper, props.style]}>
      {/* Current time */}
      <Text style={[styles.timeText, { color: 'white' }]}>
        {formatTime(props.currentTime)}
      </Text>
      <View style={[{ ...styles.container, backgroundColor: props.isRecording ? Color(recorderColor).alpha(.4).hexa() : 'rgba(255,255,255,.4)' }]}
        onLayout={(event) => {
          const { width } = event.nativeEvent.layout;
          containerWidth.current = width;
        }}>

        <Animated.View style={[styles.bar, { width: isDragging ? Animated.add(progressPosition, pan) : progressPosition, backgroundColor: props.isRecording ? recorderColor : 'white' }]} />
        <Animated.View
          style={{
            transform: [{ translateX: isDragging ? Animated.add(progressPosition, pan) : progressPosition }],
            position: 'absolute',
            bottom: -4, left: -4
          }}
          {...panResponder.panHandlers}>
          <View style={{ ...styles.box, backgroundColor: props.isRecording ? recorderColor : 'white' }} />
        </Animated.View>

      </View>
      {/* Duration */}
      <Text style={[styles.timeText, { color: 'white', textAlign: 'right' }]}>
        {formatTime(props.duration)}
      </Text>
    </View>)
}

const styles = StyleSheet.create({
  container: {
    height: 6,
    backgroundColor: 'rgba(255,255,255,.4)',
    borderRadius: 5,
    flex: 1
  },
  bar: {
    height: 6,
    borderTopLeftRadius: 5,
    borderBottomLeftRadius: 5,
  },
  box: {
    height: 15,
    width: 5,
    borderRadius: 5,
  },
  timeText: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    minWidth: 40,
    // backgroundColor: 'red'
  },
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    justifyContent: 'space-between',
    // backgroundColor: 'green'
  },
});