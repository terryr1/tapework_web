import React from 'react';
import { Dimensions, Image, ImageSourcePropType, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

type Props = {
    artUri: ImageSourcePropType;
    style?: StyleProp<ViewStyle>;
    widthPercentage: number;
    grayscale: boolean;
};

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function MixtapeArt(props: Props) {

    let drawWidth = SCREEN_WIDTH * props.widthPercentage;
    console.log(`uri: ${props.artUri}`);

    return (
        <View style={[styles.container, props.style]}>
            <Image
                source={props.artUri}
                style={{
                    resizeMode: "cover",
                    borderRadius: 40 * props.widthPercentage,
                    width: drawWidth,
                    height: drawWidth,
                    shadowColor: 'black',
                    shadowOffset: { width: -2, height: 4 },
                    shadowOpacity: 0.2,
                    shadowRadius: 3,
                }}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        // do NOT use flex:1 here if you want the canvas to keep its own size;
        // but keeping as-is from your original code — adjust if needed.
        shadowColor: '#000',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.3,
                shadowRadius: 8,
                // Android shadow (different API)
                elevation: 8,
    },
    loading: {
        width: 200,
        height: 125,
        backgroundColor: '#ddd',
    },
});