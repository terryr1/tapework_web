import React, { useRef } from 'react';
import { PanResponder, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, G, Text as SvgText } from 'react-native-svg';
import { useGlobalAudioPlayer } from '../AudioPlayerContext';

// One full turn of the reel covers this much audio, both when scrubbing and
// during playback. The reel's angle is locked to the playhead through this
// ratio, so turning it by hand at the speed it spins on its own plays the
// song at normal speed.
const SECONDS_PER_REVOLUTION = 4;
// If the finger stops moving for this long, treat the reel as held still
const HOLD_STILL_MS = 120;
// How quickly the measured hand speed follows the finger. Longer = steadier
// pitch, shorter = more responsive.
const RATE_SMOOTHING_SECONDS = 0.08;

interface ReelProps {
  size?: number;
  isPlaying: boolean;
  speed?: 'left' | 'right'; // left is faster (15s), right is slower (20s)
  scrubbable?: boolean; // touch, hold and rotate to scrub the song
  // No song: spin it by hand and it coasts to a stop, without touching audio
  freeSpin?: boolean;
  // With freeSpin: turn steadily on its own, as a loading sign (sign-in)
  spinning?: boolean;
}

// How long a flicked free-spinning reel takes to lose most of its speed
const FREE_SPIN_DECAY_SECONDS = 0.9;

