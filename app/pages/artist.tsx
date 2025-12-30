import { useAudioPlayer } from '@/hooks/use-audio-player';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Directory, File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import { getAuth } from "firebase/auth";
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useArtistClips, useClip, useRandomClip, useUserInfo } from '../api/tapeworkFunctions';
import Header from '../components/header';
import { ClipDetails } from '../components/mixtape/mixtape';
import PlayerControls2 from '../components/playerControlsView2';
import { BoldText } from '../components/text';
import { getImageUrl } from '../constants';

export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const textColor = 'white';
const scale = .5;//Platform.OS === 'android' ? .5 : 1;

export default function Artist() {
    const player = useAudioPlayer();
    const [playing, setPlaying] = useState(false);
    const [clips, setClips] = useState<ClipDetails[]>([{ streamUri: '', title: '', artistName: '', artistId: '', artUri: '', id: '', enabled: false }]);
    const [menuOpen, setMenuOpen] = useState(false);
    const [selectedFeed, setSelectedFeed] = useState('discover');
    const router = useRouter();
    const [currentlySelectedClip, setCurrrentlySelectedClip] = useState<ClipDetails>(clips[0]);
    const [userInfo, setUserInfo] = useState();
    const auth = getAuth();
    const user = auth.currentUser;
    const [artistId, setArtistId] = useState('');
    const [clipId, setClipId] = useState('');

    if (!user) {
        throw new Error("User not signed in");
    }

    const {
        data: userResponse,
    } = useUserInfo(user);

    const {
        data: artistClipsResponse,
    } = useArtistClips(user, artistId);

    const {
        data: randomClipResponse,
        isLoading,
        isFetching,
        refetch,
    } = useRandomClip(user);

    const {
        data: clipResponse,
    } = useClip(user, clipId);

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

    }, []);

    useEffect(() => {
        if (randomClipResponse) {
            console.log(randomClipResponse.compositeData);
            setClipId(randomClipResponse.compositeData.id)
        }
    }, [randomClipResponse]);

    useEffect(() => {
        if (clipResponse) {
            const updateClips = async () => {
                const clipsWithUrisDownloaded = await Promise.all(clipResponse.clipData.map(async clip =>
                    ({ ...clip, artUri: getImageUrl(clip.artistId), enabled: true, streamUri: await download(clip.streamUrl) })));

                setClips(clipsWithUrisDownloaded);
                setArtistId(clipResponse.compositeData.artistId);
            };

            updateClips();
        }

    }, [clipResponse]);

    useEffect(() => {
        if (userResponse) {
            setUserInfo(userResponse);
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

    const mockSongs = ['song 1', 'song 2', 'song 3', 'song 4', 'song 5'];

    const updateClip = (index: number, updatedClip: ClipDetails) => {
        setClips((prevClips) => {
            const newClips = [...prevClips];
            newClips[index] = updatedClip;
            return newClips;
        });
    };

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
            <ScrollView style={styles.scrollContainer}>
                {artistClipsResponse ? artistClipsResponse.data.map((artistClip, index) => (
                    <TouchableOpacity key={index} onPress={() => {
                        console.log(artistClip);
                        setClipId(artistClip.compositeId)
                    }}>
                        <BoldText style={styles.clipText}>{artistClip.compositeData.title}</BoldText>
                    </TouchableOpacity>
                )) : <></>}
            </ScrollView>
            <PlayerControls2
                onAdd={() => { }}
                onPlayChange={(state: boolean) => setPlaying(state)}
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
                clips={clips} updateClip={updateClip} />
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
    scrollContainer: {
        width: '85%',
        marginTop: 0
    },
    clipText: {
        color: 'white',
        marginBottom: 15,
        fontSize: 16
    }
});
