import { useGlobalAudioPlayer } from '../components/AudioPlayerContext';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useTabPath } from '../components/tabBar';
import { getAuth } from "firebase/auth";
import React, { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, Share, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNowPlaying } from '../components/NowPlayingContext';
import { preloadSong } from '../api/mediaCache';
import { getArtistClips, getPrevClip, getRandomClipUrl, getShareLink, setBlocked, setTapeSharing, useLike, useRandomClip } from '../api/tapeworkFunctions';
import ShareSheet from '../components/shareSheet';
import { MaterialSymbol, SYMBOL_SIZE } from '../components/materialSymbols';
import ReportModal from '../components/reportModal';
import FeedbackModal from '../components/feedbackModal';
import SearchOverlay from '../components/searchOverlay';
import Header, { setFallbackBackground } from '../components/header';
import { ClipDetails } from '../components/mixtape/mixtape';
import PlayerControls from '../components/playerControls';
import { TutorialProvider, TutorialStep } from '../components/tutorial';

// First-time walkthrough of the feed
const FEED_TUTORIAL: TutorialStep[] = [
  {
    target: 'art',
    title: 'Every tile is a layer',
    body: 'Each tile is one person\'s recording. Tap a tile to turn that layer on or off. Press and hold a tile to see who recorded it.',
  },
  {
    target: 'title',
    title: 'Meet the artist',
    body: "Tap the tape's name to open the artist's page.",
  },
  {
    target: 'reel',
    round: true,
    title: 'Spin the reel',
    body: 'Put your finger on the reel and turn it to scrub back and forth through the tape.',
  },
  {
    target: 'like',
    title: 'Save tapes you like',
    body: 'Tap the heart to add the tape to your Liked tab.',
  },
  {
    target: 'record',
    title: 'Add your own layer',
    body: 'Tap record to play the tape and record a new layer over it.',
  },
];
import { BoldText, Text } from '../components/text';
import { getImageUrl, iconSize } from '../constants';

export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const textColor = 'white';
const scale = .5;//Platform.OS === 'android' ? .5 : 1;

