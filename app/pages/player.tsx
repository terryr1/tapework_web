import { useAudioPlayer } from '@/hooks/use-audio-player';
import Ionicons from '@expo/vector-icons/Ionicons';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import { getAuth } from "firebase/auth";
import { useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRandomClip } from '../api/tapeworkFunctions';
import Header from '../components/header';
import { ClipDetails } from '../components/mixtape/mixtape';
import PlayerControls from '../components/playerControls';
import RecordModal from '../components/recordModal';
import { BoldText } from '../components/text';
import { getImageUrl } from '../constants';

export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const textColor = 'white';
const scale = .5;//Platform.OS === 'android' ? .5 : 1;

export default function Player() {
  const player = useAudioPlayer();
  const [playing, setPlaying] = useState(false);
  const [clips, setClips] = useState<ClipDetails[]>([{ id: '', streamUri: '', title: '', artistName: '', artistId: '', artUri: '', enabled: true }]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedFeed, setSelectedFeed] = useState('discover');
  const router = useRouter();
  const [currentlySelectedClip, setCurrrentlySelectedClip] = useState<ClipDetails>(clips[0]);
  const auth = getAuth();
  const user = auth.currentUser;
  const [showModal, setShowModal] = useState(false);

  if (!user) {
    throw new Error("User not signed in");
  }

  const {
    data: randomClipResponse,
    isLoading,
    isFetching,
    refetch,
  } = useRandomClip(user);

  const download = async (url: string) => {
    const clipsDir = new Directory(Paths.cache, 'clips');

    if (!clipsDir.exists) {
      clipsDir.create(); // 👈 parent first
    }
    const localDirectory = new Directory(Paths.cache, `clips/${Date.now()}`);

    if (!localDirectory.exists) {
      localDirectory.create();
    }

    const result = await File.downloadFileAsync(url, localDirectory, { idempotent: true });
    return result.uri
  };

  useEffect(() => {
    if (randomClipResponse) {
      const updateClips = async () => {
        const clipsWithUrisDownloaded = await Promise.all(randomClipResponse.clipData.map(async clip => {
          console.log(getImageUrl(clip.artistId));
          return { ...clip, artUri: getImageUrl(clip.artistId), enabled: true, streamUri: await download(clip.streamUrl) }
        })
        );

        setClips(clipsWithUrisDownloaded);
      };

      updateClips();
    }

  }, [randomClipResponse]);

  useEffect(() => {
    refetch();
    requestRecordingPermissionsAsync();
  }, []);

  const headerLeft =
    <TouchableOpacity onPress={() => setMenuOpen(true)} >
      <Ionicons name="chevron-down" size={16} color={textColor} style={{ padding: 6, borderRadius: 6 }} />
    </TouchableOpacity>

  const headerCenter =
    (<TouchableOpacity onPress={() => setSelectedFeed('discover')} style={{ flexDirection: 'row', alignItems: 'center' }}>
      <BoldText style={{ ...styles.optionName, fontSize: 16, color: textColor }}>Feed</BoldText>
      {/* <Ionicons name="chevron-down-outline" size={35} color={'white'} style={{ ...styles.optionName, marginTop: 2 }} /> */}
    </TouchableOpacity>)

  const headerRight =
    <TouchableOpacity onPress={() => setMenuOpen(true)} >
      <Ionicons name="search-outline" size={16} color={textColor} style={{ padding: 6, borderRadius: 6 }} />
    </TouchableOpacity>

  const updateClip = (index: number, updatedClip: ClipDetails) => {
    setClips((prevClips) => {
      const newClips = [...prevClips];
      newClips[index] = updatedClip;
      return newClips;
    });
  };

  const onRecord = () => {
    console.log('showing modal');
    setShowModal(true);
  }

  const onNewRecording = () => {
    router.navigate({
      pathname: `/pages/recorder`, params: { newRecording: 1 }
    });
  }

  const onRecordOverClip = () => {
    router.navigate({
      pathname: `/pages/recorder`, params: { newRecording: 0 }
    });
  }

  return (
    <View style={styles.container}>
      <RecordModal modalVisible={showModal} updateModalVisible={setShowModal} onNewRecording={onNewRecording}
        onRecordOverClip={onRecordOverClip} />
      <Header
        leftContent={headerLeft}
        rightContent={headerRight}
        centerContent={headerCenter}
        backgroundImageSource={clips[0].artUri}
      />
      <PlayerControls
        onAdd={() => { }}
        onPlayChange={(state: boolean) =>
          setPlaying(state)}
        isPlaying={false}
        onNext={refetch}
        onPrev={() => { }}
        onRecord={() => onRecord()}
        style={{ marginBottom: 50 }}
        isRecording={false}
        heights={[]}
        currentTime={player.currentTime}
        duration={player.duration}
        player={player}
        clips={clips}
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
});
