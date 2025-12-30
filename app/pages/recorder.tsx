import { Platform, StyleSheet, TouchableOpacity } from 'react-native';

import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState
} from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { fetch } from 'expo/fetch';
import { getAuth } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  useAnimatedStyle,
  useSharedValue
} from "react-native-reanimated";
// import * as AudioInterface from 'tapework-audio-interface';
import { useRandomClip, useUserInfo } from '../api/tapeworkFunctions';
import { useGlobalAudioPlayer } from '../components/AudioPlayerContext';
import { useAccentColor } from '../components/ColorContext';
import Header from '../components/header';
import { ClipDetails } from '../components/mixtape/mixtape';
import PlayerControls from '../components/playerControls';
import RecordCountdownModal from '../components/recordCountdownModal';
import { Text } from '../components/text';
import { getImageUrl, textColor } from '../constants';

export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const scale = Platform.OS === 'android' ? .5 : 1;

export interface RecorderProps {
  baseCompositeId: string,

}

export default function Recorder(props: RecorderProps) {

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recordingName, setRecordingName] = useState<string>('New recording');
  const [audioUri, setAudioUri] = useState('');
  const recorderState = useAudioRecorderState(audioRecorder);
  const player = useGlobalAudioPlayer();
  const nextPageAnimationValue = useSharedValue(0);
  const { accentColor } = useAccentColor();
  const [playing, setPlaying] = useState(false);
  const [heightSet, setHeightSet] = useState([[0, 0, 0, 0, 0, 0, 0]]);
  const router = useRouter();
  const { newRecording } = useLocalSearchParams<{ newRecording: number }>();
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

  const auth = getAuth();
  const user = auth.currentUser;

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
      await audioRecorder.prepareToRecordAsync({ isMeteringEnabled: true, ...RecordingPresets.HIGH_QUALITY });
      audioRecorder.record();
      play();
    }
  };

  useEffect(() => {
    if (recorderState.metering) {
      const level = Math.max(-50, recorderState.metering);
      // Convert to 0–1 range
      const normalized = (level + 50) / 50;

      setHeightSet([[0, 0, 0, normalized * 50, 0, 0, 0]]);
    }
  }, [recorderState.metering]);


  const stopRecording = async () => {
    // The recording will be available on `audioRecorder.uri`.
    await audioRecorder.stop();
    // player.replace(audioRecorder.uri);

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
    (async () => {
      const status = await AudioModule.requestRecordingPermissionsAsync();
      if (!status.granted) {
        alert('Permission to access microphone was denied');
      }

      setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
      });
    })();
  }, []);

  useEffect(() => {
    if (randomClipResponse && newRecording == 0) {
      const updateClips = async () => {
        const clipsWithUrisDownloaded = await Promise.all(randomClipResponse.clipData.map(async clip =>
          ({ ...clip, artUri: getImageUrl(clip.artistId), enabled: true, streamUri: await download(clip.streamUrl) })));

        setClipDataList(clipsWithUrisDownloaded);
      };
      updateClips();
    }
  }, [randomClipResponse]);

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
        body: JSON.stringify({ fileName: `${recordingName}.m4a`, mediaType: 'clip', clipIds: clipDataList.map(clip => clip.id).join(',') })
      });
      return response;
    }

    getUploadUrl()
      .then(async response => {
        const data = await response.json(); // <-- Parse the JSON body

        try {
          if (!data.uploadUrl) {
            throw new Error('no upload url');
          }

          const response = await fetch(data.uploadUrl, {
            method: 'PUT',
            body: file.readableStream(),
            headers: {
              "content-type": 'application/octet-stream',
              'x-goog-meta-clip-ids': clipDataList.map(clip => clip.id).join(',')
            },
          });
          router.navigate('/pages/player');

        } catch (error) {
          console.log(error);
        }
      })
      .catch(error => console.error(error));
  }

  const leftContent = (<TouchableOpacity onPress={() => {
    router.navigate('/pages/player');
  }}>
    <Ionicons name="caret-back-outline" size={25} color={textColor} />
  </TouchableOpacity>);

  const rightContent = (<TouchableOpacity onPress={async () => await onSave()}>
    <Text style={styles.optionName}>Save</Text>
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
      <Header
        leftContent={leftContent}
        rightContent={rightContent}
        centerContent={undefined}
        backgroundImageSource={newClipData.artUri}
      />
      <PlayerControls
        onAdd={() => { }}
        onPlayChange={() => setPlaying(!playing)}
        isPlaying={playing}
        onNext={() => { }}
        onPrev={() => { }}
        onRecord={() => recorderState.isRecording ? record() : setModalVisible(true)}
        style={{ marginBottom: 50 }}
        isRecording={recorderState.isRecording}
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
  optionName: {
    color: textColor,
    fontSize: 16,
    marginBottom: 20,
    textAlign: 'center',
  },
});