export default function Player() {
  // The app's one shared player. (A screen's own useAudioPlayer() stops
  // the music when the screen closes.)
  const player = useGlobalAudioPlayer();
  const [playing, setPlaying] = useState(false);
  // The shared song: the same one the Liked and You tabs show
  const nowPlaying = useNowPlaying();
  const clips = nowPlaying.clips;
  const [menuOpen, setMenuOpen] = useState(false);
  const [feedMenuOpen, setFeedMenuOpen] = useState(false);
  const [selectedFeed, setSelectedFeed] = useState<'discover' | 'following'>('discover');
  const router = useRouter();
    // Opens pages inside the current tab, keeping the tab bar
    const tabPath = useTabPath();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const [currentlySelectedClip, setCurrrentlySelectedClip] = useState<ClipDetails>(clips[0]);
  const auth = getAuth();
  // The user this screen opened with. Kept for the screen's lifetime: right
  // after sign-out the screen can render once more before it closes, and
  // reading auth.currentUser then (null) would crash it.
  const [user] = useState(() => auth.currentUser);
  // The song on screen, for "record over it" and the like heart
  const currentCompositeId = nowPlaying.compositeId;
  const currentCompositeData = nowPlaying.compositeData;
  const [search, setSearch] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  // Share tape: your own private tape first needs a group to share it with
  const [makeGroupOpen, setMakeGroupOpen] = useState(false);

  // Gives the tape's link to the phone's share sheet (Messages, WhatsApp...).
  // A group's tape carries the group's invite, so whoever opens the link
  // joins the group. A private tape of yours asks for a group first.
  const shareCurrentTape = async () => {
    if (!currentCompositeId || !user) return;
    try {
      const result = await getShareLink(user, currentCompositeId);
      if ('needsGroup' in result) {
        Alert.alert(
          'This tape is private',
          'Make a group to share it with. Anyone who opens the link joins the group, and hears this tape and the others you share with it.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Make a group', onPress: () => setMakeGroupOpen(true) },
          ],
        );
        return;
      }
      const title = currentCompositeData?.title || 'a tape';
      await Share.share({ message: `Listen to "${title}" on Tapework: ${result.link}` });
    } catch (error) {
      console.warn(error);
      Alert.alert("Couldn't share the tape", 'Please try again.');
    }
  };

  // The new group is where the private tape goes; then the link can be shared
  const putTapeInGroup = async (groupId: string) => {
    setMakeGroupOpen(false);
    if (!currentCompositeId || !user) return;
    try {
      await setTapeSharing(user, currentCompositeId, { visibility: 'group', groupId });
      queryClient.invalidateQueries({ queryKey: ['artistClips'] });
      queryClient.invalidateQueries({ queryKey: ['clip'] });
      await shareCurrentTape();
    } catch (error) {
      console.warn(error);
      Alert.alert("Couldn't put the tape in the group", 'Please try again.');
    }
  };
  const { liked, toggleLike } = useLike(user, currentCompositeId, currentCompositeData);

  if (!user) {
    throw new Error("User not signed in");
  }

  // A first song from the server, only when there's nothing to show yet: the
  // app opens on last time's song when it has one (restored from the phone)
  const {
    data: randomClipResponse,
  } = useRandomClip(user, nowPlaying.restoreDone && !nowPlaying.compositeId);

  // --- Next, preloaded ---
  // While a song plays, ask the server what Next would give (without moving
  // the feed) and download its audio and art. Tapping Next then shows it at
  // once, while the real Next request runs in the background.
  const preloadedNext = useRef<any>(null);
  const preloadSerial = useRef(0);
  const preloadNext = () => {
    const serial = ++preloadSerial.current;
    preloadedNext.current = null;
    getRandomClipUrl(user, true)
      .then(async (next) => {
        if (serial !== preloadSerial.current || !next?.compositeData?.id) return;
        await preloadSong(next);
        if (serial === preloadSerial.current) preloadedNext.current = next;
      })
      .catch(() => { });
  };


  // Shows a song here and in every other player (it's the shared song).
  // Art shows right away; audio follows from the shared download cache.
  const showSong = (response: any) => {
    if (!response?.clipData) return;
    nowPlaying.showSong(response);
    prepareArtistPage(response);
  };

  // Get the artist page ready before it's opened: it starts on this song
  // (same data shape as the clip endpoint) and lists this artist's songs
  const prepareArtistPage = (response: any) => {
    const composite = response.compositeData;
    if (!composite?.id) return;
    queryClient.setQueryData(['clip', user.uid, composite.id], response);
    if (composite.artistId) {
      queryClient.prefetchQuery({
        queryKey: ['artistClips', user.uid, composite.artistId],
        queryFn: () => getArtistClips(user, composite.artistId),
        staleTime: 15 * 60 * 1000,
      });
    }
  };

  // First launch: start on a random song, unless one is already playing
  // (picked in another tab). Later random songs come only from Next, so a
  // background refresh of the random song can't replace what's playing.
  useEffect(() => {
    if (!nowPlaying.compositeId && randomClipResponse) showSong(randomClipResponse);
  }, [randomClipResponse, nowPlaying.compositeId]);

  // Once a song is on screen, get the next one ready
  const hasSong = !!nowPlaying.compositeId;
  useEffect(() => {
    if (hasSong && !preloadedNext.current) preloadNext();
  }, [hasSong]);

  const getNext = async () => {
    const ready = preloadedNext.current;
    if (ready) {
      // Instant: already downloaded. Move the feed forward on the server;
      // if it hands back a different song (the feed changed meanwhile),
      // show that one instead.
      showSong(ready);
      getRandomClipUrl(user)
        .then((actual) => {
          const id = actual?.compositeData?.id;
          if (id && id !== ready.compositeData.id) showSong(actual);
        })
        .catch(() => { })
        .finally(preloadNext);
      preloadedNext.current = null;
      return;
    }
    showSong(await getRandomClipUrl(user));
    preloadNext();
  };

  const getPrev = async () => {
    // Like other music apps: a few seconds in, Previous restarts the song
    if (player.currentTime > 3) {
      await player.seekTo(0);
      return;
    }
    const previous = await getPrevClip(user).catch(() => null);
    if (!previous?.compositeData?.id) {
      // Nothing further back: start this song over
      await player.seekTo(0);
      return;
    }
    showSong(previous);
    // Going back changes what Next gives (it walks forward through history)
    preloadNext();
  }

  useEffect(() => {
    requestRecordingPermissionsAsync();
  }, []);

  // Keep the shared fallback background in sync with the current song's art
  useEffect(() => {
    setFallbackBackground(clips[0]?.artUri);
  }, [clips[0]?.artUri]);

  // Hamburger opens the menu: feed choice and profile
  const headerLeft =
    (<TouchableOpacity onPress={() => setFeedMenuOpen(true)} hitSlop={10}>
      {/* Material Symbols' expand_circle_down (the fonts.google.com one):
          outline when closed, filled while the menu is open. Its circle
          fills 800/960 of the box, so 29 makes it the same ~24pt circle as
          the artist page's plus circle (Ionicons add-circle-outline, 28). */}
      <MaterialSymbol name="expand_circle_down" size={SYMBOL_SIZE.circle} color={textColor} filled={feedMenuOpen} />
    </TouchableOpacity>)

  const headerCenter =
    (<BoldText style={styles.headerTitle}>
      {selectedFeed === 'following' ? 'Following' : 'Feed'}
    </BoldText>)

  const headerRight =
    <TouchableOpacity onPress={() => setSearch(true)} hitSlop={10}>
      <MaterialSymbol name="search" size={SYMBOL_SIZE.search} color={textColor} />
    </TouchableOpacity>

  const updateClip = nowPlaying.updateClip;

  // Record goes straight to recording over the song on screen. (A blank
  // recording starts from the recorder's New button.)
  const onRecord = () => {
    router.navigate({
      pathname: tabPath('recorder'),
      params: { newRecording: '0', compositeId: currentCompositeId },
    });
  }

  return (
    <TutorialProvider page="feed" steps={FEED_TUTORIAL} ready={!!clips[0]?.streamUri}>
    <View style={styles.container}>

      {/* Feed filter dropdown */}
      <Modal transparent animationType="fade" visible={feedMenuOpen} onRequestClose={() => setFeedMenuOpen(false)}>
        <TouchableOpacity style={styles.dropdownBackdrop} activeOpacity={1} onPress={() => setFeedMenuOpen(false)} />
        {/* Anchored under the hamburger, at the header's left edge (5%) */}
        <View style={[styles.dropdown, { top: insets.top + 52 }]}>
          <Text style={styles.dropdownLabel}>FEED</Text>
          {(['discover', 'following'] as const).map(opt => {
            const selected = selectedFeed === opt;
            return (
              <Pressable
                key={opt}
                style={({ pressed }) => [
                  styles.dropdownItem,
                  selected && styles.dropdownItemSelected,
                  pressed && styles.dropdownItemPressed,
                ]}
                onPress={() => { setSelectedFeed(opt); setFeedMenuOpen(false); getNext(); }}
              >
                <BoldText style={[styles.dropdownItemText, selected && styles.dropdownItemTextSelected]}>
                  {opt === 'discover' ? 'All' : 'Following'}
                </BoldText>
                {selected && <MaterialSymbol name="check" size={20} color="#FF2400" />}
              </Pressable>
            );
          })}
          <View style={styles.dropdownDivider} />

          {/* Share the tape on screen by link */}
          <Pressable
            style={({ pressed }) => [styles.dropdownItem, pressed && styles.dropdownItemPressed]}
            disabled={!currentCompositeId}
            onPress={() => {
              setFeedMenuOpen(false);
              shareCurrentTape();
            }}
          >
            <BoldText style={styles.dropdownItemText}>Share tape</BoldText>
            <MaterialSymbol name="ios_share" size={20} color="#111" />
          </Pressable>

          {/* Report the song on screen */}
          <Pressable
            style={({ pressed }) => [styles.dropdownItem, pressed && styles.dropdownItemPressed]}
            disabled={!currentCompositeId}
            onPress={() => {
              setFeedMenuOpen(false);
              setReportOpen(true);
            }}
          >
            <BoldText style={[styles.dropdownItemText, styles.dropdownItemDestructive]}>Report this tape</BoldText>
            <MaterialSymbol name="flag" size={20} color="#FF2400" />
          </Pressable>

          {/* Block the artist of the tape on screen (not yourself) */}
          {currentCompositeData?.artistId && currentCompositeData.artistId !== user.uid && (
            <Pressable
              style={({ pressed }) => [styles.dropdownItem, pressed && styles.dropdownItemPressed]}
              onPress={() => {
                setFeedMenuOpen(false);
                const artistId = currentCompositeData.artistId;
                const name = currentCompositeData.artistName || 'this artist';
                Alert.alert(`Block ${name}?`, "You won't see their tapes anywhere, including tapes with a layer of theirs. You'll also stop following them. They won't be told.", [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Block',
                    style: 'destructive',
                    onPress: async () => {
                      try {
                        await setBlocked(user, artistId, true, queryClient);
                        getNext(); // off their tape
                      } catch {
                        Alert.alert("Couldn't block", 'Please try again.');
                      }
                    },
                  },
                ]);
              }}
            >
              <BoldText style={[styles.dropdownItemText, styles.dropdownItemDestructive]} numberOfLines={1}>
                Block {currentCompositeData.artistName || 'this artist'}
              </BoldText>
              <MaterialSymbol name="block" size={20} color="#FF2400" />
            </Pressable>
          )}

          {/* Message the team */}
          <Pressable
            style={({ pressed }) => [styles.dropdownItem, pressed && styles.dropdownItemPressed]}
            onPress={() => {
              setFeedMenuOpen(false);
              setFeedbackOpen(true);
            }}
          >
            <BoldText style={styles.dropdownItemText}>Send feedback</BoldText>
            <MaterialSymbol name="feedback" size={20} color="#111" />
          </Pressable>
        </View>
      </Modal>

      {/* Sharing your own private tape: make the group it goes in */}
      <ShareSheet
        visible={makeGroupOpen}
        mode="makeGroup"
        initial={{ visibility: 'private' }}
        onCancel={() => setMakeGroupOpen(false)}
        onConfirm={() => { }}
        onGroupCreated={putTapeInGroup}
      />
      <ReportModal visible={reportOpen} onClose={() => setReportOpen(false)} compositeId={currentCompositeId} />
      <FeedbackModal visible={feedbackOpen} onClose={() => setFeedbackOpen(false)} />

      <Header
        leftContent={headerLeft}
        rightContent={headerRight}
        centerContent={headerCenter}
        backgroundImageSource={clips[0].artUri}
        // Only as tall as its buttons; the art is centered in the space below
        style={{ flex: 0 }}
      />

      <PlayerControls
        continuePlayingOnSongChange
        onAdd={toggleLike}
        liked={liked}
        onPlayChange={(state: boolean) =>
          setPlaying(state)}
        isPlaying={playing}
        onNext={getNext}
        onPrev={() => getPrev()}
        onRecord={() => onRecord()}
        isRecording={false}
        heights={[]}
        currentTime={player.currentTime}
        duration={player.duration}
        player={player}
        clips={clips}
        updateClip={updateClip}
      />

      {/* Full-screen search, on top of everything else */}
      {search && (
        <SearchOverlay
          user={user}
          backgroundImageSource={clips[0].artUri}
          onClose={() => setSearch(false)}
          onSelectArtist={(artistId) => {
            setSearch(false);
            router.navigate({ pathname: tabPath('artist'), params: { artistId } });
          }}
          onSelectSong={(artistId, compositeId) => {
            setSearch(false);
            // The artist page selects (and plays) this song when it opens
            router.navigate({ pathname: tabPath('artist'), params: { artistId, songId: compositeId } });
          }}
        />
      )}
    </View>
    </TutorialProvider>
  );

}

