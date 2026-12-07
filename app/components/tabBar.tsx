import { MaterialSymbol, MaterialSymbolName } from './materialSymbols';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSegments } from 'expo-router';
import { createContext, useContext } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
// The row of tab icons, floating with no background
const PILL_HEIGHT = 60;
const PILL_PADDING = 0;
// Each icon's tap area. Narrower than a third of the row, so the icons
// spread out toward the edges; still well over the 44pt minimum tap size.
const TAB_WIDTH = 64;
// How much closer together the icons sit than fully spread out (0.05 = 5%)
const ICONS_CLOSER = 0.05;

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
                // Pulls the outer icons in so the icons are ICONS_CLOSER
                // closer together than spread across the full row
                paddingHorizontal: ((pillWidth - TAB_WIDTH) * ICONS_CLOSER) / 2,
                // Floats just above the home indicator
                bottom: pillBottom(insets.bottom),
            }]}
        >
            {/* No background: just the icons. (The faint panel with the
                music wave on its edges was tabWave.tsx's PillWave.) */}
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
    // Icons spread across the album art's width: the outer two sit near its
    // edges, the middle one in the center. (Was three equal thirds with 8pt
    // padding, which kept the outer icons ~60pt in from the edges.)
    bar: {
        position: 'absolute',
        height: PILL_HEIGHT,
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingHorizontal: PILL_PADDING,
    },
    tab: {
        width: TAB_WIDTH,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
