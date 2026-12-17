import { reportError } from '@/services/crashReporting';
import { useAuthUser } from '@/services/firebase';
import { savePendingInvite } from '@/services/invite';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef } from 'react';
import { Alert, View } from 'react-native';
import { isProfileComplete, joinTape, useUserInfo } from '../api/tapeworkFunctions';
import { Reel } from '../components/mixtape/reel';

/**
 * What a shared tape link opens: tapework-prod.web.app/t/<tape>?i=<code>
 * (or com.tapework://t/<tape>?i=<code>).
 *
 * Signed out, or mid-setup: the link is kept and opened as soon as they're
 * in. Otherwise the server decides what the link gives them: it adds them
 * to the tape's group when the code is right, and says if the tape is for
 * followers only or isn't there. Then they land on the tape's artist page
 * with the tape selected, in the feed tab.
 */
export default function SharedTape() {
    const { id, i } = useLocalSearchParams<{ id: string; i?: string }>();
    const router = useRouter();
    const user = useAuthUser();
    const signedIn = user && user !== 'loading' ? user : null;
    const { data: profile, isError: profileFailed } = useUserInfo(signedIn);
    const started = useRef(false);

    const code = typeof i === 'string' && i ? i : undefined;
    const tapeId = typeof id === 'string' ? id : '';
    const needsSignIn = user === null;
    const needsSetup = !!signedIn && !!profile && !isProfileComplete(profile);

    // Kept for after signing in or finishing setup
    useEffect(() => {
        if ((needsSignIn || needsSetup) && tapeId) savePendingInvite({ id: tapeId, code });
    }, [needsSignIn, needsSetup, tapeId, code]);

    useEffect(() => {
        // Wait for the sign-in to restore and the profile to load (a profile
        // that can't load shouldn't stop the link)
        if (!signedIn || !tapeId || needsSetup || started.current) return;
        if (!profile && !profileFailed) return;
        started.current = true;

        const goHome = () => router.replace('/feed');
        const openTape = (artistId: string) => {
            router.replace('/feed');
            router.navigate({ pathname: '/feed/artist', params: { artistId, songId: tapeId } });
        };

        joinTape(signedIn, tapeId, code)
            .then((result) => {
                if (result.ok) {
                    if (result.joined) {
                        Alert.alert(
                            result.groupName ? `You joined ${result.groupName}` : 'You joined a group',
                            "You'll hear this tape and the other tapes shared with the group.",
                        );
                    }
                    openTape(result.artistId);
                } else if (result.reason === 'followers_only') {
                    Alert.alert(
                        'For followers only',
                        `${result.artistName || 'This artist'} shared this tape with their followers. Follow them to listen.`,
                        [{ text: 'OK', onPress: () => openTape(result.artistId) }],
                    );
                } else if (result.reason === 'full') {
                    Alert.alert('That group is full', 'Ask the person who sent the link to make room.', [{ text: 'OK', onPress: goHome }]);
                } else {
                    Alert.alert("This tape isn't available", 'The link may have been turned off, or the tape was removed.', [{ text: 'OK', onPress: goHome }]);
                }
            })
            .catch((error) => {
                reportError(error, { where: 'open shared tape' });
                Alert.alert("Couldn't open the tape", 'Check your connection and tap the link again.', [{ text: 'OK', onPress: goHome }]);
            });
    }, [signedIn, tapeId, code, profile, profileFailed, needsSetup]);

    if (needsSignIn || needsSetup) return <Redirect href="/pages/auth" />;

    // Opening: the reel turns, like while signing in
    return (
        <View style={{ flex: 1, backgroundColor: 'rgb(10,10,10)', alignItems: 'center', justifyContent: 'center' }}>
            <Reel size={70} isPlaying={false} freeSpin spinning />
        </View>
    );
}