const styles = StyleSheet.create({
  container: {
    flex: 1, // This ensures the View takes up the entire screen
    justifyContent: 'space-between', // Centers content vertically
    alignItems: 'center', // Centers content horizontally
  },
  optionName: {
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
  songName: {
    fontSize: 16,
    marginLeft: '0%',
    marginTop: '5%',
    textAlign: 'left',
    letterSpacing: -0.5,
    fontFamily: 'Quicksand_400Regular',
},
  headerTitle: {
    fontSize: 17,
    color: '#fff',
    letterSpacing: 0.3,
  },

  dropdownBackdrop: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
  },
  // Menu rows match the artist song list and profile settings: rounded rows,
  // 4pt apart, no dividers, darken while pressed, selected item in red
  dropdown: {
    position: 'absolute',
    left: '5%',
    width: 220,
    padding: 6,
    borderRadius: 14,
    // Solid white card that lifts off the dark screen, like iOS menus in light mode
    backgroundColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 14,
    elevation: 10,
  },
  // White menu, so it uses dark text
  dropdownLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: 'rgba(0,0,0,0.4)',
    letterSpacing: 0.8,
    marginTop: 6,
    marginBottom: 6,
    marginLeft: 12,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 4,
    borderRadius: 10,
  },
  dropdownItemSelected: {
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  dropdownItemPressed: {
    backgroundColor: 'rgba(0,0,0,0.1)',
  },
  dropdownItemText: {
    fontSize: 15,
    color: '#111',
  },
  dropdownItemTextSelected: {
    color: '#FF2400',
  },
  dropdownItemDestructive: {
    color: '#FF2400',
  },
  dropdownDivider: {
    height: 1,
    backgroundColor: 'rgba(0,0,0,0.1)',
    marginHorizontal: 12,
    marginTop: 2,
    marginBottom: 6,
  },
});
