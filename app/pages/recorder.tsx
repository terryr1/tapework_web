import { ActivityIndicator, Alert, Platform, StyleSheet, TouchableOpacity } from 'react-native';

// Longest recording, matching the server's limit (upload-limits.ts)
const MAX_RECORDING_MS = 60 * 1000;
// Most layers a song can have, your new take included (the album art's
// largest layout; the server enforces it too)
const MAX_LAYERS = 9;
// The metronome's count-in starts on beat 2 of a bar (beat 1 is beat 0), so
// 3, 2, 1 fall on beats 2-4 and the take starts on the next downbeat
const COUNT_IN_START_BEAT = 1;

import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState
} from 'expo-audio';
import { File } from 'expo-file-system';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { fetch } from 'expo/fetch';
import { getAuth } from 'firebase/auth';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import {
  useAnimatedStyle,
  useSharedValue
} from "react-native-reanimated";
// import * as AudioInterface from 'tapework-audio-interface';
import { loadSongInTwoSteps } from '../api/mediaCache';
import { useClip, useRandomClip, useUserInfo } from '../api/tapeworkFunctions';
import { useGlobalAudioPlayer } from '../components/AudioPlayerContext';
import { useAccentColor } from '../components/ColorContext';
import Header from '../components/header';
import { ClipDetails } from '../components/mixtape/mixtape';
import { reportError } from '@/services/crashReporting';
import PlayerControls from '../components/playerControls';
import RecordCountdownModal from '../components/recordCountdownModal';
import { Text } from '../components/text';
import { getImageUrl, iconSize, textColor } from '../constants';
import { MaterialSymbol, SYMBOL_SIZE } from '../components/materialSymbols';
import { MetronomeButton, useMetronomeClicks, useMetronomeSettings } from '../components/metronome';
import { TutorialProvider, TutorialStep } from '../components/tutorial';

// First-time walkthrough of the recorder
const RECORDER_TUTORIAL: TutorialStep[] = [
  {
    target: 'art',
    title: 'Pick your layers',
    body: "Tap a tile to turn that layer on or off. Layers that are off when you save are left out of your new tape.",
  },
  {
    target: 'art',
    title: 'Set each layer\'s volume',
    body: 'Press and hold a tile, then slide up or down to make that layer louder or quieter. Your mix is saved with the tape.',
  },
  {
    target: 'record',
    title: 'Wear headphones',
    body: "Put headphones on before you record, so the mic only hears you and not the other layers. A quiet room helps too.",
  },
  {
    target: 'metronome',
    title: 'Keep time with the metronome',
    body: 'Tap here to turn on the metronome and set the BPM with − and +. It counts you in and clicks while you record, and is never saved in your tape.',
  },
];

export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const scale = Platform.OS === 'android' ? .5 : 1;

// iOS sends audio to the earpiece in recording mode, so switch to it only
// while a take is being recorded, and back to playback mode right after.
// The app starts in playback mode (the audio module sets it at launch).
let inRecordingMode = false;
const setRecordingMode = async (recording: boolean) => {
  // Only touch the audio session when the mode actually changes. Each change
  // can make iOS restart the audio engine on the main thread, which froze the
  // previous screen on display while the recorder was opening.
  if (recording === inRecordingMode) return;
  inRecordingMode = recording;
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: recording,
      // Keep playing when the app is in the background or the phone locks
      shouldPlayInBackground: true,
    });
  } catch (e) {
    console.warn('Failed to set audio mode', e);
  }
};

export interface RecorderProps {
  baseCompositeId: string,

}

