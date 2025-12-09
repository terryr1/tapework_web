import Ionicons from '@expo/vector-icons/Ionicons';
import Color from 'color';
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import { getLuminance } from '../constants';
import { useAccentColor } from './ColorContext';
import { ClipDetails } from './mixtape/mixtape';
import SongProgressBar from './progressBar';
import { BoldText, Text } from './text';

type Player = {
    currentTime: number;
    duration: number;
    seekTo: (position: number) => void;
}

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
    player: Player,
    clip: ClipDetails
};

const recorderColor = '#FF2400' //#FC3158;

//FC3D39
export default function PlayerControls(props: Props) {
    const { accentColor, updateAccentColor, textColor } = useAccentColor();

    const buttonColor = getLuminance(accentColor) > 150 ? 'rgb(0,0,0,.75)' : 'rgb(255,255,255,.75)';
    const playColor = getLuminance(accentColor) > 150 ? 'rgb(0,0,0)' : 'rgb(255,255,255)';

    const player = props.player;

    return (
        <View style={[styles.container, props.style]}>
            {/* <Visualizer
                style={{ bottom: 20, zIndex: 0, position: 'absolute', width: '55%', pointerEvents: 'none' }}
                heights={props.heights}
                duration={props.duration}
                currentTime={props.currentTime}
            /> */}
            <SongProgressBar
                progress={player.currentTime / player.duration} // 60% through the song
                onSeek={(position) => {
                    player.seekTo(position * player.duration);
                }}
                textColor={buttonColor}
                trackColor={buttonColor}
                progressColor={playColor}
                thumbColor={playColor}
                duration={player.duration > 0 ? player.duration : 0}
                currentTime={player.currentTime}
                style={{ zIndex: 100, marginLeft: '7.5%', width: '85%', position: 'absolute', marginTop: 100 }}
            />
            <View style={styles.songContainer}>
                <BoldText style={{...styles.songName, color: textColor}} numberOfLines={1}>{props.clip.title}</BoldText>
                <Text style={{...styles.artistName, color: Color(textColor).alpha(0.75).string()}} numberOfLines={1}>{[props.clip.artistName]}</Text>
            </View>
            <View style={styles.controlContainer}>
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
                        {props.isPlaying ? (<Ionicons name="pause-circle" size={75} color={playColor} />) :
                            (<Ionicons name="play-circle" size={75} color={playColor} />)}
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => props.onNext()}>
                        <Ionicons name="play-skip-forward-circle" size={42} color={buttonColor} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => props.onAdd()}>
                        <Ionicons name="add-circle" size={42} color={buttonColor} />
                    </TouchableOpacity>
                </View>
            </View>
        </View>
    );

}

const styles = StyleSheet.create({
    container: {
        width: '100%',
    },
    controlContainer: {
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
    songContainer: {
        alignItems: 'flex-start',
        zIndex: 20,
        marginLeft: '5%',
        marginBottom: '20%'
    },
    recorderButton: {
        width: 42,
        height: 42,
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center'
    },
    songName: {
        fontSize: 20,
        fontWeight: '500',
        marginLeft: '5%',
        marginTop: '5%',
        textAlign: 'left',
        // maxWidth: '90%', // keep it from overflowing horizontally
        // // backgroundColor: 'yellow',
        // borderRadius: 5,
    },
    artistName: {
        fontSize: 16,
        fontWeight: '400',
        marginLeft: '5%',
        marginTop: '2%',
        textAlign: 'left',
        // marginTop: 5,
        // zIndex: 5,
        // backgroundColor: 'red',
    },
});
