import React, { useState, useEffect } from "react";
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    TouchableWithoutFeedback,
    Keyboard,
    Platform
} from "react-native";
import * as AuthSession from 'expo-auth-session';
import * as Google from "expo-auth-session/providers/google";
import { getAuth, signInWithCredential, GoogleAuthProvider, onAuthStateChanged } from "firebase/auth";

// Endpoint

const textColor = 'black';

export default function Auth() {

    const [email, setEmail] = useState('');
    const [code, setCode] = useState('');
    const [tokenResponse, setTokenResponse] = useState<AuthSession.TokenResponse>();

    const [request, response, googlePromptAsync] = AuthSession.useAuthRequest(
        {
            clientId: '494056589393-ieteum32flrlc79r02hrn6h2t9nn7r7d.apps.googleusercontent.com',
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
            console.log("User is signed in:", uid);
            // ... Update UI for signed-in user
        } else {
            // User is signed out
            console.log("User is signed out.");
            // ... Update UI for signed-out user
        }
    });

    useEffect(() => {
        if (code) {
            const asyncExchangeCode = async () => {
                const response = await AuthSession.exchangeCodeAsync(
                    {
                        clientId: '494056589393-ieteum32flrlc79r02hrn6h2t9nn7r7d.apps.googleusercontent.com',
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
            console.log(response);
            const { code } = response.params;
            setCode(code);
        }

    }, [response]);

    useEffect(() => {
        if (tokenResponse) {

            const credential = GoogleAuthProvider.credential(tokenResponse?.idToken);

            // Sign in with credential from the Google user.
            signInWithCredential(auth, credential)
                .then(res => console.log(res))
                .catch((error) => {
                    console.log(error);
                });
        }
    }, [tokenResponse]);

    const loginScreen = () => {
        return (
            <>
                <TouchableOpacity style={style.button} onPress={() => googlePromptAsync()}>
                    <Text style={style.buttonText}>SIGN IN WITH GOOGLE</Text>
                </TouchableOpacity>
            </>)
    }

    return <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View style={style.container}>
            {/* <StatusBar backgroundColor={Constants.backgroundColor} barStyle="light-content" /> */}
            {loginScreen()}
        </View>
    </TouchableWithoutFeedback>
}

const style = StyleSheet.create({
    container: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
    },
    mainText: {
        paddingVertical: 25,
        paddingHorizontal: 5,
        width: "80%",
        color: textColor,
        fontSize: 23,
    },
    inputView: {
        paddingVertical: 25,
        paddingHorizontal: 5,
        width: "80%",
        height: 35,
        justifyContent: "center",
    },
    inputText: {
        height: 50,
        fontSize: 18,
        color: textColor,
    },
    buttonText: {
        color: textColor,
        lineHeight: 50,
        fontSize: 18,
    },
    button: {
        marginTop: 30,
        paddingHorizontal: 5,
        marginBottom: 150,
        width: "80%",
        height: 35,
        justifyContent: "center",
    },
});