export default function Recorder(props: RecorderProps) {

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  // Starts empty so the title bubble shows its "Name your recording" placeholder
  const [recordingName, setRecordingName] = useState<string>('');
  const [audioUri, setAudioUri] = useState('');
  const recorderState = useAudioRecorderState(audioRecorder);
  const player = useGlobalAudioPlayer();
  const nextPageAnimationValue = useSharedValue(0);
  const { accentColor } = useAccentColor();
  const [playing, setPlaying] = useState(false);
  const [heightSet, setHeightSet] = useState([[0, 0, 0, 0, 0, 0, 0]]);
  const router = useRouter();
  // newRecording "1": start blank. Otherwise record over a song: compositeId
  // if given (feed or artist page's current song), else the feed's song.
  const { newRecording, compositeId } = useLocalSearchParams<{ newRecording?: string; compositeId?: string }>();
  const isNewRecording = String(newRecording) === '1';
  const [clipDataList, setClipDataList] = useState<ClipDetails[]>([]);
  const [newClipData, setNewClipData] = useState<ClipDetails>({
    title: '',
    artistName: '',
    artistId: '',
    artUri: '',
    streamUri: '',
    enabled: true,
    id: ''
  });
  const [modalVisible, setModalVisible] = useState(false);
  // True from the moment record is tapped (countdown included) until the take
  // stops, so the playback controls hide immediately, not when the mic starts
  const [takeInProgress, setTakeInProgress] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  // An upload in progress: Save shows a spinner and can't be tapped again
  const [saving, setSaving] = useState(false);

  // Metronome: only while recording. It counts in during the 3-2-1 and
  // keeps going through the take. Never saved into the tape.
  const metronome = useMetronomeSettings();
  const isFocused = useIsFocused();
  // Each take restarts the clicks one beat into a bar: the 3-2-1 lands on
  // beats 2, 3 and 4, and the take starts on the next bar's beat 1
  const [countInKey, setCountInKey] = useState(0);
  // From the count-in until the take stops, so the clicks carry straight on
  // from the 3-2-1 into the take without a restart
  const [countedIn, setCountedIn] = useState(false);
  const metronomeClock = useMetronomeClicks(
    // Only for a take (its count-in included), not when playing back
    metronome.on && isFocused && (countedIn || recorderState.isRecording),
    metronome.bpm,
    { beat: COUNT_IN_START_BEAT, key: countInKey },
  );

  const auth = getAuth();
  // The user this screen opened with. Kept for the screen's lifetime: right
  // after sign-out the screen can render once more before it closes, and
  // reading auth.currentUser then (null) would crash it.
  const [user] = useState(() => auth.currentUser);

  if (!user) {
    throw new Error("User not signed in");
  }

  const {
    data: randomClipResponse,
    isLoading,
    isFetching,
    refetch,
  } = useRandomClip(user);

  const {
    data: userResponse,
  } = useUserInfo(user);

  const play = async () => {
    player.currentTime > 0 ? await player.resume() :
      await player.play(clipDataList.map(clip => new URL(clip.streamUri).pathname), clipDataList.map(clip => clip.enabled));
  }

  //loop length is player.duration

  // Which song is current, so an older song's downloads finishing late
  // can't replace a newer one
  const songToken = useRef(0);

  // (Muting tiles is handled by the player controls, which know which loaded
  // track each tile is. A second copy here counted tracks without the new
  // take, so after recording it muted the wrong ones.)

  // The mic didn't start: end the take so the controls come back
  const takeFailed = async (e: unknown) => {
    console.warn('Failed to start recording', e);
    reportError(e, { where: 'start recording' });
    setTakeInProgress(false);
    setCountedIn(false);
    setModalVisible(false);
    // Your previous take is still the one you have: hear it again
    if (newClipData.streamUri) player.toggleTrack(0, newClipData.enabled && (newClipData.volume ?? 1) > 0);
    await setRecordingMode(false);
  };

  // Before the 3-2-1: switch to recording mode and get the mic ready, so
  // the take can start right on the count's last beat. (Switching modes can
  // briefly interrupt audio, so it happens before the metronome counts in.)
  // Recording mode only for the length of the take: on iOS it routes
  // playback to the earpiece, so it must not stay on afterwards.
  const prepareTake = async () => {
    try {
      // Recording again: silence your previous take (always the first loaded
      // track) so you only hear the layers. The new take replaces it.
      if (newClipData.streamUri) await player.toggleTrack(0, false);
      await setRecordingMode(true);
      await audioRecorder.prepareToRecordAsync({ isMeteringEnabled: true, ...RecordingPresets.HIGH_QUALITY });
      return true;
    } catch (e) {
      await takeFailed(e);
      return false;
    }
  };

  // When the countdown ends: record, with the layers playing
  const startTake = () => {
    try {
      audioRecorder.record();
      play();
    } catch (e) {
      takeFailed(e);
    }
  };

  const record = async () => {
    if (recorderState.isRecording) {
      stopRecording();
    }
  };

  // Recordings are capped at 60 seconds: the take stops itself there (the
  // server also rejects anything longer)
  useEffect(() => {
    if (recorderState.isRecording && (recorderState.durationMillis ?? 0) >= MAX_RECORDING_MS) {
      stopRecording();
    }
  }, [recorderState.isRecording, recorderState.durationMillis]);

  useEffect(() => {
    if (recorderState.metering) {
      const level = Math.max(-50, recorderState.metering);
      // Convert to 0–1 range
      const normalized = (level + 50) / 50;

      setHeightSet([[0, 0, 0, normalized * 50, 0, 0, 0]]);
    }
  }, [recorderState.metering]);


  const stopRecording = async () => {
    // The take is over: playback controls come back once the take has loaded
    setTakeInProgress(false);
    setCountedIn(false);
    // The recording will be available on `audioRecorder.uri`.
    await audioRecorder.stop();
    // Back to playback mode so previews and the feed use the speaker again
    await setRecordingMode(false);

    if (audioRecorder.uri) {
      setAudioUri(audioRecorder.uri);

      setNewClipData({
        ...newClipData,
        streamUri: audioRecorder.uri,
      })
    }
    setHeightSet([[0, 0, 0, 0, 0, 0, 0]]);
  };

  useEffect(() => {
    // Let the screen draw first, then check the mic permission (the feed
    // already asked, so this is normally instant). Playback mode is already
    // on; record() switches to recording mode only for the length of a take.
    const frame = requestAnimationFrame(async () => {
      const status = await AudioModule.requestRecordingPermissionsAsync();
      if (!status.granted) {
        alert('Permission to access microphone was denied');
      }
    });

    // Leaving the screen (even mid-take): stop recording and restore playback
    // mode, or the feed keeps playing through the earpiece.
    return () => {
      cancelAnimationFrame(frame);
      // The recorder hook may already have released its native object by
      // the time this cleanup runs, so a synchronous throw is possible here.
      try {
        if (audioRecorder.isRecording) {
          audioRecorder.stop().catch(() => { });
        }
      } catch (e) { }
      setRecordingMode(false);
    };
  }, []);

  // The song to record over. The feed and artist page store each song's data
  // as it's shown, so this is usually already cached.
  const { data: chosenSongResponse } = useClip(user, compositeId || '');
  const backingSong = compositeId ? chosenSongResponse : randomClipResponse;

  useEffect(() => {
    if (isNewRecording) {
      // Blank recording: no backing tracks. Also cancels a backing song that
      // was still loading when New was tapped.
      songToken.current++;
      setClipDataList([]);
      return;
    }
    if (backingSong?.clipData) {
      // Art shows right away; audio follows from the shared download cache
      // (usually instant: it's the song that was just playing)
      const token = ++songToken.current;
      loadSongInTwoSteps(backingSong.clipData, setClipDataList as any, () => token === songToken.current);
    }
  }, [backingSong, isNewRecording]);

  useEffect(() => {
    if (userResponse) {
      setNewClipData({
        title: 'New Recording',
        artistName: userResponse.userData.name,
        artistId: user.uid,
        artUri: getImageUrl(user.uid),
        streamUri: '',
        enabled: true,
        id: ''
      })
    }
  }, [userResponse])

  //call api with clip ids to get clip data.

  // (No explicit toggle for now: explicit labels will come from audio
  // analysis later. The server still marks a song explicit when a layer it
  // keeps is explicit.)

  const onSave = async () => {
    const file = new File(audioUri);
    const title = recordingName.trim();
    if (!title) return;
    // Your own take turned off (or at 0%) would save a silent layer
    if (!newClipData.enabled || (newClipData.volume ?? 1) <= 0) {
      Alert.alert('Your take is turned off', 'Turn your tile back on to save your recording.');
      return;
    }
    // Only the layers that are on (and above 0%) go into the new song, with
    // the volume each one is set to
    const kept = clipDataList.filter(clip => clip.enabled && (clip.volume ?? 1) > 0);
    const keptClipIds = kept.map(clip => clip.id).join(',');
    const volumeOf = (clip: ClipDetails) => Math.min(Math.max(clip.volume ?? 1, 0), 1).toFixed(2);
    const volumes = kept.map(clip => `${clip.id}:${volumeOf(clip)}`).join(',');
    const ownVolume = volumeOf(newClipData);

    // Spinner in place of Save until the upload finishes (or fails)
    if (saving) return;
    setSaving(true);

    const getUploadUrl = async () => {
      const idToken = await user.getIdToken();

      const response = await fetch("https://tapework-6sddqqy7.uc.gateway.dev/get-upload-url", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          fileName: `${title}.m4a`,
          mediaType: 'clip',
          clipIds: keptClipIds,
          // The mix (signed into the upload link, so sent the same below)
          ...(volumes ? { volumes } : {}),
          ownVolume,
        })
      });
      return response;
    }

    getUploadUrl()
      .then(async response => {
        // Daily limit reached (10 recordings a day): say so instead of failing quietly
        if (response.status === 403) {
          Alert.alert('Account suspended', "This account can't post recordings.");
          return;
        }
        if (response.status === 429) {
          const body = await response.json().catch(() => ({}));
          Alert.alert('Daily limit reached', body?.message ?? 'You can save up to 10 recordings a day. Try again tomorrow.');
          return;
        }
        const data = await response.json();

        try {
          if (!data.uploadUrl) {
            throw new Error('no upload url');
          }

          const put = await fetch(data.uploadUrl, {
            method: 'PUT',
            body: file.readableStream(),
            headers: {
              "content-type": 'application/octet-stream',
              // Signed into the upload link, so they must match what was sent above
              'x-goog-meta-clip-ids': keptClipIds,
              ...(volumes ? { 'x-goog-meta-volumes': volumes } : {}),
              'x-goog-meta-own-volume': ownVolume,
            },
          });
          // fetch doesn't throw on a rejected upload, so check the status
          if (!put.ok) throw new Error(`upload failed (${put.status}): ${(await put.text()).slice(0, 300)}`);
          setSaveSuccess(true);

        } catch (error) {
          console.log(error);
          reportError(error, { where: 'recorder upload' });
          Alert.alert("Couldn't save your recording", 'Please try again.');
        }
      })
      .catch(error => {
        console.error(error);
        reportError(error, { where: 'recorder upload link' });
        Alert.alert("Couldn't save your recording", 'Please check your connection and try again.');
      })
      .finally(() => setSaving(false));
  }

  // Back to wherever the recorder was opened from (feed or artist page)
  const leftContent = (<TouchableOpacity onPress={() => {
    router.canGoBack() ? router.back() : router.navigate('/feed');
  }} hitSlop={10}>
    <MaterialSymbol name="arrow_back_ios_new" size={SYMBOL_SIZE.back} color={textColor} />
  </TouchableOpacity>);

  // Save top right; dimmed and disabled until there's a take and a name
  const canSave = !!audioUri && !recorderState.isRecording && recordingName.trim().length > 0;
  const rightContent = saving
    ? <ActivityIndicator color="#FF2400" accessibilityLabel="Saving" />
    : (<TouchableOpacity onPress={async () => await onSave()} disabled={!canSave} hitSlop={10}>
      <Text style={[styles.headerAction, !canSave && styles.headerActionDisabled]}>Save</Text>
    </TouchableOpacity>);

  const animatedStyleSong = useAnimatedStyle(() => ({
    width: 300,
    alignItems: 'flex-start',
    transform: [{ translateX: nextPageAnimationValue.value }],
  }));

  // --- Songs are capped at 9 layers ---
  // Recording over a full song: first pick a layer to take out of your
  // version (the original song keeps it). Until then only the song's layers
  // show, and tapping one offers to remove it.
  const needsRoom = !isNewRecording && clipDataList.length >= MAX_LAYERS;
  const askedForRoom = useRef(false);
  useEffect(() => {
    if (needsRoom && !askedForRoom.current) {
      askedForRoom.current = true;
      Alert.alert(
        'This tape is full',
        `Tapes can have up to ${MAX_LAYERS} layers. Tap a layer to remove it from your version and make room for yours.`,
      );
    }
  }, [needsRoom]);

  const confirmRemoveLayer = (index: number) => {
    const layer = clipDataList[index];
    if (!layer) return;
    Alert.alert(
      'Remove this layer?',
      `${layer.title || 'Untitled'} by ${layer.artistName || 'unknown'} won't be in your version. The original tape keeps it.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => setClipDataList((prev) => prev.filter((_, i) => i !== index)),
        },
      ],
    );
  };

  // Tile 0 is your new take; the rest are the layers you're recording over
  const updateClip = (index: number, updatedClip: ClipDetails) => {
    if (index === 0) {
      setNewClipData(updatedClip);
      return;
    }
    setClipDataList((prevClips) => {
      const newClips = [...prevClips];
      newClips[index - 1] = updatedClip;
      return newClips;
    });
  };

  return (
    <TutorialProvider page="recorder" steps={RECORDER_TUTORIAL} ready={!needsRoom}>
    <View style={styles.container}>
      <RecordCountdownModal
        modalVisible={modalVisible}
        updateModalVisible={setModalVisible}
        onComplete={startTake}
        // Metronome on: 3, 2, 1 on its clicks
        beat={metronome.on ? 60 / metronome.bpm : undefined}
        startBeat={COUNT_IN_START_BEAT}
        metronomeTime={metronome.on ? metronomeClock.time : undefined}
      />

      {/* Success overlay */}
      {saveSuccess && (
        <View style={styles.successOverlay}>
          <Text style={styles.successEmoji}>✅</Text>
          <Text style={styles.successTitle}>Shared!</Text>
          <Text style={styles.successSubtitle}>Your layer has been added to the feed</Text>
          <View style={styles.successButtons}>
            <TouchableOpacity style={styles.successSecondary} onPress={() => router.navigate('/feed')}>
              <Text style={styles.successSecondaryText}>Back to feed</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.successPrimary} onPress={() => { setSaveSuccess(false); setAudioUri(''); }}>
              <Text style={styles.successPrimaryText}>Record more</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <Header
        leftContent={leftContent}
        rightContent={rightContent}
        centerContent={needsRoom
          ? <Text style={styles.pickHint} numberOfLines={1}>Tap a layer to remove</Text>
          : (
            <MetronomeButton
              on={metronome.on}
              bpm={metronome.bpm}
              onChangeOn={metronome.setOn}
              onChangeBpm={metronome.setBpm}
              disabled={recorderState.isRecording}
            />
          )}
        backgroundImageSource={newClipData.artUri}
        // Only as tall as its buttons; the art is centered in the space below
        style={{ flex: 0 }}
      />
      <PlayerControls
        onAdd={() => { }}
        onPlayChange={() => setPlaying(!playing)}
        isPlaying={playing}
        onNext={() => { }}
        onPrev={() => { }}
        onRecord={() => {
          if (needsRoom) {
            Alert.alert('Make room first', `Tap a layer to remove it. Tapes can have up to ${MAX_LAYERS} layers.`);
            return;
          }
          if (recorderState.isRecording) {
            record(); // stops the take
          } else if (!takeInProgress) {
            setTakeInProgress(true); // hide playback right away, before the countdown
            // Mic ready first, then the count-in (restarting the metronome
            // so its clicks line up with 3, 2, 1)
            prepareTake().then((ready) => {
              if (!ready) return;
              setCountInKey((k) => k + 1);
              setCountedIn(true);
              setModalVisible(true);
            });
          }
        }}
        isRecording={recorderState.isRecording}
        takeInProgress={takeInProgress}
        heights={heightSet[0]}
        currentTime={player.currentTime}
        duration={player.duration}
        player={player}
        // A full song shows only its layers (no tile for your take yet),
        // and a tap on one offers to remove it
        clips={needsRoom ? clipDataList : [newClipData, ...clipDataList]}
        editOptions={{ onNameChange: (newName: string) => setRecordingName(newName), name: recordingName }}
        updateClip={needsRoom ? (index: number) => confirmRemoveLayer(index) : updateClip}
        pickToRemove={needsRoom}
      />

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
  songName: {
    color: textColor,
    fontSize: 28,
    fontWeight: '500',
    marginBottom: 12,
    letterSpacing: 0.5,
    textAlign: 'left',
    maxWidth: '90%', // keep it from overflowing horizontally
    fontFamily: 'Quicksand_600SemiBold',
  },
  artistName: {
    color: textColor,
    fontSize: 20,
    fontWeight: '400',
    marginBottom: -30,
    letterSpacing: 0.5,
    textAlign: 'left',
    maxWidth: '90%', // keep it from overflowing horizontally
  },
  headerAction: {
    color: '#FF2400',
    fontSize: 17,
    fontWeight: '700',
  },
  headerActionDisabled: {
    opacity: 0.35,
  },
  pickHint: {
    color: '#fff',
    fontSize: 14,
  },

  successOverlay: {
    position: 'absolute',
    inset: 0,
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.88)',
    zIndex: 100,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  successEmoji: {
    fontSize: 48,
  },
  successTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#fff',
    fontFamily: 'Quicksand_600SemiBold',
  },
  successSubtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.5)',
    textAlign: 'center',
    maxWidth: 220,
  },
  successButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  successSecondary: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  successSecondaryText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  successPrimary: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: '#FF2400',
  },
  successPrimaryText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
});
