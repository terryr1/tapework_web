import { ActivityIndicator, Alert, Platform, StyleSheet, TouchableOpacity } from 'react-native';
import { api } from '@/services/env';

// Longest layer, matching the server's limit (upload-limits.ts). A take can
// run longer, up to MAX_TAKE_SECONDS: then you pick the part to keep.
const MAX_LAYER_SECONDS = 3 * 60;
const MAX_TAKE_SECONDS = 5 * 60;
// Most layers a song can have, your new take included (the album art's
// largest layout; the server enforces it too)
const MAX_LAYERS = 9;
// The metronome's count-in starts on beat 2 of a bar (beat 1 is beat 0), so
// 3, 2, 1 fall on beats 2-4 and the take starts on the next downbeat
const COUNT_IN_START_BEAT = 1;

import Ionicons from '@expo/vector-icons/Ionicons';
import { AudioModule } from 'expo-audio';
import { File } from 'expo-file-system';
import { NativeAudioInterfaceModule as NativeAudio } from '@/modules/native-audio-interface';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { fetch } from 'expo/fetch';
import { getAuth } from 'firebase/auth';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  useAnimatedStyle,
  useSharedValue
} from "react-native-reanimated";
// import * as AudioInterface from 'tapework-audio-interface';
import { loadSongInTwoSteps } from '../api/mediaCache';
import { patchOwnTape, Sharing, sharingOf, showSavedTape, useClip, useRandomClip, useUserInfo, watchEditedTape } from '../api/tapeworkFunctions';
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
import { useMetronomeClicks, useMetronomeSettings } from '../components/metronome';
import { RecorderSettingsButton, useRecorderSettings } from '../components/recorderSettings';
import { TutorialProvider, TutorialStep } from '../components/tutorial';
import TakeWindowSlider from '../components/takeWindowSlider';
import ShareSheet from '../components/shareSheet';

// 75 -> "1:15"
const formatClock = (seconds: number) => {
  const s = Math.max(Math.round(seconds), 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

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
    target: 'settings',
    title: 'Recording settings',
    body: 'Tap here to choose your mic, turn background noise reduction on or off, and set up the metronome. After a take, switch noise reduction to hear the difference before you save.',
  },
];

export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const scale = Platform.OS === 'android' ? .5 : 1;

// Recording runs in the app's own audio module (with the mic you choose and
// background noise reduction). While the recorder is open the audio session
// is in play-and-record mode with that mic; playback goes to the speaker or
// your headphones as usual, at full quality unless the mic is a Bluetooth
// headset's. Closing the recorder goes back to playback only.

export interface RecorderProps {
  baseCompositeId: string,

}

