import * as AuthSession from 'expo-auth-session';
import * as Google from "expo-auth-session/providers/google";
import { useRouter } from 'expo-router';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithCredential, User } from "firebase/auth";
import React, { useEffect, useState } from "react";
import {
    StyleSheet,
    TextInput,
    TouchableOpacity,
    View
} from "react-native";
import { Text } from '../components/text';
import Visualizer from '../components/visualizer';
import { textColor } from '../constants';

// Endpoint
export default function Auth() {

    const [code, setCode] = useState('');
    const [userDataRequired, setUserDataRequired] = useState(false);
    const [tokenResponse, setTokenResponse] = useState<AuthSession.TokenResponse>();
    const [name, setName] = useState('');
    const [handle, setHandle] = useState('');
    const router = useRouter();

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

    const getUserInfo = async (user: User) => {
        const idToken = await user.getIdToken();
        console.log(idToken);

        const response = await fetch("https://tapework-6sddqqy7.uc.gateway.dev/get-user", {
            method: "GET",
            headers: {
                "Authorization": `Bearer ${idToken}`,
            },
        });
        const responseData = await response.json();
        return responseData.userData;
    }

    const updateUserInfo = async () => {
        const idToken = await auth.currentUser?.getIdToken();
        console.log(idToken);

        fetch("https://tapework-6sddqqy7.uc.gateway.dev/update-user", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${idToken}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ name, handle })
        }).then(() => router.navigate('/pages/player'))
        .catch((error) => console.log(error));
    }

    const auth = getAuth();
    onAuthStateChanged(auth, (user) => {
        if (user) {
            // User is signed in, see docs for a list of available properties
            // https://firebase.google.com/docs/reference/js/auth.user
            const uid = user.uid;

            getUserInfo(user).then(userData => {
                console.log(userData);
                if (!userData.handle || !userData.name) {
                    setUserDataRequired(true);
                } else {
                    console.log('navigationg to player');
                    router.navigate('/pages/player');
                }
            }).catch((error) => console.log(error));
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
            {userDataRequired ?
                <View style={styles.topSection}>
                    <View style={styles.options}>
                        <View style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            gap: 15
                        }}>
                            <Text style={{ ...styles.optionName, width: 100 }}>
                                Handle:
                            </Text>
                            <TextInput style={{ ...styles.optionName, backgroundColor: 'rgb(40,40,40)', width: 100, borderRadius: 5 }}
                                autoCapitalize='none'
                                onChangeText={setHandle} ></TextInput>
                        </View>
                        <View style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            gap: 15
                        }}>
                            <Text style={{ ...styles.optionName, width: 100 }}>
                                Name:
                            </Text>
                            <TextInput style={{ ...styles.optionName, backgroundColor: 'rgb(40,40,40)', width: 100, borderRadius: 5 }}
                                autoCapitalize='none'
                                onChangeText={setName}></TextInput>
                        </View>
                        <TouchableOpacity onPress={updateUserInfo}>
                            <Text style={styles.optionName}>Save</Text>
                        </TouchableOpacity>
                    </View>
                </View> :
                <View style={styles.topSection}>
                    <View style={styles.options}>
                        <TouchableOpacity onPress={() => googlePromptAsync()}>
                            <Text style={styles.optionName}>Sign in with google</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => googlePromptAsync()}>
                            <Text style={styles.optionName}>Sign in with apple</Text>
                        </TouchableOpacity>
                    </View>
                </View>}


            <View style={styles.bottomContainer}>
                <View style={styles.bottomSection}>
                    <Visualizer style={{ marginBottom: 50 }} heights={[0, 0, 0, 0, 0, 0, 0]} duration={-1} currentTime={0} />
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
        textAlign: 'left',
        maxWidth: '90%', // keep it from overflowing horizontally
        fontFamily: 'Quicksand_400Regular'
    },
});
