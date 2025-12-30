import { ReactNode } from 'react';
import { ImageBackground, StatusBar, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useAccentColor } from '../components/ColorContext';
import { getLuminance } from '../constants';

type Props = {
    style?: StyleProp<ViewStyle>;
    leftContent: ReactNode;
    rightContent: ReactNode;
    centerContent: ReactNode;
    backgroundImageSource: string;
};

export default function Header(props: Props) {
    const { accentColor, updateAccentColor } = useAccentColor();

    return (
        <View style={[styles.container, props.style]}>
            <StatusBar barStyle={getLuminance(accentColor) > 100 ? 'dark-content' : 'light-content'}></StatusBar>
            <ImageBackground source={{ uri: props.backgroundImageSource }} // ➡️ Use 'source' prop for the image URI
                blurRadius={0}
                style={{
                    position: 'absolute',
                    width: '100%',
                    height: 1000,
                    marginTop: 0,
                }}>
                <View
                    style={{
                        flex: 1, // Ensures the overlay fills the ImageBackground area
                        backgroundColor: 'rgba(0,0,0,.8)', // Set the transparent color here
                        justifyContent: 'center',
                        alignItems: 'center',
                    }}
                ></View>
            </ImageBackground>
            <View style={styles.topSection}>
                <View style={{ width: '33%', alignItems: 'flex-start' }}>
                    {props.leftContent}
                </View>
                <View style={{ width: '33%', alignItems: 'center' }}>
                    {props.centerContent}
                </View>
                <View style={{ width: '33%', alignItems: 'flex-end' }}>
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
        width: '90%',
        // height: '20%',
        // marginBottom: 30,
        // backgroundColor: 'rgb(40,40,40)'
        marginTop: 0,
        paddingTop: 80,
        zIndex: 20,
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
