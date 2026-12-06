import React from 'react';
import { StyleSheet, View } from 'react-native';
import { BoldText } from './text';

/**
 * The small "E" square music apps put next to explicit songs. `on`: solid
 * (explicit); off: a dim version, for the recorder's toggle.
 */
export default function ExplicitBadge({ on = true }: { on?: boolean }) {
    return (
        <View
            style={[styles.badge, on ? styles.on : styles.off]}
            accessibilityLabel={on ? 'Explicit' : undefined}
        >
            <BoldText style={[styles.letter, on ? styles.letterOn : styles.letterOff]}>E</BoldText>
        </View>
    );
}

const styles = StyleSheet.create({
    badge: {
        width: 14,
        height: 14,
        borderRadius: 3,
        alignItems: 'center',
        justifyContent: 'center',
    },
    on: {
        backgroundColor: 'rgba(255,255,255,0.75)',
    },
    off: {
        backgroundColor: 'rgba(255,255,255,0.25)',
    },
    letter: {
        fontSize: 10,
        lineHeight: 12,
    },
    letterOn: {
        color: '#000',
    },
    letterOff: {
        color: 'rgba(0,0,0,0.6)',
    },
});
