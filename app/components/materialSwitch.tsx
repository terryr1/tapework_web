import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet } from 'react-native';
import { MaterialSymbol } from './materialSymbols';

/**
 * Google's Material 3 switch (m3.material.io/components/switch), drawn in
 * React Native so it looks the same on iPhone and Android:
 * - off: outlined track, small grey thumb
 * - on: filled track in the app red, large white thumb with a check
 * Sizes from the Material 3 spec: 52x32 track, 16pt thumb off, 24pt on.
 */

const TRACK_WIDTH = 52;
const TRACK_HEIGHT = 32;
const BORDER = 2;
const THUMB_OFF = 16;
const THUMB_ON = 24;
const ACCENT = '#FF2400';

type Props = {
    value: boolean;
    onValueChange: (value: boolean) => void;
    disabled?: boolean;
    accessibilityLabel?: string;
};

export default function MaterialSwitch({ value, onValueChange, disabled, accessibilityLabel }: Props) {
    const progress = useRef(new Animated.Value(value ? 1 : 0)).current;

    useEffect(() => {
        Animated.timing(progress, {
            toValue: value ? 1 : 0,
            duration: 200,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false, // animates colors and sizes
        }).start();
    }, [value]);

    const thumbSize = progress.interpolate({ inputRange: [0, 1], outputRange: [THUMB_OFF, THUMB_ON] });
    // Thumb centered vertically, at the left or right inside the track
    const inner = TRACK_HEIGHT - BORDER * 2;
    const offLeft = (inner - THUMB_OFF) / 2;
    const onLeft = TRACK_WIDTH - BORDER * 2 - (inner - THUMB_ON) / 2 - THUMB_ON;
    const thumbLeft = progress.interpolate({ inputRange: [0, 1], outputRange: [offLeft, onLeft] });
    const thumbTop = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [(inner - THUMB_OFF) / 2, (inner - THUMB_ON) / 2],
    });

    return (
        <Pressable
            onPress={() => onValueChange(!value)}
            disabled={disabled}
            hitSlop={8}
            accessibilityRole="switch"
            accessibilityState={{ checked: value, disabled }}
            accessibilityLabel={accessibilityLabel}
            style={{ opacity: disabled ? 0.38 : 1 }}
        >
            <Animated.View
                style={[
                    styles.track,
                    {
                        backgroundColor: progress.interpolate({
                            inputRange: [0, 1],
                            outputRange: ['rgba(255,255,255,0.08)', ACCENT],
                        }),
                        borderColor: progress.interpolate({
                            inputRange: [0, 1],
                            outputRange: ['rgba(255,255,255,0.5)', ACCENT],
                        }),
                    },
                ]}
            >
                <Animated.View
                    style={[
                        styles.thumb,
                        {
                            width: thumbSize,
                            height: thumbSize,
                            borderRadius: THUMB_ON / 2,
                            left: thumbLeft,
                            top: thumbTop,
                            backgroundColor: progress.interpolate({
                                inputRange: [0, 1],
                                outputRange: ['rgba(255,255,255,0.5)', '#fff'],
                            }),
                        },
                    ]}
                >
                    {value && <MaterialSymbol name="check" size={16} color={ACCENT} />}
                </Animated.View>
            </Animated.View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    track: {
        width: TRACK_WIDTH,
        height: TRACK_HEIGHT,
        borderRadius: TRACK_HEIGHT / 2,
        borderWidth: BORDER,
    },
    thumb: {
        position: 'absolute',
        alignItems: 'center',
        justifyContent: 'center',
    },
});
