import React, { useRef, useState } from 'react';
import { PanResponder, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Text } from './text';

// Picks the part of a take to keep: a start and an end handle, at most
// `maxLength` apart. Dragging one handle past the limit pulls the other
// along; dragging inside the selection moves it whole.
// The bar spans the whole tape (`span`: your take or the layers under it,
// whichever is longer), so the playhead runs across all of it; the handles
// only move within your take. Looks like the playback bar: a 6pt track,
// the kept part filled in white, and past the end of your take the track is
// fainter (only the layers under it play there).

type Props = {
  duration: number; // your whole take, seconds (the handles stay within it)
  span?: number; // the bar's length, seconds: the whole tape (at least duration)
  start: number;
  end: number;
  maxLength: number; // longest selection, seconds
  minLength?: number; // shortest selection, seconds
  // While dragging (for the labels) and on release (to cut the take)
  onChange: (start: number, end: number) => void;
  onChangeEnd: (start: number, end: number) => void;
  // Where the tape is playing, seconds from its start, for a playhead
  playhead?: number;
  // Recording over layers: the start stays at 0:00 (your take stays lined up
  // with them) and only the end handle shows; any drag moves the end
  fixedStart?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Same touch area as the playback bar (Apple's 44pt minimum)
const TOUCH_HEIGHT = 44;
// A touch this close to a handle grabs it
const HANDLE_GRAB = 22;

type Grab = 'start' | 'end' | 'move';

// The bar's length: the whole tape, never shorter than your take
const spanOf = (p: { duration: number; span?: number }) =>
  Math.max(p.span ?? 0, p.duration, 0.001);

export default function TakeWindowSlider(props: Props) {
  const [width, setWidth] = useState(0);
  const minLength = props.minLength ?? 1;

  // The PanResponder is made once, so it reads current values from refs
  const latest = useRef(props);
  latest.current = props;
  const widthRef = useRef(0);
  widthRef.current = width;
  const drag = useRef({ grab: 'move' as Grab, x0: 0, start0: 0, end0: 0, start: 0, end: 0 }).current;

  // Clamp a selection to the take, the longest and shortest lengths. `moved`
  // is the handle the finger has: the other one gives way.
  const fit = (start: number, end: number, moved: Grab) => {
    const { duration, maxLength } = latest.current;
    const longest = Math.min(maxLength, duration);
    const shortest = Math.min(minLength, duration);
    if (moved === 'move') {
      const length = end - start;
      const s = Math.min(Math.max(start, 0), duration - length);
      return [s, s + length];
    }
    if (moved === 'start') {
      let s = Math.min(Math.max(start, 0), duration - shortest);
      let e = Math.max(end, s + shortest);
      if (e - s > longest) e = s + longest;
      return [s, Math.min(e, duration)];
    }
    let e = Math.max(Math.min(end, duration), shortest);
    let s = Math.min(start, e - shortest);
    if (e - s > longest) s = e - longest;
    return [Math.max(s, 0), e];
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !latest.current.disabled,
      onMoveShouldSetPanResponder: () => !latest.current.disabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        const { duration, start, end } = latest.current;
        const span = spanOf(latest.current);
        const w = widthRef.current;
        if (w <= 0 || duration <= 0) return;
        const x = evt.nativeEvent.locationX;
        const startX = (start / span) * w;
        const endX = (end / span) * w;
        // Nearest handle if close enough, else move the selection (or, outside
        // it, bring the nearer handle to the finger)
        // (Fixed start: only the end can be grabbed)
        const toStart = latest.current.fixedStart ? Infinity : Math.abs(x - startX);
        const toEnd = Math.abs(x - endX);
        if (latest.current.fixedStart) {
          drag.grab = 'end';
        } else if (Math.min(toStart, toEnd) <= HANDLE_GRAB) {
          drag.grab = toStart <= toEnd ? 'start' : 'end';
        } else if (x > startX && x < endX) {
          drag.grab = 'move';
        } else {
          drag.grab = x < startX ? 'start' : 'end';
        }
        drag.x0 = x;
        drag.start0 = start;
        drag.end0 = end;
        drag.start = start;
        drag.end = end;
        if (drag.grab !== 'move' && Math.min(toStart, toEnd) > HANDLE_GRAB) {
          // Jump the handle to the touch (no further than your take's end)
          const t = (x / w) * span;
          const [s, e] = drag.grab === 'start' ? fit(t, end, 'start') : fit(start, t, 'end');
          drag.start = s; drag.end = e;
          drag.start0 = s; drag.end0 = e; drag.x0 = x;
          latest.current.onChange(s, e);
        }
      },
      onPanResponderMove: (_, gesture) => {
        const { duration } = latest.current;
        const w = widthRef.current;
        if (w <= 0 || duration <= 0) return;
        const dt = (gesture.dx / w) * spanOf(latest.current);
        const [s, e] = drag.grab === 'move'
          ? fit(drag.start0 + dt, drag.end0 + dt, 'move')
          : drag.grab === 'start'
            ? fit(drag.start0 + dt, drag.end0, 'start')
            : fit(drag.start0, drag.end0 + dt, 'end');
        drag.start = s; drag.end = e;
        latest.current.onChange(s, e);
      },
      onPanResponderRelease: () => {
        latest.current.onChangeEnd(drag.start, drag.end);
      },
      onPanResponderTerminate: () => {
        latest.current.onChangeEnd(drag.start, drag.end);
      },
    }),
  ).current;

  const span = spanOf(props);
  const startX = (props.start / span) * width;
  const endX = (props.end / span) * width;
  // Your take's end on the bar: past it, only the layers under it play
  const takeEndX = (props.duration / span) * width;
  const playheadX = props.playhead !== undefined && props.playhead >= 0 && props.playhead <= span
    ? (props.playhead / span) * width
    : null;

  return (
    <View style={[styles.wrapper, props.disabled && styles.disabled, props.style]}>
      <Text style={styles.timeText}>{formatTime(props.start)}</Text>

      <View
        style={styles.touchArea}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        accessibilityRole="adjustable"
        accessibilityLabel={`Keeping ${formatTime(props.start)} to ${formatTime(props.end)}`}
        {...panResponder.panHandlers}
      >
        <View pointerEvents="none" style={styles.track}>
          {/* Past your take: the layers under it, fainter */}
          {takeEndX < width - 0.5 && (
            <View style={[styles.layersOnly, { left: takeEndX, width: width - takeEndX }]} />
          )}
          {/* The part that's kept */}
          <View style={[styles.selected, { left: startX, width: Math.max(endX - startX, 0) }]} />
          {playheadX !== null && (
            <View style={[styles.playhead, { transform: [{ translateX: playheadX }] }]} />
          )}
          {!props.fixedStart && (
            <View style={[styles.handle, { transform: [{ translateX: startX }] }]} />
          )}
          <View style={[styles.handle, { transform: [{ translateX: endX }] }]} />
        </View>
      </View>

      <Text style={[styles.timeText, { textAlign: 'right' }]}>{formatTime(props.end)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    justifyContent: 'space-between',
  },
  disabled: {
    opacity: 0.5,
  },
  touchArea: {
    flex: 1,
    height: TOUCH_HEIGHT,
    justifyContent: 'center',
  },
  layersOnly: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderTopRightRadius: 5,
    borderBottomRightRadius: 5,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  track: {
    height: 6,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,.25)',
  },
  selected: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: 'white',
  },
  handle: {
    position: 'absolute',
    top: -7,
    left: -3,
    height: 20,
    width: 6,
    borderRadius: 3,
    backgroundColor: 'white',
  },
  // Same shape and place as the playback bar's head (playbackProgressBar.tsx),
  // in red
  playhead: {
    position: 'absolute',
    bottom: -4,
    left: -2.5,
    height: 15,
    width: 5,
    borderRadius: 5,
    backgroundColor: '#FF2400',
  },
  timeText: {
    color: 'white',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    minWidth: 40,
  },
});
