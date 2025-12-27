import Ionicons from '@expo/vector-icons/Ionicons';
import Color from 'color';
import { useRouter } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { StyleProp, StyleSheet, TextInput, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useGlobalAudioPlayer } from './AudioPlayerContext';
import { ClipDetails } from './mixtape/mixtape';
import PlaybackProgressBar from './playbackProgressBar';
import { default as SongProgressBar } from './progressBar';
import TapeFeed from './tapeFeed';
import { BoldText, Text } from './text';

type Player = {
    currentTime: number;
    duration: number;
    seekTo: (position: number) => void;
}

type EditOptions = {
    onNameChange: Function;
    name: string;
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
    heights: Array<number>;
    currentTime: number;
    duration: number;
    player: Player;
    clips: ClipDetails[];
    updateClip: Function;
    editOptions?: EditOptions;
};

const recorderColor = '#FF2400' //#FC3158;

//FC3D39
export default function PlayerControls(props: Props) {
    // const [clipLocalUris, setClipLocalUris] = useState<string[]>([]);

    const buttonColor =  'rgb(255,255,255,.75)';
    const textColor = 'rgb(255,255,255)';
    const player = useGlobalAudioPlayer();
    const router = useRouter();

    console.log('current time: ', player.currentTime);
    console.log('duration: ', player.duration);

    const play = async () => {
        console.log('playing: ', player.currentTime);
        player.currentTime > 0 ? await player.resume() :
            await player.play();
    }

    // Memoize the values we want to track
    const streamUris = useMemo(
        () => props.clips.map(clip => clip.streamUri).join(','),
        [props.clips]
    );

    const enabledStates = useMemo(
        () => props.clips.map(clip => clip.enabled).join(','),
        [props.clips]
    );

    // Effect 1: Load audio when streamUri changes
    useEffect(() => {
        const loadAudioFiles = async () => {
            console.log('loading audio files', props.clips.filter(clip => clip.streamUri));
            await player.loadAudio(
                props.clips.filter(clip => clip.streamUri).map(clip => new URL(clip.streamUri).pathname),
                props.clips.filter(clip => clip.streamUri).map(clip => clip.enabled)
            );
            console.log('duration: ', player.duration);
        };

        loadAudioFiles();
    }, [streamUris]); 

    // Effect 2: Toggle tracks when enabled state changes
    useEffect(() => {
        const toggleClips = async () => {
            console.log('toggling clips');
            for (let index = 0; index < props.clips.length; index++) {
                const clip = props.clips[index];
                console.log(index + ' index ' + clip.enabled);
                await player.toggleTrack(index, clip.enabled);
            }
        };

        toggleClips();
    }, [enabledStates]);

    return (
        <View style={[styles.container, props.style]}>
            {/* <Visualizer
                style={{ bottom: 20, zIndex: 0, position: 'absolute', width: '55%', pointerEvents: 'none' }}
                heights={props.heights}
                duration={props.duration}
                currentTime={props.currentTime}
            /> */}
            {player.duration > 0 ? !props.isRecording ? <PlaybackProgressBar progress={player.currentTime / player.duration} 
            currentTime={player.currentTime} 
            duration={player.duration}
            onSeek={(val) => player.seekTo(player.duration * val)}
            style={{width: '85%', marginTop: 465, position: 'absolute', marginLeft: '7.5%'}}/> : (<SongProgressBar
                progress={player.currentTime / player.duration} // 60% through the song
                onSeek={async (time) => {
                    await player.seekTo(time);
                }}
                textColor={buttonColor}
                trackColor={buttonColor}
                progressColor={textColor}
                thumbColor={textColor}
                duration={player.duration > 0 ? player.duration : 0}
                currentTime={player.currentTime}
                style={{ zIndex: 100, marginLeft: '7.5%', width: '85%', position: 'absolute', marginTop: 450 }}
            />) : <></>}

            <TapeFeed
                clipDetailsList={props.clips}
                isPlaying={player.isPlaying}
                style={{ marginBottom: 20 }}
                updateClip={props.updateClip}
                onClick={(clip: ClipDetails) => { }}
                onCurrentlyPlayingChanged={(clip: ClipDetails) => {

                }}
            />

            <View style={styles.songContainer}>
                <View style={styles.songTextWrapper}>
                    <TouchableOpacity onPress={() => router.navigate({
                        pathname: `/pages/artist`
                    })}>
                        {props.editOptions ?
                            (<TextInput style={{ ...styles.songName, color: textColor }} onChangeText={text => props.editOptions.onNameChange(text)} value={props.editOptions.name} ></TextInput>) :
                            (<BoldText style={{ ...styles.songName, color: textColor }} numberOfLines={1}>{props.clips.length > 0 ? props.clips[0].title : ''}</BoldText>)}
                        <Text style={{ ...styles.artistName, color: Color(textColor).alpha(0.75).string() }} numberOfLines={1}>{props.clips.length > 0 ? props.clips[0].artistName : ''}</Text>
                    </TouchableOpacity>
                </View>
            </View>
            <View style={styles.controlContainer}>
                <View style={styles.controls}>
                    <TouchableOpacity onPress={() => props.onRecord()}>
                        <View style={styles.recorderButton}>
                            {props.isRecording ? <Ionicons name="stop-circle-outline" size={35} color={recorderColor} /> : <Ionicons name="ellipse" size={35} color={recorderColor} />}
                        </View>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => props.onPrev()}>
                        <Ionicons name="play-skip-back" size={30} color={buttonColor} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={async () => {
                        player.isPlaying ? await player.pause() : await play()
                        props.onPlayChange(!player.isPlaying);
                    }}>
                        {player.isPlaying ? (<Ionicons name="pause-circle" size={75} color={textColor} />) :
                            (<Ionicons name="play-circle" size={75} color={textColor} />)}
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => props.onNext()}>
                        <Ionicons name="play-skip-forward" size={30} color={buttonColor} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => props.onAdd()}>
                        <Ionicons name="add" size={35} color={buttonColor} />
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
        alignItems: 'center',
        zIndex: 20,
        // marginLeft: '5%',
        marginBottom: '20%'
    },
    songTextWrapper: {
        width: '85%',
        alignItems: 'flex-start',
    },
    recorderButton: {
        width: 42,
        height: 42,
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center'
    },
    songName: {
        fontSize: 24,
        fontWeight: '500',
        marginLeft: '0%',
        marginTop: '5%',
        textAlign: 'left',
        letterSpacing: -0.5,
        fontFamily: 'Quicksand_600SemiBold',
        // maxWidth: '90%', // keep it from overflowing horizontally
        // // backgroundColor: 'yellow',
        // borderRadius: 5,
    },
    artistName: {
        fontSize: 16,
        fontWeight: '400',
        marginLeft: '0%',
        marginTop: '2%',
        textAlign: 'left',
        letterSpacing: .3
        // marginTop: 5,
        // zIndex: 5,
        // backgroundColor: 'red',
    },
});
