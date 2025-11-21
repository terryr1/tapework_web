import React, { useState } from 'react';
import { PanResponder, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

type Props = {
  progress: number; // 0 to 1
  onSeek?: (position: number) => void; // callback when user seeks
  style?: StyleProp<ViewStyle>;
  trackColor?: string;
  progressColor?: string;
  thumbColor?: string;
};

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
          props.onSeek(finalProgress);
        }
      },
    })
  ).current;

  const trackColor = props.trackColor || '#666';
  const progressColor = props.progressColor || '#fff';
  const thumbColor = props.thumbColor || '#fff';

  return (
    <View 
      style={[styles.container, props.style]} 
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
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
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
    marginLeft: -6, // Center the thumb
    marginTop: -1.5, // Center vertically
  },
});