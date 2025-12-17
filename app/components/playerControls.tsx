import { useAudioPlayer } from '@/hooks/use-audio-player';
import Ionicons from '@expo/vector-icons/Ionicons';
import Color from 'color';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { StyleProp, StyleSheet, TextInput, TouchableOpacity, View, ViewStyle } from 'react-native';
import { ClipDetails } from './mixtape/mixtape';
import SongProgressBar from './progressBar';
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
    const [clipLocalUris, setClipLocalUris] = useState<string[]>([]);

    const buttonColor = 'rgb(255,255,255,.75)';
    const textColor = 'rgb(255,255,255)';
    const player = useAudioPlayer();

    const download = async (url: string) => {
        const localDirectory = new Directory(Paths.cache, `clips/${Date.now()}`);

        if (!localDirectory.exists) {
            localDirectory.create();
        }

        // const filePath = localDirectory.createFile(`${Date.now()}.m4a`, 'audio/mp4'); // 👈 FILE, not directory
        // const filePath = localDirectory.

        const result = await File.downloadFileAsync(url, localDirectory, { idempotent: true });
        return result.uri
    };

    const play = async () => {
        player.currentTime > 0 ? await player.resume() :
            await player.play(clipLocalUris.map(localUri => new URL(localUri).pathname), props.clips.map(clip => clip.enabled));
    }

    useEffect(() => {
        const localUris: string[] = [];

        const updateClipInfo = async () => {

            for (let i = 0; i < props.clips.length; i++) {
                if (props.clips[i].streamUrl) {
                    localUris.push(await download(props.clips[i].streamUrl));
                }
            }
            setClipLocalUris(localUris);
        }

        updateClipInfo();

        const toggleClips = async () => {
            props.clips.forEach((clip, index) => {
                player.toggleTrack(index, clip.enabled)
            }
            );
        }

        toggleClips();

    }, [props.clips])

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
            />
            <TapeFeed
                clipDetailsList={props.clips}
                isPlaying={props.isPlaying}
                style={{ marginBottom: 20 }}
                updateClip={props.updateClip}
                onClick={(clip: ClipDetails) => { }}
                onCurrentlyPlayingChanged={(clip: ClipDetails) => {

                }}
            />
            <View style={styles.songContainer}>
                <View style={styles.songTextWrapper}>
                    {props.editOptions ?
                        (<TextInput style={{ ...styles.songName, color: textColor }} onChangeText={text => props.editOptions.onNameChange(text)} value={props.editOptions.name} ></TextInput>) :
                        (<BoldText style={{ ...styles.songName, color: textColor }} numberOfLines={1}>{props.clips.length > 0 ? props.clips[0].title : ''}</BoldText>)}
                    <Text style={{ ...styles.artistName, color: Color(textColor).alpha(0.75).string() }} numberOfLines={1}>{props.clips.length > 0 ? props.clips[0].artistName : ''}</Text>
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
