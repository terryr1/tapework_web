import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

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
        console.log('progress', progressXRef.current);
        console.log('dx: ', dx);
        console.log('min: ', progressXRef.current + dx)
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
    <View style={[{ ...styles.container }, props.style]}
      onLayout={(event) => {
        const { width } = event.nativeEvent.layout;
        containerWidth.current = width;
      }}>
      <Animated.View style={[styles.bar, { width: isDragging ? Animated.add(progressPosition, pan) : progressPosition, backgroundColor: props.isRecording ? recorderColor : 'white' }]} />
      <Text>{'bar'}</Text>
      <Animated.View
        style={{
          transform: [{ translateX: isDragging ? Animated.add(progressPosition, pan) : progressPosition }],
          position: 'absolute',
          bottom: -4, left: -4
        }}
        {...panResponder.panHandlers}>
        <View style={{ ...styles.box, backgroundColor: props.isRecording ? recorderColor : 'white' }} />
      </Animated.View>
    </View>)
}

const styles = StyleSheet.create({
  container: {
    height: 6,
    backgroundColor: 'rgba(255,255,255,.4)',
    borderRadius: 5,
  },
  bar: {
    height: 6,
    borderTopLeftRadius: 5,
    borderBottomLeftRadius: 5,
  },
  box: {
    height: 15,
    width: 15,
    borderRadius: 15,
  },
});