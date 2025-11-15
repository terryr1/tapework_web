import * as AuthSession from 'expo-auth-session';
import * as Google from "expo-auth-session/providers/google";
import { useRouter } from 'expo-router';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithCredential } from "firebase/auth";
import React, { useEffect, useState } from "react";
import {
    StyleSheet,
    Text,
    TouchableOpacity,
    View
} from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Visualizer from '../components/visualizer';
import { textColor } from '../constants';

// Endpoint
export default function Auth() {

    const [code, setCode] = useState('');
    const [tokenResponse, setTokenResponse] = useState<AuthSession.TokenResponse>();
    const router = useRouter();
    const nextPageAnimationValue = useSharedValue(0);

    const animatedStyleOptions = useAnimatedStyle(() => ({
        ...styles.topSection,
        transform: [{ translateX: nextPageAnimationValue.value }],
    }));


    const [request, response, googlePromptAsync] = AuthSession.useAuthRequest(
        {
            clientId: '531944033263-eahkorh3di7ibgk7voro4433m8b52tb1.apps.googleusercontent.com',
            scopes: ['openid', 'profile', 'email'],
            redirectUri: AuthSession.makeRedirectUri({
                scheme: 'com.tapework'
            }),
        },
        Google.discovery
    );

    const auth = getAuth();
    onAuthStateChanged(auth, (user) => {
        if (user) {
            // User is signed in, see docs for a list of available properties
            // https://firebase.google.com/docs/reference/js/auth.user
            const uid = user.uid;
            const navigateAction = () => {
                router.navigate('/pages/player');
            };
            nextPageAnimationValue.value = withTiming(-400, { duration: 500, easing: Easing.cubic }, (finished) => {
                if (finished)
                    scheduleOnRN(navigateAction);
            });
        }
    });

    useEffect(() => {
        if (code) {
            const asyncExchangeCode = async () => {
                const response = await AuthSession.exchangeCodeAsync(
                    {
                        clientId: '531944033263-eahkorh3di7ibgk7voro4433m8b52tb1.apps.googleusercontent.com',
                        code: code,
                        scopes: ['openid', 'profile', 'email'],
                        extraParams: request?.codeVerifier
                            ? { code_verifier: request.codeVerifier }
                            : undefined,
                        redirectUri: AuthSession.makeRedirectUri({
                            scheme: 'com.tapework'
                        })
                    },
                    Google.discovery
                );

                setTokenResponse(response);
            }

            asyncExchangeCode();
        }
    }, [code]);

    const provider = new GoogleAuthProvider();

    useEffect(() => {
        if (response?.type === 'success') {
            const { code } = response.params;
            setCode(code);
        }

    }, [response]);

    useEffect(() => {
        if (tokenResponse) {

            const credential = GoogleAuthProvider.credential(tokenResponse?.idToken);

            // Sign in with credential from the Google user.
            signInWithCredential(auth, credential)
                .catch((error) => {
                    console.log(error);
                });
        }
    }, [tokenResponse]);

    return (
        <View style={styles.container}>
            <Animated.View style={animatedStyleOptions}>
                <View style={styles.options}>
                    <TouchableOpacity onPress={() => googlePromptAsync()}>
                        <Text style={styles.optionName}>Sign in with google</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => googlePromptAsync()}>
                        <Text style={styles.optionName}>Sign in with apple</Text>
                    </TouchableOpacity>
                </View>
            </Animated.View>

            <View style={styles.bottomContainer}>
                <View style={styles.bottomSection}>
                    <Visualizer style={{ marginBottom: 117 }} heights={[0, 0, 0, 0, 0, 0, 0]} duration={-1} currentTime={0}/>
                </View>
            </View>
        </View>
    );

}

const styles = StyleSheet.create({
    container: {
        marginTop: 100,
        flex: 1, // This ensures the View takes up the entire screen
        justifyContent: 'space-between', // Centers content vertically
        alignItems: 'center', // Centers content horizontally
    },
    bottomContainer: {
        flex: 1, // This ensures the View takes up the entire screen
        justifyContent: 'flex-end', // Centers content vertically
        alignItems: 'center', // Centers content horizontally
    },
    options: {
        flex: 1, // This ensures the View takes up the entire screen
        justifyContent: 'flex-end', // Centers content vertically
        alignItems: 'flex-start', // Centers content horizontally
    },
    topSection: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        width: '75%',
        marginTop: 100,
        marginBottom: 60,
    },
    bottomSection: {
        alignItems: 'center',
        paddingBottom: 83, // Bottom spacing for safe area
    },
    optionName: {
        color: textColor,
        fontSize: 22,
        marginBottom: 20,
        letterSpacing: 0.5,
        textAlign: 'center',
        maxWidth: '90%', // keep it from overflowing horizontally
    },
});
