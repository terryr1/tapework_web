import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import ReanimatedSwipeable, { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { MaterialSymbol } from './materialSymbols';

// Width of the red delete button revealed by swiping
const ACTION_WIDTH = 72;

type Props = {
    children: React.ReactNode;
    // Deletes the row. Tapping the revealed button calls it straight away
    // (no confirmation). Resolve false if it failed, to close the row again.
    onDelete: () => Promise<boolean>;
    enabled?: boolean;
    containerStyle?: StyleProp<ViewStyle>;
};

/** A row that swipes left to reveal a delete button */
export default function SwipeToDelete({ children, onDelete, enabled = true, containerStyle }: Props) {
    const swipeable = useRef<SwipeableMethods>(null);
    const [deleting, setDeleting] = useState(false);

    if (!enabled) return <>{children}</>;

    const remove = async () => {
        if (deleting) return;
        setDeleting(true);
        const ok = await onDelete().catch(() => false);
        // On success the row leaves the list; otherwise slide it back
        if (!ok) {
            setDeleting(false);
            swipeable.current?.close();
        }
    };

    return (
        <ReanimatedSwipeable
            ref={swipeable}
            friction={1.5}
            rightThreshold={ACTION_WIDTH / 2}
            overshootRight={false}
            containerStyle={containerStyle}
            renderRightActions={(_progress, translation) => (
                <DeleteAction translation={translation} deleting={deleting} onPress={remove} />
            )}
        >
            {children}
        </ReanimatedSwipeable>
    );
}

function DeleteAction({ translation, deleting, onPress }: {
    translation: SharedValue<number>;
    deleting: boolean;
    onPress: () => void;
}) {
    // Slides in from the right edge with the row, so it never shows through
    // the (see-through) row while dragging
    const style = useAnimatedStyle(() => ({
        transform: [{ translateX: Math.max(0, ACTION_WIDTH + translation.value) }],
    }));
    return (
        <Animated.View style={[styles.action, style]}>
            <Pressable
                style={styles.button}
                onPress={onPress}
                disabled={deleting}
                accessibilityRole="button"
                accessibilityLabel="Delete tape"
                hitSlop={6}
            >
                {deleting
                    ? <ActivityIndicator color="#fff" />
                    : <MaterialSymbol name="delete" size={24} color="#fff" />}
            </Pressable>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    action: {
        width: ACTION_WIDTH,
        paddingLeft: 8,
    },
    button: {
        flex: 1,
        backgroundColor: '#FF2400',
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
