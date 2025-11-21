import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, G, Text as SvgText } from 'react-native-svg';

interface ReelProps {
  size?: number;
  isPlaying: boolean;
  speed?: 'left' | 'right'; // left is faster (15s), right is slower (20s)
}

const Reel: React.FC<ReelProps> = ({ size = 70, isPlaying, speed = 'left' }) => {
  const rotation = useSharedValue(0);
  const duration = speed === 'left' ? 15000 : 20000; // 15s or 20s

  React.useEffect(() => {
    if (isPlaying) {
      rotation.value = withRepeat(
        withTiming(360, {
          duration: duration,
          easing: Easing.linear,
        }),
        -1,
        false
      );
    } else {
      rotation.value = withTiming(0, { duration: 500 });
    }
  }, [isPlaying, duration]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  // Position letters around the circle
  const text = 'tapework';
  const letters = text.split('');
  const angleStep = 20; // degrees between letters

  return (
    <Animated.View style={[styles.reelContainer, { width: size, height: size }, animatedStyle]}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {/* Main black circle */}
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={size / 2}
          fill="black"
        />

        {/* Text letters */}
        <G>
          {letters.map((letter, index) => {
            const angle = index * angleStep;
            const radians = (angle * Math.PI) / 180;
            const radius = size / 2 - 8; // Distance from center
            const x = size / 2 + radius * Math.sin(radians);
            const y = size / 2 - radius * Math.cos(radians);

            return (
              <SvgText
                key={index}
                x={x}
                y={y}
                fontSize="8"
                fill="white"
                fontWeight="700"
                fontFamily="Courier New, monospace"
                textAnchor="middle"
                alignmentBaseline="middle"
                rotation={angle}
                origin={`${x}, ${y}`}
              >
                {letter}
              </SvgText>
            );
          })}
        </G>

        {/* Center hole */}
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={size / 2 * 0.35}
          fill="rgb(20,20,20)"
        />
      </Svg>
    </Animated.View>
  );
};

interface SpinningReelsProps {
  isPlaying: boolean;
  reelSize?: number;
  leftPosition?: { top: number; left: number };
  rightPosition?: { top: number; right: number };
  style?: StyleProp<ViewStyle>;
}

const SpinningReels: React.FC<SpinningReelsProps> = ({
  isPlaying,
  reelSize = 70,
  leftPosition = { top: 75, left: 65 },
  rightPosition = { top: 75, right: 65 },
  style
}) => {
  return (
    <>
      {/* Left reel (faster) */}
      <View style={[styles.reelAbsolute, leftPosition, style]}>
        <Reel size={reelSize} isPlaying={isPlaying} speed="left" />
      </View>

      {/* Right reel (slower) */}
      <View style={[styles.reelAbsolute, rightPosition, style]}>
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
