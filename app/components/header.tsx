import Ionicons from '@expo/vector-icons/Ionicons';
import { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useAccentColor } from '../components/ColorContext';
import DotGrid from '../components/dotGrid';
import Visualizer from '../components/visualizer';
import { addAlpha } from '../constants';

type Props = {
    style?: StyleProp<ViewStyle>;
    leftContent: ReactNode;
    rightContent: ReactNode;
    centerContent: ReactNode;
    heights: Array<number>,
    currentTime: number,
    duration: number,
};

export default function Header(props: Props) {
    const { accentColor, updateAccentColor } = useAccentColor();

    return (
        <View style={[styles.container, props.style]}>
            <DotGrid colors={[addAlpha(accentColor, .5), "rgba(25,25,25,0)"]} rows={45} style={{ zIndex: 0 }} />
            <View style={styles.topSection}>
                <View style={styles.options}>
                    {props.leftContent}
                </View>
                <View>
                    {props.centerContent}
                </View>
                <View style={{ flexDirection: 'column', gap: 25, marginRight: '10%' }}>
                    {props.rightContent}
                </View>
            </View>

            {/* this just adds circles to the edges of the visualizer so it looks rounded at the ends of the line, should prob do in the visualizer */}
            <Ionicons name="ellipse" size={8} color={'white'} style={{ marginTop: 135.5, marginLeft: 310, position: 'absolute', zIndex: 100 }} />
            <Ionicons name="ellipse" size={8} color={'white'} style={{ marginTop: 135.5, marginRight: 310, position: 'absolute', zIndex: 100 }} />

            <Visualizer 
            style={{ marginTop: 75, zIndex: 30, position: 'absolute', width: '80%', }}
             heights={props.heights}
              duration={props.duration} 
              currentTime={props.currentTime} 
              />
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
        marginLeft: '10%',
    },
    topSection: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        width: '100%',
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
