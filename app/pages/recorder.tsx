import { Platform, StyleSheet, TextInput, TouchableOpacity } from 'react-native';

import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
  useAudioRecorderState,
  useAudioSampleListener
} from 'expo-audio';
import { File } from 'expo-file-system';
import { useRouter } from 'expo-router';
import { fetch } from 'expo/fetch';
import FFT from 'fft.js';
import { getAuth } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue
} from "react-native-reanimated";
// import * as AudioInterface from 'tapework-audio-interface';
import { useAccentColor } from '../components/ColorContext';
import Header from '../components/header';
import PlayerControls from '../components/playerControls';
import SongProgressBar from '../components/progressBar';
import TapeFeed from '../components/tapeFeed';
import { Text } from '../components/text';
import { getLuminance, textColor } from '../constants';

export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const scale = Platform.OS === 'android' ? .5 : 1;

export default function Player() {

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recordingName, setRecordingName] = useState<string>('New recording');
  const [audioUri, setAudioUri] = useState('');
  const recorderState = useAudioRecorderState(audioRecorder);
  const player = useAudioPlayer('');
  const nextPageAnimationValue = useSharedValue(0);
  const { accentColor } = useAccentColor();
  const [playing, setPlaying] = useState(false);
  const [heightSet, setHeightSet] = useState([[0, 0, 0, 0, 0, 0, 0]]);
  const router = useRouter();

  const auth = getAuth();
  const user = auth.currentUser;


  if (!user) {
    throw new Error("User not signed in");
  }

  //mock data
  const clipDataList = [{
    title: 'New recording',
    artistName: 'Terry',
    artistId: 'none',
    artUri: require('../../assets/images/art3.jpg')
  }, {
    title: 'Feel it still',
    artistName: 'artist 1',
    artistId: '',
    artUri: require('../../assets/images/art.jpg')
  }, {
    title: 'Do i wanna know',
    artistName: 'artist 2',
    artistId: '',
    artUri: require('../../assets/images/art5.jpg')
  }, {
    title: 'Another song title',
    artistName: 'artist 3',
    artistId: '',
    artUri: require('../../assets/images/art2.jpg')
  }, {
    title: 'Band Session 11/14',
    artistName: 'artist 4',
    artistId: '',
    artUri: require('../../assets/images/art2.jpg')
  },]

  const record = async () => {
    console.log('record clicked');
    if (recorderState.isRecording) {
      stopRecording();
    } else {
      console.log('starting to record');
      await audioRecorder.prepareToRecordAsync({ isMeteringEnabled: true, ...RecordingPresets.HIGH_QUALITY });
      audioRecorder.record();
    }
  };

  useAudioSampleListener(player, (sample) => {
    // Use sample.channels array for audio visualization

    const frames = sample.channels[0].frames;
    console.log(frames);

    const fft = new FFT(1024); // window size
    const input = new Array(1024).fill(0);
    const output = new Array(1024).fill(0);

    // each frame:
    for (let i = 0; i < 1024; i++) input[i] = frames[i] || 0;

    fft.realTransform(output, input);
    fft.completeSpectrum(output);

    // compute magnitude
    const magnitudes = output.slice(0, output.length / 2).map(v => Math.abs(v));
    const bass = magnitudes.slice(0, 80);
    const mid = magnitudes.slice(80, 400);
    const treble = magnitudes.slice(400, 512);

    const avg = (arr: Array<number>) => {
      return arr.reduce((a, b) => a + b, 0) / arr.length;
    }

    setHeightSet([[0, 0, Math.min(5 * scale * avg(bass), 50), Math.min(5 * scale * avg(mid), 50), Math.min(15 * scale * avg(treble), 50), 0, 0]]);

  });

  useEffect(() => {
    if (recorderState.metering) {
      console.log(recorderState.metering);
      const level = Math.max(-50, recorderState.metering);
      // Convert to 0–1 range
      const normalized = (level + 50) / 50;

      setHeightSet([[0, 0, 0, normalized * 50, 0, 0, 0]]);
    }
  }, [recorderState.metering]);


  const stopRecording = async () => {
    console.log('stop recording');
    // The recording will be available on `audioRecorder.uri`.
    await audioRecorder.stop();
    console.log(audioRecorder.uri);
    player.replace(audioRecorder.uri);

    if (audioRecorder.uri) {
      setAudioUri(audioRecorder.uri);
    }
    setHeightSet([[0, 0, 0, 0, 0, 0, 0]]);
  };

  useEffect(() => {
    (async () => {
      console.log('requesting perm');
      const status = await AudioModule.requestRecordingPermissionsAsync();
      if (!status.granted) {
        alert('Permission to access microphone was denied');
      }

      setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
      });
    })();
    record();
  }, []);

  useEffect(() => {
    if (playing)
      playMusic();
    else
      stopMusic();
  }, [playing])

  const playMusic = () => {
    console.log('about to seek');
    // player.seekTo(0);
    console.log('starting to play');
    player.play();
    console.log('finshed starting');
  }

  const stopMusic = () => {
    setHeightSet([[0, 0, 0, 0, 0, 0, 0]]);
    console.log('starting pause');
    player.seekTo(0);
    player.pause();
    console.log('finished pause');
  }

  const onSave = async () => {
    console.log('clicking save');
    const file = new File(audioUri);

    const getUploadUrl = async () => {
      const idToken = await user.getIdToken();
      console.log(idToken);

      const response = await fetch("https://tapework-6sddqqy7.uc.gateway.dev/get-upload-url", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ fileName: `${recordingName}.m4a` })
      });
      return response;
    }

    getUploadUrl()
      .then(async response => {
        const data = await response.json(); // <-- Parse the JSON body
        console.log("Upload URL:", data.uploadUrl);

        try {
          if (!data.uploadUrl) {
            throw new Error('no upload url');
          }

          const response = await fetch(data.uploadUrl, {
            method: 'PUT',
            body: file.readableStream(),
            headers: {
              "content-type": 'application/octet-stream',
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


  const etc = (<Animated.View style={animatedStyleSong}>
    <TextInput style={styles.songName} onChangeText={text => setRecordingName(text)} value={recordingName} ></TextInput>
    <Text style={styles.artistName}>Terry</Text>
  </Animated.View>);

  return (
    <View style={styles.container}>
      <Header
        leftContent={leftContent}
        rightContent={rightContent}
        centerContent={undefined}
      />
      <TapeFeed
        clipDetailsList={clipDataList}
        isPlaying={playing}
        onClick={() => { }}
        onCurrentlyPlayingChanged={() => { }}
      />
      <SongProgressBar
        progress={player.currentTime / player.duration} // 60% through the song
        onSeek={(position) => {
          player.seekTo(position * player.duration);
        }}
        trackColor={getLuminance(accentColor) > 200 ? 'rgba(40,40,40,.75)' : 'rgba(40,40,40,.75)'}
        progressColor={accentColor}
        thumbColor={accentColor}
        duration={player.duration > 0 ? player.duration : 0}
        currentTime={player.currentTime}
        style={{ zIndex: 100, width: '85%', position: 'absolute', marginTop: 590 }}
      />
      <PlayerControls
        onAdd={() => { }}
        onPlayChange={() =>
          setPlaying(!playing)}
        isPlaying={playing}
        onNext={() => { }}
        onPrev={() => { }}
        onRecord={() => record()}
        style={{ marginBottom: 50 }}
        isRecording={recorderState.isRecording}
        heights={heightSet[0]}
        currentTime={player.currentTime}
        duration={player.duration}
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
    fontSize: 20,
    marginBottom: 20,
    textAlign: 'center',
  },
});
