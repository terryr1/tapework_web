import Color from 'color';
import { useFocusEffect, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useTabPath } from './tabBar';
import { MaterialSymbol } from './materialSymbols';
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getLoadedSongKey, setLoadedSongKey } from '../api/mediaCache';
import {
    Animated,
    Keyboard,
    KeyboardEvent,
    Platform,
    Pressable,
    StyleProp,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    View,
    ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGlobalAudioPlayer } from './AudioPlayerContext';
import { applyMix, mixKey } from './applyMix';
import { ownsPlayback, usePlaybackOwner, useSkipHandlers } from './playbackOwner';
import { ClipDetails } from './mixtape/mixtape';
import PlaybackProgressBar from './playbackProgressBar';
import TapeFeed from './tapeFeed';
import { BoldText, Text } from './text';
import TransportControls from './transportControls';
import { useTutorialTarget } from './tutorial';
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
    // Recorder: a take has started (record tapped, countdown running or
    // recording). Hides the playback controls until it's done.
    takeInProgress?: boolean;
    // Recorder over a full song: tapping a tile picks it for removal, so the
    // volume gesture is off
    pickToRemove?: boolean;
    heights: Array<number>;
    currentTime: number;
    duration: number;
    player: Player;
    clips: ClipDetails[];
    updateClip: Function;
    editOptions?: EditOptions;
    // When the song changes while playing, start the new one automatically
    continuePlayingOnSongChange?: boolean;
    // Recorder: shown in place of the progress bar (the take's timer while
    // recording, or the slider that picks the minute to keep)
    progressSlot?: ReactNode;
    // Feed: a share button at the right of the name (shown when given)
    onShare?: () => void;
    // Recorder: the loop button's state (shown when onLoopToggle is given)
    loop?: boolean;
    onLoopToggle?: () => void;
};

