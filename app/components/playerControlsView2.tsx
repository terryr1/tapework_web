import Color from 'color';
import { useFocusEffect, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useTabPath } from './tabBar';
import { useCallback, useEffect, useMemo } from 'react';
import { getLoadedSongKey, setLoadedSongKey } from '../api/mediaCache';
import { StyleProp, StyleSheet, TextInput, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGlobalAudioPlayer } from './AudioPlayerContext';
import { applyMix, mixKey } from './applyMix';
import { ownsPlayback, usePlaybackOwner, useSkipHandlers } from './playbackOwner';
import { ClipDetails } from './mixtape/mixtape';
import MixtapeArt from './mixtape/mixtapeArt';
import PlaybackProgressBar, { TRACK_INSET } from './playbackProgressBar';
import { BoldText, Text } from './text';
import TransportControls from './transportControls';
import { useControlsBottomPadding } from './tabBar';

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
    onAdd: Function; // like / unlike the current song
    liked?: boolean; // whether the current song is liked (fills the heart)
    isPlaying: boolean;
    isRecording: boolean;
    heights: Array<number>;
    currentTime: number;
    duration: number;
    player: Player;
    clips: ClipDetails[];
    updateClip: Function;
    editOptions?: EditOptions;
    // When the song changes while playing, start the new one automatically
    continuePlayingOnSongChange?: boolean;
    // Start playing the next song that loads, even if nothing was playing
    playOnLoad?: boolean;
    // Called after a song with audio finishes loading
    onLoaded?: () => void;
};

