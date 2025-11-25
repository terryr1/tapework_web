import Ionicons from '@expo/vector-icons/Ionicons';
import Color from 'color';
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useAccentColor } from './ColorContext';

type Props = {
    style?: StyleProp<ViewStyle>;
    onPlayChange: Function;
    onRecord: Function;
    onNext: Function;
    onPrev: Function;
    onAdd: Function;
    isPlaying: boolean;
};

const recorderColor = Color('red').desaturate(.3).hex();
const buttonColor = 'rgba(255,255,255,.75)';

export default function PlayerControls(props: Props) {
      const { accentColor, updateAccentColor } = useAccentColor();

    return (
        <View style={[styles.controls, props.style]}>
            <TouchableOpacity onPress={() => props.onRecord()}>
                <View style={styles.recorderButton}>
                    <Ionicons name="ellipse" size={42} color={accentColor} />
                    <Ionicons name="recording" size={24} color={accentColor} style={{ position: 'absolute' }} />
                </View>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => props.onPrev()}>
                <Ionicons name="play-skip-back-circle" size={42} color={buttonColor} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => props.onPlayChange()}>
                {props.isPlaying ? (<Ionicons name="pause-circle" size={75} color={'white'} />) :
                    (<Ionicons name="play-circle" size={75} color={'white'} />)}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => props.onNext()}>
                <Ionicons name="play-skip-forward-circle" size={42} color={buttonColor} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => props.onAdd()}>
                <Ionicons name="add-circle" size={42} color={buttonColor} />
            </TouchableOpacity>
        </View>
    );

}

const styles = StyleSheet.create({
    controls: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        width: '85%',
        alignItems: 'center',
        zIndex: 50,
        marginBottom: 10
    },
    recorderButton: {
        width: 42,
        height: 42,
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center'
    }
});
