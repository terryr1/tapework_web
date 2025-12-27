import { useAudioPlayer } from '@/hooks/use-audio-player';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { getAuth } from "firebase/auth";
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRandomClip, useUserInfo } from '../api/tapeworkFunctions';
import Header from '../components/header';
import { ClipDetails } from '../components/mixtape/mixtape';
import PlayerControls from '../components/playerControls';
import { BoldText, Text } from '../components/text';

export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const textColor = 'white';
const scale = .5;//Platform.OS === 'android' ? .5 : 1;

export default function Artist() {
    const player = useAudioPlayer();
    const [playing, setPlaying] = useState(false);
    const [clips, setClips] = useState([{ streamUrl: '', title: '', artistName: '', artistId: '', artUri: '', id: '' }]);
    const [menuOpen, setMenuOpen] = useState(false);
    const [selectedFeed, setSelectedFeed] = useState('discover');
    const router = useRouter();
    const [currentlySelectedClip, setCurrrentlySelectedClip] = useState<ClipDetails>(clips[0]);
    const [userInfo, setUserInfo] = useState();
    const auth = getAuth();
    const user = auth.currentUser;



    if (!user) {
        throw new Error("User not signed in");
    }

    const {
        data: userResponse,
    } = useUserInfo(user);

    const {
        data: randomClipResponse,
        isLoading,
        isFetching,
        refetch,
    } = useRandomClip(user);

    useEffect(() => {
        if (randomClipResponse) {
            setClips(randomClipResponse.clipData.map(clip => ({ ...clip, artUri: clip.imageUrl })));
        }
    }, [randomClipResponse])

    useEffect(() => {
        if (userResponse) {
            setUserInfo(userResponse);
            console.log(userResponse);
        }
    }, [userResponse])

    const headerLeft = (<TouchableOpacity onPress={() => {
        router.navigate('/pages/player');
    }}>
        <Ionicons name="caret-back-outline" size={25} color={textColor} />
    </TouchableOpacity>);

    const headerCenter =
        (<TouchableOpacity onPress={() => setSelectedFeed('discover')} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <BoldText style={{ ...styles.optionName, fontSize: 16, color: textColor }}>{clips[0].artistName}</BoldText>
        </TouchableOpacity>)

    const headerRight =
        <TouchableOpacity onPress={() => setMenuOpen(true)} >
            <Ionicons name="add" size={25} color={textColor} style={{ padding: 6, borderRadius: 6 }} />
        </TouchableOpacity>

    return (
        <View style={styles.container}>
            <Header
                leftContent={headerLeft}
                rightContent={headerRight}
                centerContent={headerCenter}
                backgroundImageSource={clips[0].artUri}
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
            <ScrollView style={{backgroundColor: 'yellow', width: '85%'}}>
                <TouchableOpacity>
                    <Text>
                        text 1
                    </Text>
                </TouchableOpacity>
                <TouchableOpacity>
                    <Text>
                        
                    </Text>
                </TouchableOpacity>
                <TouchableOpacity>
                    <Text>
                        
                    </Text>
                </TouchableOpacity>
            </ScrollView>
            <PlayerControls
                onAdd={() => { }}
                onPlayChange={(state: boolean) =>
                    setPlaying(state)}
                isPlaying={false}
                onNext={() => { }}
                onPrev={() => { }}
                onRecord={() => router.navigate({
                    pathname: `/pages/recorder`, params: { clipIds: clips.map((clip) => clip.id) }
                })}
                style={{ marginBottom: 50 }}
                isRecording={false}
                heights={[]}
                currentTime={player.currentTime}
                duration={player.duration}
                player={player}
                clips={clips}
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