export default function Recorder(props: RecorderProps) {

  // Starts empty so the title bubble shows its "Name your recording" placeholder
  const [recordingName, setRecordingName] = useState<string>('');
  // The take's files: as recorded, and with background noise reduced
  const [takeFiles, setTakeFiles] = useState<{ raw: string; clean?: string } | null>(null);
  // Seconds recorded so far, for the timer while recording
  const [recordedSeconds, setRecordedSeconds] = useState(0);
  // The last take's length and the part you keep, for the trim slider (any
  // take, short or long). Your layer is that part, starting at 0:00 with
  // the other layers.
  const [longTake, setLongTake] = useState<{ length: number; start: number; end: number } | null>(null);
  // Cutting the chosen part out of the take: Save waits for it
  const [trimming, setTrimming] = useState(false);
  // Loop button: the layers (and playback) repeat instead of playing once.
  // Off again whenever the recorder closes (see below).
  const [loop, setLoop] = useState(false);
  const trimToken = useRef(0);
  const [isRecording, setIsRecording] = useState(false);
  // Mic and noise reduction
  const settings = useRecorderSettings();
  // The take you hear (and save): cleaned up when noise reduction is on
  const audioUri = takeFiles ? (settings.denoise && takeFiles.clean ? takeFiles.clean : takeFiles.raw) : '';
  const player = useGlobalAudioPlayer();
  // Leaving the recorder: the loop button's loop ends with it
  useEffect(() => () => { player.setLoop(false); }, []);
  const nextPageAnimationValue = useSharedValue(0);
  const { accentColor } = useAccentColor();
  const [playing, setPlaying] = useState(false);
  const router = useRouter();
  // newRecording "1": start blank. Otherwise record over a song: compositeId
  // if given (feed or artist page's current song), else the feed's song.
  // editCompositeId: edit one of your tapes. It opens as it was saved (your
  // layer, the layers under it, the mix and the name). Save with no new
  // take keeps your audio and saves the rest; record a new take and Save
  // replaces your layer in that same tape.
  const { newRecording, compositeId, editCompositeId } = useLocalSearchParams<{ newRecording?: string; compositeId?: string; editCompositeId?: string }>();
  const editingId = typeof editCompositeId === 'string' && editCompositeId ? editCompositeId : '';
  const isEditing = !!editingId;
  const isNewRecording = !isEditing && String(newRecording) === '1';
  const queryClient = useQueryClient();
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
    metronome.on && isFocused && (countedIn || isRecording),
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

  // A take always plays the layers from the top, so it lines up with them
  // when saved (resuming mid-song would put it out of place)
  const playFromStart = async () => {
    await player.play();
  }

  //loop length is player.duration

  // Which song is current, so an older song's downloads finishing late
  // can't replace a newer one
  const songToken = useRef(0);

  // (Muting tiles is handled by the player controls, which know which loaded
  // track each tile is. A second copy here counted tracks without the new
  // take, so after recording it muted the wrong ones.)

  // The mic didn't start: end the take so the controls come back
  const takeFailed = (e: unknown) => {
    console.warn('Failed to start recording', e);
    reportError(e, { where: 'start recording' });
    NativeAudio.cancelRecording?.();
    setTakeInProgress(false);
    setCountedIn(false);
    setModalVisible(false);
    setIsRecording(false);
    // Your previous take is still the one you have: hear it again
    if (newClipData.streamUri) player.toggleTrack(0, newClipData.enabled && (newClipData.volume ?? 1) > 0);
    Alert.alert("Couldn't start recording", 'Check that Tapework can use the microphone, then try again.');
  };

  // Before the 3-2-1: start listening, so the take can start right on the
  // count's last beat, and the quiet while you wait is a sample of the
  // room's background noise for the noise reduction
  const prepareTake = async () => {
    // A new take replaces the last one, long or not
    trimToken.current++;
    setLongTake(null);
    setTrimming(false);
    setRecordedSeconds(0);
    try {
      // Recording again: silence your previous take (always the first loaded
      // track) so you only hear the layers. The new take replaces it.
      if (newClipData.streamUri) await player.toggleTrack(0, false);
      if (!NativeAudio.prepareRecording) throw new Error('This app build cannot record');
      await NativeAudio.prepareRecording();
      return true;
    } catch (e) {
      takeFailed(e);
      return false;
    }
  };

  // When the countdown ends: record, with the layers playing from the top.
  // startRecording right before play, so the take lines up with them.
  const startTake = () => {
    try {
      NativeAudio.startRecording?.();
      playFromStart();
      setIsRecording(true);
    } catch (e) {
      takeFailed(e);
    }
  };

  const record = async () => {
    if (isRecording) {
      stopRecording();
    }
  };

  // A take stops itself at its longest: 5 minutes on a new tape, 3 minutes
  // over layers (only the first 3 minutes can be kept there). The timer
  // shows how long it's been.
  const takeLimit = clipDataList.length > 0 ? MAX_LAYER_SECONDS : MAX_TAKE_SECONDS;
  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => {
      const seconds = NativeAudio.getRecordingTime?.() ?? 0;
      setRecordedSeconds(seconds);
      if (seconds >= takeLimit) stopRecording();
    }, 200);
    return () => clearInterval(timer);
  }, [isRecording, takeLimit]);

  // Recording over layers: the start stays at 0:00 so your take stays lined
  // up with them; only the end handle moves (to cut what's left after you
  // stop), within the take's first 3 minutes. A new tape: both handles move.
  const overLayers = clipDataList.length > 0;

  // Writes the part of a long take from start to end as your layer's files
  // (noise reduction runs on that part only). A newer pick wins over one
  // still being cut.
  const trimTake = async (start: number, end: number) => {
    const token = ++trimToken.current;
    setTrimming(true);
    try {
      const files = await NativeAudio.trimRecording?.(start, end);
      if (token !== trimToken.current) return;
      if (files?.raw) setTakeFiles({ raw: files.raw, clean: files.clean });
      else throw new Error('trim returned no file');
    } catch (e) {
      if (token !== trimToken.current) return;
      reportError(e, { where: 'trim take' });
      Alert.alert("Couldn't cut that part", 'Please try moving the slider again.');
    } finally {
      if (token === trimToken.current) setTrimming(false);
    }
  };

  const stopping = useRef(false);
  const stopRecording = async () => {
    if (stopping.current) return;
    stopping.current = true;
    // The take is over: playback controls come back once the take has loaded
    setTakeInProgress(false);
    setCountedIn(false);
    setIsRecording(false);
    try {
      // Up to 3 minutes: writes the take as recorded and with background
      // noise reduced, all of it kept to start with. Longer: only measures
      // it, and the first 3 minutes are kept to start with. Either way the
      // slider can then trim it.
      const files = await NativeAudio.stopRecording?.(MAX_LAYER_SECONDS);
      if (files?.raw) {
        setTakeFiles({ raw: files.raw, clean: files.clean });
        setLongTake({ length: files.duration, start: 0, end: files.duration });
      } else if (files && files.duration > MAX_LAYER_SECONDS) {
        setLongTake({ length: files.duration, start: 0, end: MAX_LAYER_SECONDS });
        await trimTake(0, MAX_LAYER_SECONDS);
      }
    } catch (e) {
      reportError(e, { where: 'stop recording' });
      Alert.alert("Couldn't save the take", 'Please try recording again.');
    } finally {
      stopping.current = false;
    }
  };

  // The take on your tile: switching noise reduction swaps between the two
  // files straight away, so you can hear the difference before saving
  useEffect(() => {
    if (!audioUri) return;
    setNewClipData((prev) => ({ ...prev, streamUri: audioUri }));
  }, [audioUri]);

  // While the recorder is open: record mode with your chosen mic (again
  // whenever you pick another one)
  const [micReady, setMicReady] = useState(false);
  useEffect(() => {
    if (!settings.loaded || !micReady) return;
    NativeAudio.enterRecordMode?.(settings.micId).catch((e) => console.warn('Could not switch mic', e));
  }, [settings.loaded, micReady, settings.micId]);

  useEffect(() => {
    // Let the screen draw first, then check the mic permission (the feed
    // already asked, so this is normally instant) and switch to record mode
    const frame = requestAnimationFrame(async () => {
      const status = await AudioModule.requestRecordingPermissionsAsync();
      if (!status.granted) {
        alert('Permission to access microphone was denied');
        return;
      }
      setMicReady(true);
    });

    // Leaving the screen (even mid-take): stop recording and go back to
    // playback only
    return () => {
      cancelAnimationFrame(frame);
      NativeAudio.cancelRecording?.();
      NativeAudio.exitRecordMode?.().catch(() => { });
    };
  }, []);

  // The song to record over. The feed and artist page store each song's data
  // as it's shown, so this is usually already cached.
  const { data: chosenSongResponse } = useClip(user, compositeId || '', !isEditing);
  const backingSong = compositeId ? chosenSongResponse : randomClipResponse;

  // Editing: the tape as saved. Its newest layer is yours (the tile you
  // record on); the rest are the layers it was recorded over.
  const { data: editedTape } = useClip(user, editingId, isEditing);
  const editLoaded = useRef(false);
  useEffect(() => {
    if (!isEditing || !editedTape?.clipData?.length || editLoaded.current) return;
    const [own] = editedTape.clipData;
    if (own?.artistId !== user.uid) {
      Alert.alert("Can't edit this tape", 'You can only edit your own tapes.');
      router.canGoBack() ? router.back() : router.navigate('/feed');
      return;
    }
    editLoaded.current = true;
    setRecordingName(editedTape.compositeData?.title || own.title || '');
    const token = ++songToken.current;
    let loaded: any[] = [];
    loadSongInTwoSteps(editedTape.clipData, (update) => {
      loaded = update(loaded);
      const [mine, ...others] = loaded;
      if (mine) setNewClipData((prev) => ({ ...prev, ...mine, enabled: true }));
      setClipDataList(others);
    }, () => token === songToken.current);
  }, [isEditing, editedTape]);

  useEffect(() => {
    // Editing loads its layers above
    if (isEditing) return;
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
    // Editing: your tile is your saved layer (set above)
    if (isEditing) return;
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

  // After saving: the tape's lists and players show the new version
  const refreshTapes = () => {
    queryClient.invalidateQueries({ queryKey: ['artistClips'] });
    queryClient.invalidateQueries({ queryKey: ['clip'] });
    queryClient.invalidateQueries({ queryKey: ['likedClips'] });
  };

  // Editing with no new take: your audio stays exactly as it is; the name,
  // the volumes and which layers stay are saved to the same tape
  const saveEdit = async (title: string, keptClipIds: string, volumes: string, sharing: Record<string, string>, picked: Sharing) => {
    setSaving(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(api('/update-composite'), {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ compositeId: editingId, title, clipIds: keptClipIds, volumes, ...sharing }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw Object.assign(new Error(`update-composite failed (${res.status})`), { message2: body?.message });
      }
      // Your page shows the changes at once, then the server's copy
      patchOwnTape(queryClient, user.uid, editingId, {
        title,
        visibility: picked.visibility,
        groupId: picked.groupId ?? undefined,
        clipIds: [...keptClipIds.split(',').filter(Boolean), newClipData.id].filter(Boolean),
      });
      refreshTapes();
      setSaveSuccess(true);
    } catch (error: any) {
      reportError(error, { where: 'save tape edit' });
      Alert.alert("Couldn't save your changes", error?.message2 ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // Save: first ask who can hear it (the sheet), then save with that
  const [shareOpen, setShareOpen] = useState(false);
  const askWhoCanHear = () => {
    if (!recordingName.trim() || saving) return;
    // Your own take turned off (or at 0%) would save a silent layer
    if (!newClipData.enabled || (newClipData.volume ?? 1) <= 0) {
      Alert.alert('Your take is turned off', 'Turn your tile back on to save your recording.');
      return;
    }
    setShareOpen(true);
  };
  // Editing: the sheet starts on the tape's current sharing; new tapes on public
  const initialSharing: Sharing = isEditing ? sharingOf(editedTape?.compositeData) : { visibility: 'public' };

  const onSave = async (sharing: Sharing) => {
    const title = recordingName.trim();
    if (!title) return;
    // Signed into the upload only when not public (or editing), the same
    // rule as the server's
    const sharingBody = sharing.visibility === 'public'
      ? { visibility: 'public' }
      : { visibility: sharing.visibility, ...(sharing.groupId ? { groupId: sharing.groupId } : {}) };
    // (Editing always sends it, so a tape can be changed back to public)
    const sharingHeaders: Record<string, string> = sharing.visibility === 'public' && !isEditing ? {} : {
      'x-goog-meta-visibility': sharing.visibility,
      ...(sharing.groupId ? { 'x-goog-meta-group-id': sharing.groupId } : {}),
    };
    // Only the layers that are on (and above 0%) go into the new song, with
    // the volume each one is set to
    const kept = clipDataList.filter(clip => clip.enabled && (clip.volume ?? 1) > 0);
    const keptClipIds = kept.map(clip => clip.id).join(',');
    const volumeOf = (clip: ClipDetails) => Math.min(Math.max(clip.volume ?? 1, 0), 1).toFixed(2);
    const volumes = kept.map(clip => `${clip.id}:${volumeOf(clip)}`).join(',');
    const ownVolume = volumeOf(newClipData);

    // Spinner in place of Save until the upload finishes (or fails)
    if (saving) return;

    // Editing without re-recording: nothing to upload
    if (isEditing && !takeFiles) {
      const allVolumes = [volumes, newClipData.id ? `${newClipData.id}:${ownVolume}` : ''].filter(Boolean).join(',');
      await saveEdit(title, keptClipIds, allVolumes, sharingBody, sharing);
      return;
    }

    const file = new File(audioUri);
    setSaving(true);

    const getUploadUrl = async () => {
      const idToken = await user.getIdToken();

      const response = await fetch(api('/get-upload-url'), {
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
          // Editing: this take replaces your layer in that tape
          ...(isEditing ? { replaceCompositeId: editingId } : {}),
          // Who can hear it
          ...sharingBody,
        })
      });
      return response;
    }

    getUploadUrl()
      .then(async response => {
        // Daily limit reached (5 recordings a day, set on the server): say so instead of failing quietly
        if (response.status === 400 || response.status === 403 || response.status === 404) {
          const body = await response.json().catch(() => ({}));
          if (body?.error === 'banned') Alert.alert('Account suspended', "This account can't post recordings.");
          else Alert.alert("Couldn't save your recording", body?.message ?? 'Please try again.');
          return;
        }
        if (response.status === 429) {
          const body = await response.json().catch(() => ({}));
          Alert.alert('Daily limit reached', body?.message ?? 'You can save up to 5 recordings a day. Try again tomorrow.');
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
              ...(isEditing ? { 'x-goog-meta-replace-composite': editingId } : {}),
              ...sharingHeaders,
            },
          });
          // fetch doesn't throw on a rejected upload, so check the status
          if (!put.ok) throw new Error(`upload failed (${put.status}): ${(await put.text()).slice(0, 300)}`);
          // The server makes (or, editing, updates) the tape a moment after
          // the upload. Your page shows it at once as "Saving…" (or, editing,
          // with the new name and sharing) and swaps in the real one as soon
          // as the server has it.
          if (isEditing) {
            patchOwnTape(queryClient, user.uid, editingId, {
              title,
              visibility: sharing.visibility,
              groupId: sharing.groupId ?? undefined,
            });
            watchEditedTape(user, queryClient, editingId);
          } else {
            showSavedTape(user, queryClient, {
              title,
              layers: kept.length + 1,
              duration: longTake ? Math.max(longTake.end - longTake.start, 0) : undefined,
              sharing,
            });
          }
          queryClient.invalidateQueries({ queryKey: ['likedClips'] });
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
  // Editing can save without a new take (your saved layer stays)
  const hasAudio = !!audioUri || (isEditing && !!newClipData.id);
  const canSave = hasAudio && !isRecording && !trimming && recordingName.trim().length > 0;

  // Below the title: the timer while recording, or after a take the slider
  // that picks the part to keep (before any take, the usual progress bar)
  const progressSlot = isRecording ? (
    <Text style={styles.takeTimer}>
      {formatClock(recordedSeconds)}
    </Text>
  ) : longTake && !takeInProgress ? (
    <View>
      <TakeWindowSlider
        // Over layers, only the take's first 3 minutes can be kept
        duration={overLayers ? Math.min(longTake.length, MAX_LAYER_SECONDS) : longTake.length}
        fixedStart={overLayers}
        start={longTake.start}
        end={longTake.end}
        // The bar covers the whole tape: your take or the layers under it,
        // whichever is longer (the player's length is the longest track)
        span={Math.max(overLayers ? Math.min(longTake.length, MAX_LAYER_SECONDS) : longTake.length, player.duration || 0)}
        maxLength={MAX_LAYER_SECONDS}
        onChange={(start, end) => setLongTake((t) => t && { ...t, start, end })}
        onChangeEnd={(start, end) => {
          player.pause();
          trimTake(start, end);
        }}
        playhead={player.isPlaying ? player.currentTime : undefined}
      />

    </View>
  ) : undefined;
  const rightContent = saving
    ? <ActivityIndicator color="#FF2400" accessibilityLabel="Saving" />
    : (<TouchableOpacity onPress={askWhoCanHear} disabled={!canSave} hitSlop={10}>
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
      {/* Save: who can hear it. Closes as saving starts; Save's spinner in
          the header shows the upload. */}
      <ShareSheet
        visible={shareOpen}
        initial={initialSharing}
        onCancel={() => setShareOpen(false)}
        onConfirm={(sharing) => {
          setShareOpen(false);
          onSave(sharing);
        }}
      />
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
          <Text style={styles.successTitle}>{isEditing ? 'Saved!' : 'Shared!'}</Text>
          <Text style={styles.successSubtitle}>{isEditing ? 'Your tape has been updated' : 'Your layer has been added to the feed'}</Text>
          <View style={styles.successButtons}>
            {/* Back to the page the recorder was opened from (feed, your
                page, an artist's page...), like the header's back button */}
            <TouchableOpacity style={styles.successSecondary} onPress={() => {
              router.canGoBack() ? router.back() : router.navigate('/feed');
            }}>
              <Text style={styles.successSecondaryText}>Go back</Text>
            </TouchableOpacity>
            {/* (Editing saves over the same tape, so there's nothing more to record) */}
            {!isEditing && (
              <TouchableOpacity style={styles.successPrimary} onPress={() => { setSaveSuccess(false); setTakeFiles(null); setLongTake(null); }}>
                <Text style={styles.successPrimaryText}>Record more</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      <Header
        leftContent={leftContent}
        rightContent={rightContent}
        centerContent={needsRoom
          ? <Text style={styles.pickHint} numberOfLines={1}>Tap a layer to remove</Text>
          : (
            <RecorderSettingsButton
              micId={settings.micId}
              onChangeMic={settings.setMicId}
              denoise={settings.denoise}
              onChangeDenoise={settings.setDenoise}
              metronome={metronome}
              disabled={isRecording || takeInProgress || trimming}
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
          if (isRecording) {
            record(); // stops the take
          } else if (!takeInProgress) {
            // Playing back: stop, so the count-in starts in quiet (the take
            // plays the layers from the top when it starts)
            if (player.isPlaying) player.pause();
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
        isRecording={isRecording}
        takeInProgress={takeInProgress}
        heights={[]}
        currentTime={player.currentTime}
        duration={player.duration}
        player={player}
        // A full song shows only its layers (no tile for your take yet),
        // and a tap on one offers to remove it
        clips={needsRoom ? clipDataList : [newClipData, ...clipDataList]}
        editOptions={{ onNameChange: (newName: string) => setRecordingName(newName), name: recordingName }}
        updateClip={needsRoom ? (index: number) => confirmRemoveLayer(index) : updateClip}
        pickToRemove={needsRoom}
        progressSlot={progressSlot}
        loop={loop}
        onLoopToggle={() => setLoop((on) => !on)}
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
  // Same height as the progress bar it replaces, so nothing jumps
  takeTimer: {
    color: '#FF2400',
    fontSize: 14,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
    lineHeight: 44,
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
