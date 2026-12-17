import Ionicons from '@expo/vector-icons/Ionicons';
import { api, GATEWAY_URL } from '@/services/env';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTabPath } from '../components/tabBar';
import { getAuth } from "firebase/auth";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, LayoutChangeEvent, Platform, Pressable, ScrollView, StyleSheet, TouchableOpacity, UIManager, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useQueryClient } from '@tanstack/react-query';
import { preloadSong } from '../api/mediaCache';
import { getClip, setBlocked, sharingOf, useArtistClips, useClip, useGroups, useLike, useLikedClips, usePendingTapes, useUserInfo } from '../api/tapeworkFunctions';
import { useNowPlaying } from '../components/NowPlayingContext';
import { useGlobalAudioPlayer } from '../components/AudioPlayerContext';
import Header from '../components/header';
import { ClipDetails } from '../components/mixtape/mixtape';
import PlayerControls2, { ART_TO_PROGRESS_GAP } from '../components/playerControlsView2';
import { MaterialSymbol, SYMBOL_SIZE } from '../components/materialSymbols';
import SwipeToDelete from '../components/swipeToDelete';
import { useShareTape } from '../components/useShareTape';
import ExplicitBadge from '../components/explicitBadge';
import { BoldText, Text } from '../components/text';
import { getImageUrl, iconSize } from '../constants';
import { TutorialProvider, TutorialStep, useTutorialTarget } from '../components/tutorial';

// First-time walkthrough of your own artist page
const ARTIST_TUTORIAL: TutorialStep[] = [
  {
    target: 'newTape',
    title: 'Start a new tape',
    body: 'Tap + to record a brand-new tape from scratch. Others can then add their own layers to it.',
  },
];

/** Your own page's + (new recording), which the walkthrough points at */
function NewTapeButton({ onPress }: { onPress: () => void }) {
    const target = useTutorialTarget('newTape');
    return (
        <TouchableOpacity ref={target} onPress={onPress} hitSlop={10} accessibilityLabel="New tape">
            <MaterialSymbol name="add_circle" size={SYMBOL_SIZE.circle} color={textColor} />
        </TouchableOpacity>
    );
}

export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const textColor = 'white';
const scale = .5;//Platform.OS === 'android' ? .5 : 1;

type ArtistProps = {
    // Show this artist (the You tab passes the signed-in user). Without it,
    // the artist comes from the route (search, a song's artist name).
    artistId?: string;
    // 'liked': the signed-in user's liked songs instead of one artist's
    mode?: 'artist' | 'liked';
    // Shown as a tab (no back button)
    inTab?: boolean;
};

