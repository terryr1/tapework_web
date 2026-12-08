import { MaterialSymbol, MaterialSymbolName } from './materialSymbols';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSegments } from 'expo-router';
import { createContext, useContext } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PillWave, WAVE_MAX_HEIGHT } from './tabWave';

// The floating bar
const PILL_HEIGHT = 60;
// A faint white panel, the same as the highlight behind the current song in
// the artist page list (artist.tsx `songRowCurrent`)
const BAR_COLOR = 'rgba(255,255,255,0.07)';
// Corner radius (the album art uses 5)
const PILL_RADIUS = 20;
// Room around the bar for the wave's crests
const WAVE_MARGIN = WAVE_MAX_HEIGHT + 2;
const PILL_PADDING = 8;

// The pill's top sits where the top of a standard iOS tab bar would be: a
// 49pt row above the home indicator. Never closer to the bottom than
// PILL_MIN_BOTTOM (phones without a home indicator).
const STANDARD_TAB_BAR_ROW = 49;
const PILL_MIN_BOTTOM = 10;
// ~26pt icons, a touch larger than Spotify's / Apple's ~25pt (Material
// Symbols fill about 800/960 of their box)
const TAB_ICON_SIZE = 31;
// Space between the bottom of the player controls and the top of the tab bar
const CONTROLS_GAP_ABOVE_TAB_BAR = 36;

// Set by the tabs layout, so screens inside a tab know a tab bar covers the
// bottom of the screen. false outside the tabs (e.g. the recorder).
export const TabBarContext = createContext<boolean>(false);

/**
 * Bottom padding for the player controls. With the tab bar, the controls sit
 * just above it; without it, above the home indicator as before.
 * The sign-in screen copies the feed's layout, so it passes inTabs: true.
 */
export const controlsBottomPadding = (insetBottom: number, inTabs: boolean) =>
    inTabs
        ? pillBottom(insetBottom) + PILL_HEIGHT + CONTROLS_GAP_ABOVE_TAB_BAR
        : insetBottom + 40;

/** Space between the floating pill and the bottom of the screen */
const pillBottom = (insetBottom: number) =>
    Math.max(insetBottom + STANDARD_TAB_BAR_ROW - PILL_HEIGHT, PILL_MIN_BOTTOM);

const TAB_NAMES = ['feed', 'liked', 'me'] as const;

/**
 * Path to the artist page or recorder inside the current tab, so opening
 * them keeps the tab bar and the tab you were in. Outside the tabs it falls
 * back to the full-screen pages.
 */
export function useTabPath() {
    const segments = useSegments() as string[];
    // e.g. ['(tabs)', 'liked', 'artist']
    const tab = TAB_NAMES.find((name) => segments[1] === name);
    // Typed as the /pages/... routes so callers can use it as a `pathname`
    // with params; the /feed/artist etc. routes take the same params.
    return <P extends 'artist' | 'recorder'>(page: P) =>
        (tab ? `/${tab}/${page}` : `/pages/${page}`) as `/pages/${P}`;
}

export function useControlsBottomPadding() {
    const insets = useSafeAreaInsets();
    const inTabs = useContext(TabBarContext);
    return controlsBottomPadding(insets.bottom, inTabs);
}

// Material Symbols, like the header icons: filled when selected, outline
// otherwise
type TabIcon = { label: string; icon: MaterialSymbolName };

const TAB_ICONS: Record<string, TabIcon> = {
    feed: { label: 'Feed', icon: 'home' },
    // Your saved songs, a music library; the heart stays for the like button
    liked: { label: 'Liked', icon: 'library_music' },
    me: { label: 'You', icon: 'person' },
};

/**
 * A floating row of tab icons near the bottom of the screen, lined up with
 * the album art, with no background. White icons: filled for the selected
 * tab, outline for the others.
 */
export function TapeTabBar({ state, navigation }: BottomTabBarProps) {
    const insets = useSafeAreaInsets();
    const { width } = useWindowDimensions();
    // Same side margins as the album art (85% wide, centered)
    const pillWidth = width * 0.85;

    return (
        <View
            style={[styles.bar, {
                width: pillWidth,
                left: (width - pillWidth) / 2,
                // Floats just above the home indicator
                bottom: pillBottom(insets.bottom),
            }]}
        >
            {/* The bar itself: a faint panel whose edges move with the music.
                Drawn across the full row, outside the icons' padding. */}
            <View style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
                <PillWave
                    width={pillWidth}
                    height={PILL_HEIGHT}
                    radius={PILL_RADIUS}
                    margin={WAVE_MARGIN}
                    color={BAR_COLOR}
                />
            </View>
            {state.routes.map((route, index) => {
                const tab = TAB_ICONS[route.name];
                if (!tab) return null;
                const focused = state.index === index;

                return (
                    <Pressable
                        key={route.key}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: focused }}
                        accessibilityLabel={tab.label}
                        style={styles.tab}
                        onPress={() => {
                            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                            if (!focused && !event.defaultPrevented) {
                                navigation.navigate(route.name);
                            }
                        }}
                    >
                        <MaterialSymbol name={tab.icon} filled={focused} size={TAB_ICON_SIZE} color="#fff" />
                    </Pressable>
                );
            })}
        </View>
    );
}

const styles = StyleSheet.create({
    // Three equal thirds across the bar, each icon centered in its third
    bar: {
        position: 'absolute',
        height: PILL_HEIGHT,
        flexDirection: 'row',
        paddingHorizontal: PILL_PADDING,
    },
    tab: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
