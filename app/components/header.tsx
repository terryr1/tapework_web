import Color from 'color';
import { ReactNode } from 'react';
import { StatusBar, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useAccentColor } from '../components/ColorContext';
import { getLuminance } from '../constants';

type Props = {
    style?: StyleProp<ViewStyle>;
    leftContent: ReactNode;
    rightContent: ReactNode;
    centerContent: ReactNode;
};

export default function Header(props: Props) {
    const { accentColor, updateAccentColor } = useAccentColor();

    return (
        <View style={[styles.container, props.style]}>
            <StatusBar barStyle={getLuminance(accentColor) > 150 ? 'dark-content' : 'light-content'}></StatusBar>
            <View style={{position: 'absolute', width: '100%', height: '400%', backgroundColor: Color(accentColor).desaturate(0).hex(), marginTop: 0}}></View>
            <View style={styles.topSection}>
                <View style={{width: '33%', alignItems: 'flex-start'}}>
                    {props.leftContent}
                </View>
                <View style={{width: '33%', alignItems: 'center'}}>
                    {props.centerContent}
                </View>
                <View style={{width: '33%', alignItems: 'flex-end'}}>
                    {props.rightContent}
                </View>
            </View>

            {/* this just adds circles to the edges of the visualizer so it looks rounded at the ends of the line, should prob do in the visualizer */}
            {/* <Ionicons name="ellipse" size={4} color={'white'} style={{ marginTop: 137.5, marginLeft: 310, position: 'absolute', zIndex: 100 }} />
            <Ionicons name="ellipse" size={4} color={'white'} style={{ marginTop: 137.5, marginRight: 310, position: 'absolute', zIndex: 100 }} /> */}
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