const Reel: React.FC<ReelProps> = ({ size = 70, isPlaying, speed = 'left', scrubbable = false, freeSpin = false, spinning = false }) => {
  const rotation = useSharedValue(0);
  const spinVelocity = useSharedValue(0); // degrees/sec, free spin only
  // Degrees per second of audio. Same mapping scrubbing uses, so the reel's
  // angle always corresponds to the playhead. The 'right' reel in
  // SpinningReels turns a bit slower, as before.
  const degreesPerSecond = (360 / SECONDS_PER_REVOLUTION) * (speed === 'left' ? 1 : 3 / 4);
  const player = useGlobalAudioPlayer();

  // --- Reel angle follows the playhead ---
  // The app polls the native playhead ~10x/sec. Each poll becomes an anchor;
  // between anchors the UI thread advances the reel at playback speed, then
  // eases out any error at the next anchor. No timers, so it can't drift.
  const playheadAnchor = useSharedValue(0); // seconds, from the latest poll
  const anchorSerial = useSharedValue(0); // bumped on every poll
  const following = useSharedValue(false); // playing and not being scrubbed
  const extrapolatedTime = useSharedValue(0); // UI-thread playhead estimate
  const seenSerial = useSharedValue(0);

  React.useEffect(() => {
    playheadAnchor.value = player.currentTime;
    anchorSerial.value = anchorSerial.value + 1;
  }, [player.currentTime]);

  React.useEffect(() => {
    following.value = isPlaying && !scrub.active;
  }, [isPlaying]);

  const scrubbingSV = useSharedValue(false); // finger is on the reel
  const spinningSV = useSharedValue(spinning);
  React.useEffect(() => {
    spinningSV.value = spinning;
  }, [spinning]);

  useFrameCallback((frame) => {
    'worklet';
    const dt = (frame.timeSincePreviousFrame ?? 16) / 1000;

    // Free spin: coast after a flick, slowing down like a real reel
    if (freeSpin) {
      // Loading: a steady turn at playback speed, easing in from rest (or
      // from a flick)
      if (spinningSV.value && !scrubbingSV.value) {
        spinVelocity.value += (degreesPerSecond - spinVelocity.value) * (1 - Math.exp(-dt / 0.3));
        rotation.value += spinVelocity.value * dt;
        return;
      }
      if (!scrubbingSV.value && spinVelocity.value !== 0) {
        rotation.value += spinVelocity.value * dt;
        spinVelocity.value *= Math.exp(-dt / FREE_SPIN_DECAY_SECONDS);
        if (Math.abs(spinVelocity.value) < 2) spinVelocity.value = 0;
      }
      return;
    }

    if (anchorSerial.value !== seenSerial.value) {
      seenSerial.value = anchorSerial.value;
      extrapolatedTime.value = playheadAnchor.value;
    } else if (following.value) {
      // Playing: advance between polls at normal speed
      extrapolatedTime.value += dt;
    }

    // While scrubbing, the finger drives the reel directly. Otherwise it
    // follows the playhead, paused or not, so a seek turns it to match.
    if (scrubbingSV.value) return;

    let target = extrapolatedTime.value * degreesPerSecond;
    // Only the angle on screen matters, so aim for the copy of the target
    // nearest the current angle: a seek or loop swings at most half a turn
    const current = rotation.value;
    target += Math.round((current - target) / 360) * 360;

    // Ease toward the target (~40ms), independent of frame rate
    const k = 1 - Math.exp(-dt / 0.04);
    rotation.value = current + (target - current) * k;
  });

  // PanResponder is created once, so it reads current values through refs
  const playerRef = useRef(player);
  playerRef.current = player;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const scrubbableRef = useRef(scrubbable || freeSpin);
  scrubbableRef.current = scrubbable || freeSpin;
  const freeSpinRef = useRef(freeSpin);
  freeSpinRef.current = freeSpin;

  const scrub = useRef({
    center: { x: 0, y: 0 },
    lastAngle: 0,
    time: 0,
    rate: 0,
    lastMoveAt: 0,
    startRotation: 0,
    totalDegrees: 0,
    handSpeed: 0, // degrees/sec, free spin only
    active: false,
    holdTimer: null as ReturnType<typeof setInterval> | null,
  }).current;

  const finishScrub = () => {
    if (!scrub.active) return;
    scrub.active = false;
    if (freeSpinRef.current) {
      // Let go: keep spinning at the hand's speed, unless it was held still
      const heldStill = Date.now() - scrub.lastMoveAt > HOLD_STILL_MS;
      spinVelocity.value = heldStill ? 0 : scrub.handSpeed;
      scrubbingSV.value = false;
      return;
    }
    if (scrub.holdTimer) {
      clearInterval(scrub.holdTimer);
      scrub.holdTimer = null;
    }
    playerRef.current.endScrub(scrub.time);
    // Hand the reel back to the playhead follower
    scrubbingSV.value = false;
    following.value = isPlayingRef.current;
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => scrubbableRef.current,
      onMoveShouldSetPanResponder: () => scrubbableRef.current,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        const { pageX, pageY, locationX, locationY } = evt.nativeEvent;
        const half = sizeRef.current / 2;
        // The touch target is the non-rotating wrapper, so location is unrotated
        scrub.center = { x: pageX - locationX + half, y: pageY - locationY + half };
        scrub.lastAngle = Math.atan2(pageY - scrub.center.y, pageX - scrub.center.x);
        scrub.lastMoveAt = Date.now();

        if (freeSpinRef.current) {
          // Catch the reel: stop any coasting and follow the finger
          scrub.active = true;
          scrubbingSV.value = true;
          spinVelocity.value = 0;
          scrub.startRotation = rotation.value;
          scrub.totalDegrees = 0;
          scrub.handSpeed = 0;
          return;
        }

        scrub.time = playerRef.current.currentTime;
        scrub.rate = 0;
        scrub.lastMoveAt = Date.now();
        scrub.active = true;

        // Take the reel from the playhead follower
        scrubbingSV.value = true;
        following.value = false;
        scrub.startRotation = rotation.value;
        scrub.totalDegrees = 0;

        playerRef.current.beginScrub();

        // Go silent when the finger holds the reel still, like a stopped record
        scrub.holdTimer = setInterval(() => {
          if (Date.now() - scrub.lastMoveAt > HOLD_STILL_MS && scrub.rate !== 0) {
            scrub.rate = 0;
            playerRef.current.scrubTo(scrub.time, 0);
          }
        }, 40);
      },
      onPanResponderMove: (evt) => {
        if (!scrub.active) return;
        const { pageX, pageY } = evt.nativeEvent;
        const dx = pageX - scrub.center.x;
        const dy = pageY - scrub.center.y;

        // Too close to the spindle to read a stable angle
        const minRadius = sizeRef.current * 0.15;
        if (dx * dx + dy * dy < minRadius * minRadius) return;

        // Screen y points down, so a positive angle change is clockwise = forward
        const angle = Math.atan2(dy, dx);
        let delta = angle - scrub.lastAngle;
        if (delta > Math.PI) delta -= 2 * Math.PI;
        else if (delta < -Math.PI) delta += 2 * Math.PI;
        scrub.lastAngle = angle;

        const now = Date.now();
        const dt = Math.max((now - scrub.lastMoveAt) / 1000, 0.008);
        scrub.lastMoveAt = now;

        if (freeSpinRef.current) {
          const deltaDegrees = (delta * 180) / Math.PI;
          const alpha = 1 - Math.exp(-dt / RATE_SMOOTHING_SECONDS);
          scrub.handSpeed += (deltaDegrees / dt - scrub.handSpeed) * alpha;
          scrub.totalDegrees += deltaDegrees;
          rotation.value = scrub.startRotation + scrub.totalDegrees;
          return;
        }

        const songLength = playerRef.current.duration;
        const previousTime = scrub.time;
        scrub.time = Math.min(
          Math.max(scrub.time + (delta / (2 * Math.PI)) * SECONDS_PER_REVOLUTION, 0),
          songLength
        );

        // Smooth the speed so small finger jitters don't make the pitch wobble
        // Smooth over time, not per event: touch events arrive unevenly, and a
        // fixed 50/50 blend made the pitch wobble with every jittery event.
        const instantRate = (scrub.time - previousTime) / dt;
        const alpha = 1 - Math.exp(-dt / RATE_SMOOTHING_SECONDS);
        scrub.rate = scrub.rate + (instantRate - scrub.rate) * alpha;

        scrub.totalDegrees += (delta * 180) / Math.PI;
        rotation.value = scrub.startRotation + scrub.totalDegrees;

        playerRef.current.scrubTo(scrub.time, scrub.rate);
      },
      onPanResponderRelease: () => finishScrub(),
      onPanResponderTerminate: () => finishScrub(),
    })
  ).current;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  return (
    <View style={{ width: size, height: size }} {...panResponder.panHandlers}>
    <Animated.View
      pointerEvents="none"
      // Rotate the face as one flattened image, like a printed label
      shouldRasterizeIOS
      renderToHardwareTextureAndroid
      style={[styles.reelContainer, { width: size, height: size }, animatedStyle]}>
      <ReelFace size={size} />
    </Animated.View>
    </View>
  );
};

