import React, { useState } from 'react';
import { PanResponder, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

type Mode = 'playback' | 'recording' | 'trim';

type Props = {
  mode: Mode;
  
  // Playback/Recording mode props
  progress?: number; // 0 to 1
  currentTime?: number; // in seconds
  duration?: number; // in seconds
  isRecording?: boolean;
  onSeek?: (position: number) => void;
  
  // Trim mode props
  totalDuration?: number; // total recording length
  maxDuration?: number; // max clip length (e.g., 40s)
  trimStart?: number; // start of selection in seconds
  trimEnd?: number; // end of selection in seconds
  onTrimChange?: (start: number, end: number) => void;
  
  // Styling
  style?: StyleProp<ViewStyle>;
  trackColor?: string;
  progressColor?: string;
  recordingColor?: string;
  trimColor?: string;
  thumbColor?: string;
  textColor?: string;
};

// Helper function to format seconds as MM:SS
function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function RecordingProgressBar(props: Props) {
  const [isDragging, setIsDragging] = useState(false);
  const [dragProgress, setDragProgress] = useState(0);
  const [containerWidth, setContainerWidth] = useState(300);
  const [draggingHandle, setDraggingHandle] = useState<'start' | 'end' | 'progress' | null>(null);

  const trackColor = props.trackColor || '#666';
  const progressColor = props.progressColor || '#fff';
  const recordingColor = props.recordingColor || '#ff4444';
  const trimColor = props.trimColor || '#ff4444';
  const thumbColor = props.thumbColor || '#fff';
  const textColor = props.textColor || '#fff';

  // Playback/Recording mode
  if (props.mode === 'playback' || props.mode === 'recording') {
    const progress = isDragging ? dragProgress : (props.progress || 0);
    const currentTime = props.currentTime || 0;
    const duration = props.duration || 0;
    const isRecording = props.isRecording || false;

    const panResponder = React.useRef(
      PanResponder.create({
        onStartShouldSetPanResponder: () => !isRecording, // Disable seeking while recording
        onMoveShouldSetPanResponder: () => !isRecording,
        onPanResponderGrant: (evt) => {
          setIsDragging(true);
          const locationX = evt.nativeEvent.locationX;
          const newProgress = Math.max(0, Math.min(1, locationX / containerWidth));
          setDragProgress(newProgress);
        },
        onPanResponderMove: (evt) => {
          const locationX = evt.nativeEvent.locationX;
          const newProgress = Math.max(0, Math.min(1, locationX / containerWidth));
          setDragProgress(newProgress);
        },
        onPanResponderRelease: (evt) => {
          const locationX = evt.nativeEvent.locationX;
          const finalProgress = Math.max(0, Math.min(1, locationX / containerWidth));
          setDragProgress(finalProgress);
          setIsDragging(false);
          if (props.onSeek) {
            props.onSeek(finalProgress * duration);
          }
        },
      })
    ).current;

    const displayTime = isDragging ? dragProgress * duration : currentTime;
    const barColor = isRecording ? recordingColor : progressColor;

    return (
      <View style={[styles.wrapper, props.style]}>
        <Text style={[styles.timeText, { color: textColor }]}>
          {formatTime(displayTime)}
        </Text>

        <View 
          style={styles.container} 
          {...panResponder.panHandlers}
          onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
        >
          <View style={[styles.track, { backgroundColor: trackColor }]} />
          
          <View 
            style={[
              styles.progress, 
              { 
                backgroundColor: barColor,
                width: `${progress * 100}%`,
                opacity: isRecording ? 0.9 : 1,
              }
            ]} 
          />
          
          {isRecording && (
            <View style={styles.recordingPulse}>
              <View style={[styles.pulseRing, { borderColor: recordingColor }]} />
            </View>
          )}
          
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

        <Text style={[styles.timeText, { color: textColor }]}>
          {formatTime(duration)}
        </Text>
      </View>
    );
  }

  // Trim mode
  if (props.mode === 'trim') {
    const totalDuration = props.totalDuration || 0;
    const maxDuration = props.maxDuration || 40;
    const trimStart = props.trimStart || 0;
    const trimEnd = props.trimEnd || Math.min(maxDuration, totalDuration);

    const startPercent = (trimStart / totalDuration) * 100;
    const endPercent = (trimEnd / totalDuration) * 100;
    const selectionWidth = endPercent - startPercent;

    const createHandlePanResponder = (handleType: 'start' | 'end') => {
      return PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          setDraggingHandle(handleType);
        },
        onPanResponderMove: (evt) => {
          const locationX = evt.nativeEvent.locationX;
          const newTime = Math.max(0, Math.min(totalDuration, (locationX / containerWidth) * totalDuration));
          
          if (handleType === 'start') {
            const newStart = Math.max(0, Math.min(newTime, trimEnd - maxDuration));
            const newEnd = Math.min(totalDuration, newStart + maxDuration);
            if (props.onTrimChange) {
              props.onTrimChange(newStart, newEnd);
            }
          } else {
            const newEnd = Math.min(totalDuration, Math.max(newTime, trimStart + maxDuration));
            const newStart = Math.max(0, newEnd - maxDuration);
            if (props.onTrimChange) {
              props.onTrimChange(newStart, newEnd);
            }
          }
        },
        onPanResponderRelease: () => {
          setDraggingHandle(null);
        },
      });
    };

    const startHandlePanResponder = React.useRef(createHandlePanResponder('start')).current;
    const endHandlePanResponder = React.useRef(createHandlePanResponder('end')).current;

    return (
      <View style={[styles.wrapper, props.style]}>
        <Text style={[styles.timeText, { color: textColor }]}>
          {formatTime(trimStart)}
        </Text>

        <View 
          style={styles.container}
          onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
        >
          <View style={[styles.track, { backgroundColor: trackColor }]} />
          
          {/* Dimmed regions outside selection */}
          <View 
            style={[
              styles.dimmedRegion,
              { width: `${startPercent}%` }
            ]} 
          />
          <View 
            style={[
              styles.dimmedRegion,
              { 
                left: `${endPercent}%`,
                width: `${100 - endPercent}%`
              }
            ]} 
          />
          
          {/* Selected region */}
          <View 
            style={[
              styles.selectedRegion,
              {
                left: `${startPercent}%`,
                width: `${selectionWidth}%`,
                backgroundColor: trimColor,
              }
            ]} 
          />

          {/* Start handle */}
          <View
            {...startHandlePanResponder.panHandlers}
            style={[
              styles.trimHandle,
              {
                left: `${startPercent}%`,
                backgroundColor: thumbColor,
              }
            ]}
          >
            <View style={[styles.handleLine, { backgroundColor: thumbColor }]} />
          </View>

          {/* End handle */}
          <View
            {...endHandlePanResponder.panHandlers}
            style={[
              styles.trimHandle,
              {
                left: `${endPercent}%`,
                backgroundColor: thumbColor,
              }
            ]}
          >
            <View style={[styles.handleLine, { backgroundColor: thumbColor }]} />
          </View>
        </View>

        <Text style={[styles.timeText, { color: textColor }]}>
          {formatTime(trimEnd)}
        </Text>
      </View>
    );
  }

  return null;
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
    borderRadius: 7,
    position: 'absolute',
    marginLeft: -7,
    marginTop: -1.5,
  },
  timeText: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    minWidth: 40,
  },
  recordingPulse: {
    position: 'absolute',
    right: 8,
    width: 12,
    height: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pulseRing: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  dimmedRegion: {
    position: 'absolute',
    height: 7,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderRadius: 5,
  },
  selectedRegion: {
    position: 'absolute',
    height: 7,
    borderRadius: 5,
    opacity: 0.6,
  },
  trimHandle: {
    position: 'absolute',
    width: 20,
    height: 30,
    marginLeft: -10,
    marginTop: -11.5,
    borderRadius: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  handleLine: {
    width: 3,
    height: 20,
    borderRadius: 1.5,
  },
});