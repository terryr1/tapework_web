import React, { useState } from 'react';
import { PanResponder, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

type Props = {
  progress: number; // 0 to 1
  currentTime: number; // in seconds
  duration: number; // in seconds
  onSeek?: (position: number) => void;
  style?: StyleProp<ViewStyle>;
  trackColor?: string;
  progressColor?: string;
  thumbColor?: string;
  textColor?: string;
};

// Helper function to format seconds as MM:SS
function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function SongProgressBar(props: Props) {
  const [isDragging, setIsDragging] = useState(false);
  const [dragProgress, setDragProgress] = useState(0);
  const [containerWidth, setContainerWidth] = useState(300);

  const progress = isDragging ? dragProgress : props.progress;

  const panResponder = React.useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt, gestureState) => {
        setIsDragging(true);
        const locationX = evt.nativeEvent.locationX;
        const newProgress = Math.max(0, Math.min(1, locationX / containerWidth));
        setDragProgress(newProgress);
      },
      onPanResponderMove: (evt, gestureState) => {
        const locationX = evt.nativeEvent.locationX;
        const newProgress = Math.max(0, Math.min(1, locationX / containerWidth));
        setDragProgress(newProgress);
      },
      onPanResponderRelease: (evt, gestureState) => {
        const locationX = evt.nativeEvent.locationX;
        const finalProgress = Math.max(0, Math.min(1, locationX / containerWidth));
        setDragProgress(finalProgress);
        setIsDragging(false);
        if (props.onSeek) {
          props.onSeek(finalProgress * props.duration);
        }
      },
    })
  ).current;

  const trackColor = props.trackColor || '#666';
  const progressColor = props.progressColor || '#fff';
  const thumbColor = props.thumbColor || '#fff';
  const textColor = props.textColor || '#fff';

  const displayTime = isDragging 
    ? dragProgress * props.duration 
    : props.currentTime;

  return (
    <View style={[styles.wrapper, props.style]}>
      {/* Current time */}
      <Text style={[styles.timeText, { color: textColor }]}>
        {formatTime(displayTime)}
      </Text>

      {/* Progress bar */}
      <View 
        style={styles.container} 
        {...panResponder.panHandlers}
        onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
      >
        {/* Background track */}
        <View style={[styles.track, { backgroundColor: trackColor }]} />
        
        {/* Progress fill */}
        <View 
          style={[
            styles.progress, 
            { 
              backgroundColor: progressColor,
              width: `${progress * 100}%`
            }
          ]} 
        />
        
        {/* Thumb/scrubber */}
        <View 
          style={[
            styles.thumb,
            {
              backgroundColor: thumbColor,
              left: `${progress * 100}%`,
            }
          ]}
        />
      </View>

      {/* Duration */}
      <Text style={[styles.timeText, { color: textColor }]}>
        {formatTime(props.duration)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  container: {
    flex: 1,
    height: 40,
    justifyContent: 'center',
    position: 'relative',
  },
  track: {
    height: 7,
    width: '100%',
    borderRadius: 5,
  },
  progress: {
    height: 7,
    borderRadius: 5,
    position: 'absolute',
  },
  thumb: {
    width: 14,
    height: 14,
    borderRadius: 6,
    position: 'absolute',
    marginLeft: -6,
    marginTop: -1.5,
  },
  timeText: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    minWidth: 40,
  },
});