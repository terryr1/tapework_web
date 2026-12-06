import { Image } from 'expo-image';
import { ReactNode } from 'react';
import { StatusBar, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccentColor } from '../components/ColorContext';
import { getLuminance } from '../constants';

type Props = {
    style?: StyleProp<ViewStyle>;
    leftContent: ReactNode;
    rightContent: ReactNode;
    centerContent: ReactNode;
    backgroundImageSource: string;
};

// Art of the song currently playing in the feed. A screen whose own image
// URL is still empty (e.g. the artist page while its clips download) shows
// this instead of a blank frame. Only the feed sets it, so screens with
// their own fixed image (profile, recorder) can't overwrite it.
let fallbackBackground = '';

export const setFallbackBackground = (uri: string) => {
    if (uri) {
        fallbackBackground = uri;
    }
};

export default function Header(props: Props) {
    const { accentColor, updateAccentColor } = useAccentColor();
    const insets = useSafeAreaInsets();

    const background = props.backgroundImageSource || fallbackBackground;

    return (
        <View style={[styles.container, props.style]}>
            <StatusBar barStyle={getLuminance(accentColor) > 100 ? 'dark-content' : 'light-content'}></StatusBar>
            <View
                style={{
                    position: 'absolute',
                    width: '100%',
                    height: 1000,
                    marginTop: 0,
                    backgroundColor: 'rgb(10,10,10)',
                }}>
                {background ? (
                    <Image
                        source={{ uri: background }}
                        cachePolicy="memory-disk"
                        transition={0}
                        contentFit="cover"
                        style={StyleSheet.absoluteFill}
                    />
                ) : null}
                <View
                    style={{
                        flex: 1, // Ensures the overlay fills the background area
                        backgroundColor: 'rgba(0,0,0,.8)', // Set the transparent color here
                        justifyContent: 'center',
                        alignItems: 'center',
                    }}
                ></View>
            </View>
            <View style={[styles.topSection, { paddingTop: insets.top + 8 }]}>
                <View style={[styles.slot, { alignItems: 'flex-start' }]}>
                    {props.leftContent}
                </View>
                <View style={[styles.slot, { alignItems: 'center' }]}>
                    {props.centerContent}
                </View>
                <View style={[styles.slot, { alignItems: 'flex-end' }]}>
                    {props.rightContent}
                </View>
            </View>
        </View>
    );

}

const styles = StyleSheet.create({
    container: {
        flex: 1, // This ensures the View takes up the entire screen
        justifyContent: 'space-between', // Centers content vertically
        alignItems: 'center', // Centers content horizontally
    },

    options: {
        flex: 1, // This ensures the View takes up the entire screen
        alignItems: 'flex-start', // Centers content horizontally
        gap: 10,
        marginLeft: '8%',
    },
    topSection: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        // 7.5% in from each side: lines the left icon up with the left edge
        // of the album art (85% wide, centered) and the song lists, and
        // gives the right icon the same space from its edge
        width: '85%',
        marginTop: 0,
        zIndex: 20,
    },
    // Every slot is the same 44pt-tall row so icons and titles share a center line
    slot: {
        width: '33%',
        minHeight: 44,
        justifyContent: 'center',
    },
    optionName: {
        color: 'white',
        fontSize: 20,
        marginBottom: 20,
        letterSpacing: 0.5,
        padding: 6,
        borderRadius: 6,
        textAlign: 'center',
        maxWidth: '90%', // keep it from overflowing horizontally
        // backgroundColor: 'rgba(20,20,20,1)',
        // borderRadius: 5,
        // padding: 5
    },
});