export default function PlayerControls2(props: Props) {
    const textColor = 'rgb(255,255,255)';
    const player = useGlobalAudioPlayer();
    const router = useRouter();
    const isFocused = useIsFocused();
    // A song that ends on its own moves on to the next one
    const ownerId = usePlaybackOwner(isFocused, player.endedCount, () => {
        // Only the feed and song lists play on; elsewhere (the recorder,
        // sign-in) the song just stops
        if (props.continuePlayingOnSongChange && !props.isRecording) {
            props.onNext();
        } else {
            player.consumeAutoplay();
        }
    });
    // The lock screen's Next / Previous run this screen's own buttons
    useSkipHandlers(ownerId, () => props.onNext(), () => props.onPrev());
    // Opens pages inside the current tab, keeping the tab bar
    const tabPath = useTabPath();
    const insets = useSafeAreaInsets();
    // Above the tab bar inside the tabs, above the home indicator elsewhere
    const bottomPadding = useControlsBottomPadding();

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

    // Each tile's on/off and volume (the mix)
    const enabledStates = useMemo(() => mixKey(props.clips), [props.clips]);

    // Loads this screen's song into the shared player. `allowAutoplay`: play
    // it if it was tapped, or if a song was already playing.
    const loadSong = async (allowAutoplay: boolean) => {
        // Read before loading: loading always pauses
        const wasPlaying = player.isPlaying;
        const playOnLoad = props.playOnLoad;
        const clipsWithAudio = props.clips.filter(clip => clip.streamUri);
        // A new song shows its art before its audio has downloaded. While
        // any track is still downloading (it has a server URL but no local
        // file yet), keep the current song instead of loading an empty one.
        const stillDownloading = props.clips.some(clip => !clip.streamUri && (clip as any).streamUrl);
        if (stillDownloading) return;

        // Mark first (before awaiting) so the focus check below sees it
        setLoadedSongKey(streamUris);
        await player.loadAudio(
            clipsWithAudio.map(clip => new URL(clip.streamUri).pathname),
            clipsWithAudio.map(clip => clip.enabled)
        );
        // The song's mix: each layer's saved volume
        await applyMix(player, props.clips);
        // A song that ended on its own moves on to this one, playing
        const afterEnd = player.consumeAutoplay();
        const shouldPlay = playOnLoad || afterEnd || (props.continuePlayingOnSongChange && wasPlaying);
        if (allowAutoplay && shouldPlay && clipsWithAudio.length > 0) {
            await player.play();
        }
        if (clipsWithAudio.length > 0) {
            props.onLoaded?.();
        }
    };

    // Effect 1: Load audio when this screen's song changes. Skip if the
    // shared player already holds exactly this song (e.g. opening the artist
    // page of the song that's playing), so it keeps playing without a restart.
    useEffect(() => {
        // Only the screen in view loads audio. Every tab shows the same song
        // (NowPlayingContext), so the ones in the background just display it.
        // (The screen in charge also loads while out of view, so a song that
        // ended can move on to the next one, e.g. with settings open.)
        if (!isFocused && !ownsPlayback(ownerId)) return;
        if (getLoadedSongKey() === streamUris) {
            props.onLoaded?.();
            return;
        }
        loadSong(true);
    }, [streamUris]);

    // Coming back to this screen (e.g. from the recorder): the shared player
    // may hold another screen's song, so put this screen's song back. Paused;
    // nothing auto-plays on return.
    useFocusEffect(
        useCallback(() => {
            if (getLoadedSongKey() !== streamUris) {
                loadSong(false);
            }
        }, [streamUris])
    );

    useEffect(() => {
        props.isRecording ? player.setLoop(true) : player.setLoop(false);
    }, [props.isRecording])

    // useEffect(() => {
    //     player.setLoop(true)
    // }, []);

    // Effect 2: Toggle tracks when enabled state changes
    useEffect(() => {
        // Mutes apply to the loaded song, so only from the screen in view
        if (!isFocused) return;
        // Each tile's on/off and volume
        applyMix(player, props.clips);
    }, [enabledStates]);

    return (
        <View style={[styles.container, { paddingBottom: bottomPadding }, props.style]}>
            <View style={styles.songContainer}>
                <MixtapeArt
                    widthPercentage={.25}
                    grayscale={false}
                    wave
                    clipDetailsList={props.clips}
                    onArtClick={props.clips.map((clip, index) => () => {
                        console.log('clip');
                        props.updateClip(index, { ...clip, enabled: !clip.enabled });
                    })}
                    style={{ zIndex: 10 }}
                />
                <View style={styles.songTextWrapper}>
                    <TouchableOpacity onPress={() => router.navigate({
                        pathname: tabPath('artist')
                    })}>
                        {props.editOptions ?
                            (<TextInput style={{ ...styles.songName, color: textColor }} onChangeText={text => props.editOptions.onNameChange(text)} value={props.editOptions.name} ></TextInput>) :
                            (<BoldText style={{ ...styles.songName, color: textColor }} numberOfLines={1}>{props.clips.length > 0 ? props.clips[0].title : ''}</BoldText>)}
                        <Text style={{ ...styles.artistName, color: Color(textColor).alpha(0.75).string() }} numberOfLines={1}>{props.clips.length > 0 ? props.clips[0].artistName : ''}</Text>
                    </TouchableOpacity>
                </View>
            </View>
            {player.duration > 0 ? <PlaybackProgressBar progress={player.currentTime / player.duration}
                currentTime={player.currentTime}
                duration={player.duration}
                onSeek={(val) => player.seekTo(player.duration * val)}
                isRecording={props.isRecording}
                // Same gap above the play/skip row as on the feed (2pt; was
                // 16pt, which sat the bar 14pt higher). The 14pt moved above
                // the bar, so the art and title above don't move.
                style={{ width: '85%', marginTop: 0, marginBottom: 2, marginLeft: '7.5%' }} /> : <></>}
            <TransportControls
                isPlaying={player.isPlaying}
                isRecording={props.isRecording}
                onRecord={() => props.onRecord()}
                onPrev={() => props.onPrev()}
                onPlayPause={async () => {
                    player.isPlaying ? await player.pause() : await play();
                    props.onPlayChange(!player.isPlaying);
                }}
                onNext={() => props.onNext()}
                onAdd={() => props.onAdd()}
                liked={props.liked}
            />
        </View>
    );

}

// Space between the album art and the progress bar's touch area
const ART_MARGIN_BOTTOM = 10;
/** Visible gap from the bottom of the album art to the progress bar's track */
export const ART_TO_PROGRESS_GAP = ART_MARGIN_BOTTOM + TRACK_INSET;

const styles = StyleSheet.create({
    container: {
        width: '100%',
    },
    songContainer: {
        flexDirection: 'row',
        // justifyContent: 'space-between',
        alignItems: 'center',
        zIndex: 20,
        // marginLeft: '5%',
        width: '85%',
        marginLeft: '7.5%',
        // Same gap above the progress bar as the feed has under its title
        // (playerControls.tsx `progress` marginTop: 10)
        marginBottom: ART_MARGIN_BOTTOM,
    },
    songTextWrapper: {
        marginLeft: '5%',
        alignItems: 'flex-start',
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
