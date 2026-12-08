import { Alert, Platform, StyleSheet, TouchableOpacity } from 'react-native';

// Longest recording, matching the server's limit (upload-limits.ts)
const MAX_RECORDING_MS = 60 * 1000;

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
import PlayerControls from '../components/playerControls';
import RecordCountdownModal from '../components/recordCountdownModal';
import { Text } from '../components/text';
import { getImageUrl, iconSize, textColor } from '../constants';
import { MaterialSymbol, SYMBOL_SIZE } from '../components/materialSymbols';
import ExplicitBadge from '../components/explicitBadge';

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

  useEffect(() => {
    const toggleClips = async () => {
      clipDataList.forEach((clip, index) => {
        player.toggleTrack(index, clip.enabled)
      }
      );
    }

    toggleClips();

  }, [clipDataList])

  const record = async () => {
    if (recorderState.isRecording) {
      stopRecording();
    } else {
      // Recording mode only for the length of the take: on iOS it routes
      // playback to the earpiece, so it must not stay on afterwards.
      try {
        await setRecordingMode(true);
        await audioRecorder.prepareToRecordAsync({ isMeteringEnabled: true, ...RecordingPresets.HIGH_QUALITY });
        audioRecorder.record();
        play();
      } catch (e) {
        // The mic didn't start: end the take so the controls come back
        console.warn('Failed to start recording', e);
        setTakeInProgress(false);
        await setRecordingMode(false);
      }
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

  // Explicit: the creator marks their recording (like Spotify's E). Recording
  // over an explicit song makes the new one explicit too, so the toggle is
  // locked on then. (The server works this out as well.)
  const [markedExplicit, setMarkedExplicit] = useState(false);
  const backingExplicit = !isNewRecording &&
    (backingSong?.compositeData?.explicit === true || clipDataList.some((clip: any) => clip.explicit === true));
  const explicit = markedExplicit || backingExplicit;

  const onSave = async () => {
    const file = new File(audioUri);

    const getUploadUrl = async () => {
      const idToken = await user.getIdToken();

      const response = await fetch("https://tapework-6sddqqy7.uc.gateway.dev/get-upload-url", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        // Unnamed recordings save as "New recording", not a bare ".m4a"
        body: JSON.stringify({ fileName: `${recordingName.trim() || 'New recording'}.m4a`, mediaType: 'clip', clipIds: clipDataList.map(clip => clip.id).join(','), explicit })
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

          await fetch(data.uploadUrl, {
            method: 'PUT',
            body: file.readableStream(),
            headers: {
              "content-type": 'application/octet-stream',
              'x-goog-meta-clip-ids': clipDataList.map(clip => clip.id).join(','),
              // Signed into the upload link, so it must match what was sent above
              'x-goog-meta-explicit': explicit ? 'true' : 'false',
            },
          });
          setSaveSuccess(true);

        } catch (error) {
          console.log(error);
        }
      })
      .catch(error => console.error(error));
  }

  // Back to wherever the recorder was opened from (feed or artist page)
  const leftContent = (<TouchableOpacity onPress={() => {
    router.canGoBack() ? router.back() : router.navigate('/feed');
  }} hitSlop={10}>
    <MaterialSymbol name="arrow_back_ios_new" size={SYMBOL_SIZE.back} color={textColor} />
  </TouchableOpacity>);

  // Save top right; dimmed and disabled until there's a take to save
  const canSave = !!audioUri && !recorderState.isRecording;
  const rightContent = (<TouchableOpacity onPress={async () => await onSave()} disabled={!canSave} hitSlop={10}>
    <Text style={[styles.headerAction, !canSave && styles.headerActionDisabled]}>Save</Text>
  </TouchableOpacity>);

  const animatedStyleSong = useAnimatedStyle(() => ({
    width: 300,
    alignItems: 'flex-start',
    transform: [{ translateX: nextPageAnimationValue.value }],
  }));

  const updateClip = (index: number, updatedClip: ClipDetails) => {
    setClipDataList((prevClips) => {
      const newClips = [...prevClips];
      newClips[index - 1] = updatedClip;
      return newClips;
    });
  };

  return (
    <View style={styles.container}>
      <RecordCountdownModal modalVisible={modalVisible} updateModalVisible={setModalVisible} onComplete={() => record(play)}></RecordCountdownModal>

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
        centerContent={
          <TouchableOpacity
            onPress={() => setMarkedExplicit((v) => !v)}
            disabled={backingExplicit}
            hitSlop={10}
            accessibilityRole="switch"
            accessibilityState={{ checked: explicit, disabled: backingExplicit }}
            accessibilityLabel={backingExplicit ? 'Explicit, because the song you are recording over is explicit' : 'Explicit'}
            style={[styles.explicitToggle, explicit && styles.explicitToggleOn]}
          >
            <ExplicitBadge on={explicit} />
            <Text style={[styles.explicitLabel, explicit && styles.explicitLabelOn]}>Explicit</Text>
          </TouchableOpacity>
        }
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
          if (recorderState.isRecording) {
            record(); // stops the take
          } else {
            setTakeInProgress(true); // hide playback right away, before the countdown
            setModalVisible(true);
          }
        }}
        isRecording={recorderState.isRecording}
        takeInProgress={takeInProgress}
        heights={heightSet[0]}
        currentTime={player.currentTime}
        duration={player.duration}
        player={player}
        clips={[newClipData, ...clipDataList]}
        editOptions={{ onNameChange: (newName: string) => setRecordingName(newName), name: recordingName }}
        updateClip={updateClip}
      />

    </View>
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
  // Header pill: dim outline when off, white when the recording is explicit
  explicitToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  explicitToggleOn: {
    borderColor: '#fff',
  },
  explicitLabel: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.55)',
  },
  explicitLabelOn: {
    color: '#fff',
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