export default function PlayerControls(props: Props) {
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

    // --- Keep the editable title above the keyboard (recorder) ---
    // When the keyboard opens, slide this whole player area up just enough
    // that the title field clears it, in step with the keyboard's animation,
    // and slide it back down when the keyboard closes.
    // Recorder: hide the progress bar and play/pause until there's audio with
    // a length, and again while a new take is recording
    const recorderHidesPlayback =
        !!props.editOptions && (player.duration <= 0 || props.isRecording || !!props.takeInProgress);

    const titleInputRef = useRef<TextInput>(null);
    // The song's name, for the first-time tips (it opens the artist)
    const titleTarget = useTutorialTarget('title');
    const [titleFocused, setTitleFocused] = useState(false);
    const keyboardShift = useRef(new Animated.Value(0)).current;
    const currentShift = useRef(0);

    useEffect(() => {
        if (!props.editOptions) return;

        const animateTo = (value: number, duration?: number) => {
            currentShift.current = value;
            Animated.timing(keyboardShift, {
                toValue: value,
                duration: duration || 250,
                useNativeDriver: true,
            }).start();
        };

        const onShow = (event: KeyboardEvent) => {
            const keyboardTop = event.endCoordinates.screenY;
            const input = titleInputRef.current;
            if (!input) return;
            // Measured on screen, including any shift already applied
            input.measureInWindow((_x, y, _width, height) => {
                const overlap = y + height + 16 - keyboardTop;
                // Keyboard height can change while open (e.g. predictive bar),
                // so adjust from the current shift instead of from zero
                const next = Math.min(currentShift.current - overlap, 0);
                if (next !== currentShift.current) {
                    animateTo(next, event.duration);
                }
            });
        };

        const onHide = (event: KeyboardEvent) => animateTo(0, event?.duration);

        // iOS fires "will" events so the slide matches the keyboard's own
        // animation; Android only has "did" events
        const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
        const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
        const showSub = Keyboard.addListener(showEvent, onShow);
        const hideSub = Keyboard.addListener(hideEvent, onHide);
        return () => {
            showSub.remove();
            hideSub.remove();
        };
    }, [!!props.editOptions]);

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

    // Loads this screen's song into the shared player. `continuePlaying`:
    // start the new song if one was playing (next/prev on the feed).
    const loadSong = async (continuePlaying: boolean) => {
        // Read before loading: loading always pauses
        const wasPlaying = player.isPlaying;
        const clipsWithAudio = props.clips.filter(clip => clip.streamUri);
        // A new song shows its art before its audio has downloaded. While
        // any track is still downloading (it has a server URL but no local
        // file yet), keep the current song: loading now would stop it and
        // lose "keep playing" for the next. A song with no tracks at all,
        // like a brand-new recording, loads empty so the player resets to 0.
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
        const afterEnd = continuePlaying && player.consumeAutoplay();
        if (continuePlaying && (wasPlaying || afterEnd) && clipsWithAudio.length > 0) {
            await player.play();
        }
    };

    // Effect 1: Load audio when this screen's song changes. Skip if the
    // shared player already holds exactly this song, so it keeps playing.
    useEffect(() => {
        // Only the screen in view loads audio. Every tab shows the same song
        // (NowPlayingContext), so the ones in the background just display it.
        // (The screen in charge also loads while out of view, so a song that
        // ended can move on to the next one, e.g. with settings open.)
        if (!isFocused && !ownsPlayback(ownerId)) return;
        if (getLoadedSongKey() === streamUris) return;
        loadSong(!!props.continuePlayingOnSongChange);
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

    // Loops only when the recorder's loop button is on (playback and
    // recording both). Off: when the layers you're recording over end, the
    // take keeps going over silence (it can run up to 5 minutes).
    // Only the screen in view sets it, and leaving a looping screen turns it
    // off, so the feed never inherits the recorder's loop.
    useEffect(() => {
        if (!isFocused && !props.loop) return;
        player.setLoop(isFocused && !!props.loop);
    }, [isFocused, props.isRecording, props.loop])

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
        <Animated.View
            style={[
                styles.container,
                { paddingBottom: bottomPadding, transform: [{ translateY: keyboardShift }] },
                props.style,
            ]}
        >
            {/* Takes all the space between the header and the song title and
                centers the art in it, so the gaps above and below are equal */}
            <View style={styles.artArea}>
                <TapeFeed
                    clipDetailsList={props.clips}
                    isPlaying={player.isPlaying}
                    updateClip={props.updateClip}
                    scrubbable={!props.isRecording}
                    // The recorder (it has the editable title): tile volumes
                    adjustVolume={!!props.editOptions && !props.pickToRemove}
                    // Feed (not the recorder, where holding sets volume):
                    // hold a tile to open the artist who recorded that layer
                    onTileLongPress={props.editOptions ? undefined : (index: number) => {
                        const artistId = props.clips[index]?.artistId;
                        if (artistId) router.navigate({ pathname: tabPath('artist'), params: { artistId } });
                    }}
                    onClick={(clip: ClipDetails) => { }}
                    onCurrentlyPlayingChanged={(clip: ClipDetails) => {

                    }}
                />
            </View>

            <View style={styles.songContainer}>
                <View style={styles.songTextWrapper}>
                    {props.editOptions ? (
                        // Recorder: an editable name. Pencil + underline make it
                        // read as a field; tapping anywhere on it starts editing.
                        <View style={{ alignSelf: 'stretch' }}>
                            <Pressable
                                onPress={() => titleInputRef.current?.focus()}
                                style={styles.titleField}
                            >
                                <TextInput
                                    ref={titleInputRef}
                                    style={[styles.songName, styles.titleInput]}
                                    onChangeText={text => props.editOptions?.onNameChange(text)}
                                    value={props.editOptions.name}
                                    placeholder="Name your recording"
                                    placeholderTextColor="rgba(255,255,255,0.4)"
                                    returnKeyType="done"
                                    onSubmitEditing={() => Keyboard.dismiss()}
                                    onFocus={() => setTitleFocused(true)}
                                    onBlur={() => setTitleFocused(false)}
                                    selectionColor="#FF2400"
                                />
                            </Pressable>
                            <Text style={{ ...styles.artistName, color: Color(textColor).alpha(0.75).string() }} numberOfLines={1}>{props.clips.length > 0 ? props.clips[0].artistName : ''}</Text>
                        </View>
                    ) : (
                        // The name and artist (tap to open the artist), with the
                        // share button at the far right of the same row, in the
                        // same column as the header's search icon above
                        <View style={styles.titleRow}>
                        <TouchableOpacity style={styles.titleText} ref={titleTarget} onPress={() => router.navigate({
                            pathname: tabPath('artist'),
                            params: { artistId: props.clips[0]?.artistId }
                        })}>
                            <BoldText style={{ ...styles.songName, color: textColor }} numberOfLines={1}>{props.clips.length > 0 ? props.clips[0].title : ''}</BoldText>
                            <Text style={{ ...styles.artistName, color: Color(textColor).alpha(0.75).string() }} numberOfLines={1}>{props.clips.length > 0 ? props.clips[0].artistName : ''}</Text>
                        </TouchableOpacity>
                        {props.onShare && props.clips.length > 0 && (
                            <Pressable
                                style={styles.shareButton}
                                onPress={props.onShare}
                                hitSlop={12}
                                accessibilityRole="button"
                                accessibilityLabel="Share tape"
                            >
                                <MaterialSymbol name="ios_share" size={24} color={textColor} />
                            </Pressable>
                        )}
                        </View>
                    )}
                </View>
            </View>

            {/* Always rendered so the layout doesn't jump when the song finishes
                loading. On the recorder it's hidden (invisible and untouchable,
                but still taking its space) until there's audio with a length. */}
            {props.progressSlot ? (
                <View style={styles.progress}>{props.progressSlot}</View>
            ) : (
            <View
                style={recorderHidesPlayback && styles.progressHidden}
                pointerEvents={recorderHidesPlayback ? 'none' : 'auto'}
            >
                <PlaybackProgressBar
                    progress={player.duration > 0 ? player.currentTime / player.duration : 0}
                    currentTime={player.currentTime}
                    duration={player.duration}
                    onSeek={(val) => player.duration > 0 && player.seekTo(player.duration * val)}
                    isRecording={props.isRecording}
                    style={styles.progress}
                />
            </View>
            )}

            <TransportControls
                isPlaying={player.isPlaying}
                isRecording={props.isRecording}
                // Recorder: always the record button; play/pause only once
                // there's audio with a length; never prev/next/add
                show={props.editOptions ? {
                    prev: false,
                    next: false,
                    add: false,
                    playPause: !recorderHidesPlayback,
                } : undefined}
                onRecord={() => props.onRecord()}
                loop={props.loop}
                onLoopToggle={props.onLoopToggle}
                onPrev={() => props.onPrev()}
                onPlayPause={async () => {
                    player.isPlaying ? await player.pause() : await play();
                    props.onPlayChange(!player.isPlaying);
                }}
                onNext={() => props.onNext()}
                onAdd={() => props.onAdd()}
                liked={props.liked}
            />
        </Animated.View>
    );

}

const styles = StyleSheet.create({
    // Fills the screen below the header (each screen sets its header to its
    // own height), so the art area below can center the art
    container: {
        width: '100%',
        flex: 1,
        // Above the header's button row (zIndex 20), so when the keyboard
        // slides this area up, the art goes over the header, not under it
        zIndex: 30,
    },
    artArea: {
        flex: 1,
        justifyContent: 'center',
        // Never closer than this to the header or the title on short screens
        paddingVertical: 16,
    },
    songContainer: {
        alignItems: 'center',
    },
    // Editable title (recorder): plain text like the feed's title, with a
    // "Name your recording" placeholder when empty. Fixed at the full width,
    // so typing never resizes it (resizing per keystroke made the text jump).
    titleField: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    titleInput: {
        flex: 1,
        paddingVertical: 0,
        color: '#fff',
    },
    songTextWrapper: {
        width: '85%',
        alignItems: 'flex-start',
    },
    // The feed's name and artist, with the share button at the right end
    titleRow: {
        alignSelf: 'stretch',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
    },
    titleText: {
        flexShrink: 1,
    },
    // A 24pt box at the row's right edge: the same size and edge as the
    // header's search icon, so the two line up in one column
    shareButton: {
        width: 24,
        height: 24,
        alignItems: 'center',
        justifyContent: 'center',
    },
    // Margins are 14pt smaller on each side than the visual gap, because the
    // progress bar's touch area adds that much invisible height around it.
    progressHidden: {
        opacity: 0,
    },
    progress: {
        width: '85%',
        alignSelf: 'center',
        marginTop: 10,
        marginBottom: 2,
    },
    songName: {
        fontSize: 24,
        fontWeight: '500',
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
        marginTop: 4,
        textAlign: 'left',
        letterSpacing: .3
    },
});