/**
 * The printed face of the reel. Memoized so it's drawn once per size and
 * never redrawn during playback: only the view around it rotates.
 *
 * Each letter is drawn upright at the top of the reel, then its group is
 * rotated about the reel's center. That keeps every letter fixed at a
 * constant radius and angle, without the SVG rotation/origin/baseline props
 * that iOS handles inconsistently.
 */
const ReelFace = React.memo(({ size }: { size: number }) => {
  const letters = 'tapework'.split('');
  const angleStep = 20; // degrees between letters
  const fontSize = 8;
  const center = size / 2;
  const radius = size / 2 - 8; // distance from center to the middle of the letters
  // Baseline so the letter's middle sits on the radius (cap height ≈ 0.7em)
  const baselineY = center - radius + fontSize * 0.35;

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {/* Main black circle */}
      <Circle cx={center} cy={center} r={size / 2} fill="black" />

      {/* Printed label */}
      {letters.map((letter, index) => (
        <G key={index} transform={`rotate(${index * angleStep} ${center} ${center})`}>
          <SvgText
            x={center}
            y={baselineY}
            fontSize={fontSize}
            fill="white"
            fontWeight="700"
            fontFamily="Quicksand_600SemiBold"
            textAnchor="middle"
          >
            {letter}
          </SvgText>
        </G>
      ))}

      {/* Center hole */}
      <Circle cx={center} cy={center} r={size / 2 * 0.35} fill="rgb(20,20,20)" />
    </Svg>
  );
});

interface SpinningReelsProps {
  isPlaying: boolean;
  reelSize?: number;
  leftStyle: StyleProp<ViewStyle>;
  rightStyle: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
}

const SpinningReels: React.FC<SpinningReelsProps> = ({
  isPlaying,
  reelSize = 70,
  leftStyle,
  rightStyle,
  style
}) => {
  return (
    <>
      {/* Left reel (faster) */}
      <View style={[styles.reelAbsolute, leftStyle, style]}>
        <Reel size={reelSize} isPlaying={isPlaying} speed="left" />
      </View>

      {/* Right reel (slower) */}
      <View style={[styles.reelAbsolute, rightStyle, style]}>
        <Reel size={reelSize} isPlaying={isPlaying} speed="right" />
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  reelContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  reelAbsolute: {
    position: 'absolute',
  },
});

export default SpinningReels;
export { Reel };
