import Ionicons from '@expo/vector-icons/Ionicons';
import Color from 'color';
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import { primaryColor } from '../constants';
import { useAccentColor } from './ColorContext';
import Visualizer from './visualizer';

type Props = {
    style?: StyleProp<ViewStyle>;
    onPlayChange: Function;
    onRecord: Function;
    onNext: Function;
    onPrev: Function;
    onAdd: Function;
    isPlaying: boolean;
    isRecording: boolean;
    heights: Array<number>,
    currentTime: number,
    duration: number,
};

const recorderColor = Color('red').desaturate(.3).hex();
const buttonColor = 'rgb(60,60,60,1)';

//FC3D39
export default function PlayerControls(props: Props) {
    const { accentColor, updateAccentColor } = useAccentColor();

    return (
        <View style={[styles.container, props.style]}>
            <Visualizer
                style={{ bottom: 20, zIndex: 0, position: 'absolute', width: '55%', pointerEvents: 'none' }}
                heights={props.heights}
                duration={props.duration}
                currentTime={props.currentTime}
            />
            <View style={styles.controls}>
            <TouchableOpacity onPress={() => props.onRecord()}>
                <View style={styles.recorderButton}>
                    {props.isRecording ? <Ionicons name="stop-circle-outline" size={42} color={recorderColor} /> : <Ionicons name="ellipse" size={42} color={recorderColor} />}
                </View>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => props.onPrev()}>
                <Ionicons name="play-skip-back-circle" size={42} color={buttonColor} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => props.onPlayChange()}>
                {props.isPlaying ? (<Ionicons name="pause-circle" size={75} color={primaryColor} />) :
                    (<Ionicons name="play-circle" size={75} color={primaryColor} />)}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => props.onNext()}>
                <Ionicons name="play-skip-forward-circle" size={42} color={buttonColor} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => props.onAdd()}>
                <Ionicons name="add-circle" size={42} color={buttonColor} />
            </TouchableOpacity>
            </View>
        </View>
    );

}

const styles = StyleSheet.create({
    container: {
        width: '100%',
        alignItems: 'center',
    },
    controls: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        width: '85%',
        alignItems: 'center',
        zIndex: 50,
        marginBottom: 0
    },
    recorderButton: {
        width: 42,
        height: 42,
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center'
    }
});