export default function Artist(props: ArtistProps) {
    const isLiked = props.mode === 'liked';
    // The app's one shared player. (A screen's own useAudioPlayer() stops
    // the music when the screen closes, e.g. going back to the feed.)
    const player = useGlobalAudioPlayer();
    const [playing, setPlaying] = useState(false);
    // The shared song: the same one the feed and the other tabs show
    const nowPlaying = useNowPlaying();
    const clips = nowPlaying.clips;
    const clipId = nowPlaying.compositeId;
    const [menuOpen, setMenuOpen] = useState(false);

    const [selectedFeed, setSelectedFeed] = useState('discover');
    const router = useRouter();
    // Opens pages inside the current tab, keeping the tab bar
    const tabPath = useTabPath();
    const [currentlySelectedClip, setCurrrentlySelectedClip] = useState<ClipDetails>(clips[0]);
    const [userInfo, setUserInfo] = useState();
    const auth = getAuth();
    // The user this screen opened with. Kept for the screen's lifetime: right
    // after sign-out the screen can render once more before it closes, and
    // reading auth.currentUser then (null) would crash it.
    const [user] = useState(() => auth.currentUser);
    // songId: opened from a song in search; select and play it
    const { artistId: routeParamArtistId, songId: routeSongId } =
        useLocalSearchParams<{ artistId: string; songId?: string }>();
    const routeArtistId = props.artistId ?? routeParamArtistId;
    const [artistId, setArtistId] = useState(routeArtistId || '');
    // A song picked on this page, fetched and then shown everywhere.
    // `requestNonce` lets picking the same song again (after another tab
    // changed it) still take effect.
    const [requestedId, setRequestedId] = useState('');
    const [requestNonce, setRequestNonce] = useState(0);
    const handledNonce = useRef(0);
    const setClipId = (id: string) => {
        setRequestedId(id);
        setRequestNonce((n) => n + 1);
    };
    const [subscriberCount, setSubscriberCount] = useState<number | null>(null);
    const [isSubscribed, setIsSubscribed] = useState(false);

    if (!user) {
        throw new Error("User not signed in");
    }

    const {
        data: userResponse,
    } = useUserInfo(user);

    const {
        data: artistClipsResponse,
    } = useArtistClips(user, artistId, !isLiked);
    const { data: likedClipsResponse } = useLikedClips(user);
    // The list on this page: the artist's songs, or your liked songs
    const listResponse = isLiked ? likedClipsResponse : artistClipsResponse;
    const songs = listResponse?.data ?? [];
    // Tapes you just saved that the server is still making: shown at once
    // as "Saving…" rows on your page (hidden the moment the real tape is in
    // the list, so it never shows twice)
    const allPending = usePendingTapes();
    const pendingRows = (!isLiked && user.uid === artistId ? allPending : [])
        .filter((p) => p.uid === user.uid)
        .filter((p) => !songs.some((s: any) => !p.knownIds.includes(s.compositeId) && s.compositeData?.title === p.title));
    // Set when a song is tapped, so it plays as soon as it finishes loading
    const [playOnLoad, setPlayOnLoad] = useState(false);

    // --- The song list is the queue for next / previous ---
    // Like the feed, the new song keeps playing if one was playing, and
    // stays paused if not (continuePlayingOnSongChange on the controls).
    const currentSongIndex = () => songs.findIndex((song: any) => song.compositeId === clipId);

    const playNextSong = () => {
        if (songs.length === 0) return;
        const index = currentSongIndex();
        // After the last song, wrap around to the first
        const next = songs[(index + 1) % songs.length];
        if (next && next.compositeId !== clipId) {
            setClipId(next.compositeId);
        }
    };

    const playPreviousSong = async () => {
        if (songs.length === 0) return;
        // Standard music-app behaviour: past the first few seconds, previous
        // restarts the current song; near the start, it goes back a song
        if (globalPlayer.currentTime > 3) {
            await globalPlayer.seekTo(0);
            return;
        }
        const index = currentSongIndex();
        // From the first song, wrap around to the last
        const previous = songs[index <= 0 ? songs.length - 1 : index - 1];
        if (previous && previous.compositeId !== clipId) {
            setClipId(previous.compositeId);
        }
    };
    // The shared player drives the controls, so read playback state from it
    const globalPlayer = useGlobalAudioPlayer();

    const {
        data: clipResponse,
    } = useClip(user, requestedId);

    // Follow state comes with the artist's song list
    useEffect(() => {
        if (typeof artistClipsResponse?.followerCount === 'number') {
            setSubscriberCount(artistClipsResponse.followerCount);
        }
        if (typeof artistClipsResponse?.isFollowing === 'boolean') {
            setIsSubscribed(artistClipsResponse.isFollowing);
        }
    }, [artistClipsResponse]);

    // Follow, or unfollow when already following. Updates the button at once
    // and puts it back if the request fails.
    const setFollowing = async (follow: boolean) => {
        const before = { following: isSubscribed, count: subscriberCount };
        setIsSubscribed(follow);
        setSubscriberCount((prev) => Math.max(0, (prev ?? 0) + (follow ? 1 : -1)));
        try {
            const idToken = await user.getIdToken();
            const res = await fetch(`${GATEWAY_URL}/new-subscription?artistId=${encodeURIComponent(artistId)}`, {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${idToken}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ unfollow: !follow }),
            });
            if (!res.ok) throw new Error(`follow failed (${res.status})`);
            const result = await res.json();
            setIsSubscribed(!!result.following);
            if (typeof result.followerCount === 'number') setSubscriberCount(result.followerCount);
            queryClient.invalidateQueries({ queryKey: ['artistClips', user.uid, artistId] });
        } catch (error) {
            console.warn(error);
            setIsSubscribed(before.following);
            setSubscriberCount(before.count);
            Alert.alert(follow ? "Couldn't follow" : "Couldn't unfollow", 'Please try again.');
        }
    };

    // --- Blocking (someone else's page) ---
    // Blocked: their tapes stop showing to you anywhere, and you stop
    // following them. They aren't told.
    const [isBlocked, setIsBlocked] = useState(false);
    useEffect(() => {
        if (typeof artistClipsResponse?.isBlocked === 'boolean') setIsBlocked(artistClipsResponse.isBlocked);
    }, [artistClipsResponse]);

    const changeBlocked = async (block: boolean) => {
        try {
            await setBlocked(user, artistId, block, queryClient);
            setIsBlocked(block);
            if (block) setIsSubscribed(false);
        } catch (error) {
            console.warn(error);
            Alert.alert(block ? "Couldn't block" : "Couldn't unblock", 'Please try again.');
        }
    };

    const showMoreOptions = () => {
        const name = pageArtistName || 'this artist';
        if (isBlocked) {
            Alert.alert(`Unblock ${name}?`, 'Their tapes will show to you again.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Unblock', onPress: () => changeBlocked(false) },
            ]);
            return;
        }
        Alert.alert(`Block ${name}?`, "You won't see their tapes anywhere, including tapes with a layer of theirs. You'll also stop following them. They won't be told.", [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Block', style: 'destructive', onPress: () => changeBlocked(true) },
        ]);
    };

    // The caret's menu: one choice, Block or Unblock, then the same confirm
    const showNameMenu = () => {
        const name = pageArtistName || 'this artist';
        const choice = isBlocked ? `Unblock ${name}` : `Block ${name}`;
        if (Platform.OS === 'ios') {
            ActionSheetIOS.showActionSheetWithOptions(
                { options: [choice, 'Cancel'], cancelButtonIndex: 1, destructiveButtonIndex: isBlocked ? undefined : 0 },
                (index) => { if (index === 0) showMoreOptions(); },
            );
        } else {
            showMoreOptions();
        }
    };

    const subscribe = () => {
        if (isBlocked) {
            showMoreOptions();
            return;
        }
        if (!isSubscribed) {
            setFollowing(true);
            return;
        }
        Alert.alert(`Unfollow ${pageArtistName || 'this artist'}?`, undefined, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Unfollow', style: 'destructive', onPress: () => setFollowing(false) },
        ]);
    };

    useEffect(() => {

    }, []);

    // Opened for a specific artist (from search, or a song's artist name):
    // show that artist, even if the page is reused with new params
    useEffect(() => {
        if (routeArtistId && routeArtistId !== artistId) {
            setArtistId(routeArtistId);
        }
    }, [routeArtistId]);

    // Opened from a song in search: select it and start playing it
    useEffect(() => {
        if (typeof routeSongId === 'string' && routeSongId) {
            setPlayOnLoad(true);
            setClipId(routeSongId);
        }
    }, [routeSongId]);

    // Without an artist in the route (opened from the player's title), the
    // page shows the playing song's artist
    useEffect(() => {
        const playingArtist = nowPlaying.compositeData?.artistId;
        if (!routeArtistId && !isLiked && playingArtist) {
            setArtistId(playingArtist);
        }
    }, [nowPlaying.compositeData?.artistId]);

    // Nothing playing yet anywhere: start on this list's first song (paused)
    useEffect(() => {
        if (!clipId && !requestedId && songs.length > 0) {
            setClipId(songs[0].compositeId);
        }
    }, [songs, clipId]);

    // Get the songs either side of the playing one ready (their data, audio
    // and art), so Next, Previous and tapping a nearby row start at once
    const queryClient = useQueryClient();

    // Opening this tab or page again: refresh its list, follow state and
    // profile if they're more than 30 seconds old, so changes on the server
    // (new or deleted tapes, likes, follows, renames) show up. The cached
    // list stays on screen meanwhile.
    useFocusEffect(
        useCallback(() => {
            const keys = isLiked
                ? [['likedClips', user.uid]]
                : [['artistClips', user.uid, artistId], ['likedClips', user.uid]];
            for (const queryKey of [...keys, ['userInfo', user.uid]]) {
                queryClient.refetchQueries({ queryKey, type: 'active', stale: true });
            }
        }, [isLiked, artistId])
    );

    useEffect(() => {
        if (songs.length < 2) return;
        const index = currentSongIndex();
        const at = (i: number) => songs[(i + songs.length) % songs.length]?.compositeId;
        const neighbors = index < 0
            ? [at(0)]
            : [at(index + 1), at(index - 1)];
        let cancelled = false;
        (async () => {
            for (const id of [...new Set(neighbors)]) {
                if (cancelled || !id || id === clipId) continue;
                try {
                    const song = await queryClient.fetchQuery({
                        queryKey: ['clip', user.uid, id],
                        queryFn: () => getClip(user, id),
                        staleTime: 15 * 60 * 1000,
                    });
                    if (!cancelled) await preloadSong(song);
                } catch {
                    // Not preloaded; it loads normally when picked
                }
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [clipId, songs.length]);

    // A picked song arrived: show it here and in every other player. Art
    // shows right away; audio follows from the shared download cache.
    useEffect(() => {
        if (!clipResponse?.clipData || clipResponse.compositeData?.id !== requestedId) return;
        if (handledNonce.current === requestNonce) return;
        handledNonce.current = requestNonce;
        nowPlaying.showSong(clipResponse);
    }, [clipResponse, requestNonce]);

    useEffect(() => {
        if (userResponse) {
            setUserInfo(userResponse);
        }
    }, [userResponse])

    // --- Deleting your own tapes (swipe a row left on your page, tap delete) ---
    const isOwnPage = !isLiked && user.uid === artistId;

    // Share a tape by link (see useShareTape); the sheet is for making a
    // group when the tape is private
    const { shareTape, prefetchLink, shareSheet } = useShareTape(user);

    // Your own page: each tape says who can hear it (public says nothing)
    const { data: groupsData } = useGroups(user, isOwnPage);
    const sharingLabel = (data: any) => {
        const sharing = sharingOf(data);
        if (sharing.visibility === 'private') return 'Private';
        if (sharing.visibility === 'followers') return 'Followers';
        if (sharing.visibility === 'group') {
            return groupsData?.groups.find((g) => g.groupId === sharing.groupId)?.name ?? 'Group';
        }
        return null;
    };

    const deleteTape = async (song: any) => {
        const compositeId = song.compositeId;
        const wasCurrent = compositeId === clipId;
        try {
            const idToken = await user.getIdToken();
            const res = await fetch(api('/delete-composite'), {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${idToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ compositeId }),
            });
            if (!res.ok) throw new Error(`delete failed (${res.status})`);
        } catch (error) {
            console.warn(error);
            Alert.alert("Couldn't delete the tape", 'Please try again.');
            return false;
        }
        // Move off the deleted song before it leaves the list
        if (wasCurrent) {
            if (songs.length > 1) {
                playNextSong();
            } else {
                await globalPlayer.stop();
            }
        }
        // Gone from the list at once, then refreshed from the server
        const key = ['artistClips', user.uid, artistId];
        queryClient.setQueryData(key, (old: any) =>
            old?.data ? { ...old, data: old.data.filter((s: any) => s.compositeId !== compositeId) } : old);
        queryClient.invalidateQueries({ queryKey: key });
        queryClient.invalidateQueries({ queryKey: ['likedClips'] });
        return true;
    };

    // Tabs have no back button; a pushed artist page goes back where it came
    // from. The You tab has settings there instead (full screen, no tab bar).
    const isYouTab = props.inTab && !isLiked;
    const headerLeft = isYouTab ? (
        <TouchableOpacity onPress={() => router.navigate('/pages/profile')} hitSlop={10} accessibilityLabel="Settings">
            <MaterialSymbol name="settings" size={SYMBOL_SIZE.settings} color={textColor} />
        </TouchableOpacity>
    ) : props.inTab ? null : (<TouchableOpacity onPress={() => {
        router.canGoBack() ? router.back() : router.navigate('/feed');
    }} hitSlop={10}>
        <MaterialSymbol name="arrow_back_ios_new" size={SYMBOL_SIZE.back} color={textColor} />
    </TouchableOpacity>);

    // This page's artist, which can differ from the playing song's artist
    // (the song plays on from another tab)
    const pageArtistName =
        songs[0]?.compositeData?.artistName ||
        (nowPlaying.compositeData?.artistId === artistId ? nowPlaying.compositeData?.artistName : '') ||
        (artistId === user.uid ? userResponse?.userData?.name : '') ||
        '';

    // Like heart in the controls, for the song loaded on this page
    const currentSongData = songs.find((song: any) => song.compositeId === clipId)?.compositeData;
    const { liked, toggleLike } = useLike(user, clipId || undefined, currentSongData);

    // Someone else's page: a caret beside their name opens Block / Unblock
    const hasNameMenu = !isLiked && user.uid !== artistId;
    const headerCenter =
        (<View style={{ alignItems: 'center' }}>
            <TouchableOpacity
                style={styles.headerTitleRow}
                onPress={showNameMenu}
                disabled={!hasNameMenu}
                hitSlop={10}
                accessibilityLabel={hasNameMenu ? `${pageArtistName}, more options` : undefined}
            >
                <BoldText style={styles.headerTitle} numberOfLines={1}>
                    {isLiked ? 'Liked' : pageArtistName}
                </BoldText>
                {hasNameMenu && (
                    <MaterialSymbol name="keyboard_arrow_down" size={20} color="rgba(255,255,255,0.7)" />
                )}
            </TouchableOpacity>
            {!isLiked && subscriberCount !== null && (
                <Text style={styles.headerSubtitle}>
                    {subscriberCount} follower{subscriberCount !== 1 ? 's' : ''}
                </Text>
            )}
        </View>)

    // Someone else's page: follow. Your own page: + to start a new recording.
    const headerRight = isLiked ? null : user.uid !== artistId ? (
        <View style={styles.headerActions}>
            <TouchableOpacity
                onPress={() => subscribe()}
                hitSlop={10}
                accessibilityLabel={isBlocked ? 'Blocked' : isSubscribed ? 'Following. Tap to unfollow' : 'Follow'}
            >
                {/* Following: filled person with a check, like a selected tab.
                    Blocked: the block sign instead. */}
                <MaterialSymbol
                    name={isBlocked ? 'block' : isSubscribed ? 'person_check' : 'person_add'}
                    size={SYMBOL_SIZE.personAdd}
                    color={textColor}
                    filled={isSubscribed && !isBlocked}
                />
            </TouchableOpacity>
        </View>
    ) : (
        <NewTapeButton onPress={() => router.navigate({ pathname: tabPath('recorder'), params: { newRecording: '1' } })} />
    );

    const updateClip = nowPlaying.updateClip;

    return (
        // Your own page only: the walkthrough points at its + button
        <TutorialProvider page="artist" steps={ARTIST_TUTORIAL} ready={isOwnPage}>
        <View style={styles.container}>
            {shareSheet}
            <Header
                leftContent={headerLeft}
                rightContent={headerRight}
                centerContent={headerCenter}
                backgroundImageSource={clips[0].artUri}
                // Only as tall as its buttons, so the song list starts right below
                style={{ flex: 0 }}
            />
            {/* <TapeFeed
                clipDetailsList={clips}
                isPlaying={playing}
                style={{ marginBottom: 20, transform: [{ scale: .2 }] }}
                onClick={(clip: ClipDetails) => router.navigate({
                    pathname: `/pages/artist`, params: { artistId: clip.artistId }
                })}
                onCurrentlyPlayingChanged={(clip: ClipDetails) => {
                    setCurrrentlySelectedClip(clip)
                }}
            /> */}
            {/** need api to get all composites for an artist? */}
            {/* Same gap below the list as between the album art and the progress bar */}
            <View
                style={[styles.scrollContainer, { marginBottom: ART_TO_PROGRESS_GAP }]}
            >
            <BottomFade>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.listContent}>
                <Text style={styles.sectionLabel}>
                    {isLiked ? 'LIKED' : 'TAPES'}{songs.length + pendingRows.length > 0 ? `  ·  ${songs.length + pendingRows.length}` : ''}
                </Text>

                {!listResponse && (
                    <ActivityIndicator color="rgba(255,255,255,0.5)" style={{ marginTop: 24 }} />
                )}

                {listResponse && songs.length === 0 && pendingRows.length === 0 && (
                    <Text style={styles.emptyText}>
                        {isLiked ? 'Tap the heart on a tape to save it here' : isBlocked ? "You blocked this artist. Tap the arrow by their name to unblock." : 'No tapes yet'}
                    </Text>
                )}

                {pendingRows.map((p) => (
                    <View key={p.id} style={styles.songRowSwipe}>
                        <View style={[styles.songRow, styles.songRowInSwipe]}>
                            <View style={styles.songText}>
                                <BoldText style={styles.songTitle} numberOfLines={1}>{p.title}</BoldText>
                                <View style={styles.songDetailsRow}>
                                    <Text style={styles.songDetails} numberOfLines={1}>
                                        {[
                                            sharingLabel(p.sharing),
                                            `${p.layers} ${p.layers === 1 ? 'layer' : 'layers'}`,
                                            p.duration ? formatDuration(p.duration) : null,
                                            'Saving…',
                                        ].filter(Boolean).join('  ·  ')}
                                    </Text>
                                </View>
                            </View>
                            <ActivityIndicator color="rgba(255,255,255,0.45)" />
                        </View>
                    </View>
                ))}

                {songs.map((song: any, index: number) => {
                    const data = song.compositeData || {};
                    const isCurrent = song.compositeId === clipId;
                    const layers = data.clipIds?.length || 1;
                    const details = [
                        // Your own tapes: who can hear them, unless public
                        isOwnPage ? sharingLabel(data) : null,
                        // Liked songs come from different artists
                        isLiked ? data.artistName : null,
                        `${layers} ${layers === 1 ? 'layer' : 'layers'}`,
                        data.duration ? formatDuration(data.duration) : null,
                        data.uploadedAt ? formatAge(data.uploadedAt) : null,
                    ].filter(Boolean).join('  ·  ');

                    return (
                        <SwipeToDelete
                            key={song.compositeId || index}
                            enabled={isOwnPage}
                            onDelete={() => deleteTape(song)}
                            // A link to the tape (a private one asks for a group first)
                            onShare={() => shareTape(song.compositeId, data.title || 'a tape', data)}
                            onOpen={() => prefetchLink(song.compositeId, data)}
                            // Opens it in the recorder as it was saved
                            onEdit={() => router.navigate({
                                pathname: tabPath('recorder'),
                                params: { editCompositeId: song.compositeId },
                            })}
                            // The row's margins move to the swipe container,
                            // which clips to its own edges
                            containerStyle={styles.songRowSwipe}
                        >
                        <Pressable
                            onPress={async () => {
                                if (isCurrent) {
                                    // Tapping the loaded song toggles it, like its icon shows
                                    if (globalPlayer.isPlaying) {
                                        await globalPlayer.pause();
                                    } else if (globalPlayer.currentTime > 0) {
                                        await globalPlayer.resume();
                                    } else {
                                        await globalPlayer.play();
                                    }
                                    return;
                                }
                                // Another song: load it and start playing once it's ready
                                setPlayOnLoad(true);
                                setClipId(song.compositeId);
                            }}
                            style={({ pressed }) => [
                                styles.songRow,
                                isOwnPage && styles.songRowInSwipe,
                                isCurrent && styles.songRowCurrent,
                                pressed && styles.songRowPressed,
                            ]}
                        >
                            <View style={styles.songText}>
                                <BoldText
                                    style={[styles.songTitle, isCurrent && styles.songTitleCurrent]}
                                    numberOfLines={1}
                                >
                                    {data.title || 'Untitled'}
                                </BoldText>
                                <View style={styles.songDetailsRow}>
                                    {data.explicit === true && <ExplicitBadge />}
                                    <Text style={styles.songDetails} numberOfLines={1}>{details}</Text>
                                </View>
                            </View>
                            <Ionicons
                                name={isCurrent && globalPlayer.isPlaying ? 'pause' : 'play'}
                                size={20}
                                color={isCurrent ? '#FF2400' : 'rgba(255,255,255,0.45)'}
                            />
                        </Pressable>
                        </SwipeToDelete>
                    );
                })}
            </ScrollView>
            </BottomFade>
            </View>
            <PlayerControls2
                continuePlayingOnSongChange
                playOnLoad={playOnLoad}
                onLoaded={() => setPlayOnLoad(false)}
                onAdd={toggleLike}
                liked={liked}
                onPlayChange={(state: boolean) => setPlaying(state)}
                isPlaying={false}
                onNext={playNextSong}
                onPrev={playPreviousSong}
                // Record over the song selected on this page
                onRecord={() => router.navigate({
                    pathname: tabPath('recorder'), params: { newRecording: '0', compositeId: clipId }
                })}
                isRecording={false}
                heights={[]}
                currentTime={player.currentTime}
                duration={player.duration}
                player={player}
                clips={clips} updateClip={updateClip} />
        </View>
        </TutorialProvider>
    );

}

// Height of the soft fade at the bottom edge of the song list
const LIST_FADE_HEIGHT = 48;

// The fade needs the masked view's native code, which only builds made after
// it was added include. Older builds show the list without the fade instead
// of crashing.
const hasMaskedView = (() => {
    try {
        return UIManager.hasViewManagerConfig('RNCMaskedView');
    } catch {
        return false;
    }
})();
const MaskedView = hasMaskedView
    ? require('@react-native-masked-view/masked-view').default
    : null;

/**
 * Fades its content out smoothly over the bottom LIST_FADE_HEIGHT points,
 * pixel by pixel, so rows dissolve into the background at the edge instead
 * of being cut off by a hard line.
 */
function BottomFade({ children }: { children: React.ReactNode }) {
    const [height, setHeight] = useState(0);
    if (!MaskedView) return <View style={{ flex: 1 }}>{children}</View>;

    // Where the fade starts, as a fraction of the list's height
    const fadeStart = height > 0 ? Math.max(0, 1 - LIST_FADE_HEIGHT / height) : 1;

    return (
        <MaskedView
            style={{ flex: 1 }}
            onLayout={(e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height)}
            // Opaque parts of the mask show the list; transparent parts hide it
            maskElement={
                <Svg width="100%" height="100%">
                    <Defs>
                        <LinearGradient id="listFade" x1="0" y1="0" x2="0" y2="1">
                            <Stop offset={fadeStart} stopColor="#000" stopOpacity={1} />
                            <Stop offset={1} stopColor="#000" stopOpacity={0} />
                        </LinearGradient>
                    </Defs>
                    <Rect x="0" y="0" width="100%" height="100%" fill="url(#listFade)" />
                </Svg>
            }
        >
            {children}
        </MaskedView>
    );
}

const styles = StyleSheet.create({
    // Someone else's page: more (block) and follow, side by side
    headerActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 18,
    },
    container: {
        flex: 1, // This ensures the View takes up the entire screen
        justifyContent: 'space-between', // Centers content vertically
        alignItems: 'center', // Centers content horizontally
    },
    headerTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2,
        maxWidth: '100%',
    },
    headerTitle: {
        flexShrink: 1,
        fontSize: 17,
        color: '#fff',
        letterSpacing: 0.3,
        textAlign: 'center',
    },
    headerSubtitle: {
        fontSize: 11,
        color: 'rgba(255,255,255,0.5)',
        marginTop: 2,
    },
    scrollContainer: {
        width: '100%',
        flex: 1,
    },
    // Rows line up with the 85%-wide player controls below
    listContent: {
        paddingHorizontal: '7.5%',
        paddingTop: 8,
        paddingBottom: 16,
    },
    sectionLabel: {
        fontSize: 11,
        fontWeight: '700',
        color: 'rgba(255,255,255,0.35)',
        letterSpacing: 0.8,
        marginBottom: 6,
    },
    emptyText: {
        color: 'rgba(255,255,255,0.45)',
        fontSize: 14,
        marginTop: 16,
    },
    songRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        paddingHorizontal: 12,
        // The row's highlight reaches 12pt past the art's edges, so the
        // titles and play icons line up with the art itself
        marginHorizontal: -12,
        marginBottom: 4,
        borderRadius: 10,
    },
    songRowSwipe: {
        marginHorizontal: -12,
        marginBottom: 4,
    },
    songRowInSwipe: {
        marginHorizontal: 0,
        marginBottom: 0,
    },
    songRowCurrent: {
        backgroundColor: 'rgba(255,255,255,0.07)',
    },
    songRowPressed: {
        backgroundColor: 'rgba(255,255,255,0.12)',
    },
    songText: {
        flex: 1,
        justifyContent: 'center',
    },
    songTitle: {
        fontSize: 15,
        color: '#fff',
    },
    songTitleCurrent: {
        color: '#FF2400',
    },
    // The E badge (explicit songs) sits before the details
    songDetailsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 3,
    },
    songDetails: {
        flexShrink: 1,
        fontSize: 12,
        color: 'rgba(255,255,255,0.45)',
    },
});

// 52.3 -> "0:52"
const formatDuration = (seconds: number) => {
    const total = Math.round(seconds);
    return `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, '0')}`;
};

// ISO date -> "just now", "5m ago", "3h ago", "2d ago", "4w ago", or "Mar 2025"
const formatAge = (iso: string) => {
    const then = new Date(iso);
    const seconds = (Date.now() - then.getTime()) / 1000;
    if (isNaN(seconds)) return null;
    if (seconds < 60) return 'just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    if (seconds < 86400 * 7) return `${Math.floor(seconds / 86400)}d ago`;
    if (seconds < 86400 * 30) return `${Math.floor(seconds / (86400 * 7))}w ago`;
    return then.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
};
