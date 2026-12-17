import * as AppleAuthentication from 'expo-apple-authentication';
import { api, APP_ENV, GOOGLE_CLIENT_ID, SUPPORT_EMAIL } from '@/services/env';
import * as AuthSession from 'expo-auth-session';
import * as Google from "expo-auth-session/providers/google";
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { getAuth, GoogleAuthProvider, OAuthProvider, onAuthStateChanged, signInWithCredential, signOut, User } from "firebase/auth";
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from "react";
import {
    Alert,
    Animated,
    Dimensions,
    Keyboard,
    KeyboardEvent,
    Platform,
    StatusBar,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    View
} from "react-native";
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { preloadSong } from '../api/mediaCache';
import { SAVED_SONG_KEY } from '../components/NowPlayingContext';
import { getRandomClipUrl, isProfileComplete, rememberSetupDone, uploadProfilePhoto, useUserInfo } from '../api/tapeworkFunctions';
import { reportError } from '@/services/crashReporting';
import { invitePath, takePendingInvite } from '@/services/invite';
import { Reel } from '../components/mixtape/reel';
import PlaybackProgressBar from '../components/playbackProgressBar';
import { controlsBottomPadding } from '../components/tabBar';
import { BoldText, Text } from '../components/text';
import TransportControls from '../components/transportControls';
import { MaterialSymbol, SYMBOL_SIZE } from '../components/materialSymbols';

const ACCENT_RED = '#FF2400';

// Where suspended people can appeal. Shown in the suspension message once set.

/** Signing in to a banned (disabled) account */
const showSuspended = () => Alert.alert(
    'Account suspended',
    'This account was suspended for breaking the community guidelines.'
        + (SUPPORT_EMAIL ? ` To appeal, email ${SUPPORT_EMAIL}.` : ' To appeal, contact Tapework support.'),
);
// Must match the feed: header row height (header.tsx `slot`), art width
// (TapeFeed's 0.85) and reel size (Mixtape: 90 × width percentage)
const HEADER_ROW_HEIGHT = 44;
const ART_WIDTH_PERCENTAGE = 0.85;
// Same as MixtapeArt: window width × 0.85, 5pt corners
const ART_SIZE = Dimensions.get('window').width * ART_WIDTH_PERCENTAGE;
const ART_CORNER_RADIUS = 5;
const REEL_SIZE = 90 * ART_WIDTH_PERCENTAGE;
const BUTTON_HEIGHT = 50;
// Space between the handle box and Continue while the keyboard is open
const CONTINUE_GAP = 12;
// Sign-in buttons: about the size of the original Apple button (200×44)
const SIGN_IN_BUTTON_WIDTH = 220;
const SIGN_IN_BUTTON_HEIGHT = 44;
const SIGN_IN_BUTTON_RADIUS = 8;
const SIGN_IN_GAP = 12;
// Apple + Google on iOS, Google only elsewhere
const SIGN_IN_GROUP_HEIGHT = Platform.OS === 'ios'
    ? SIGN_IN_BUTTON_HEIGHT * 2 + SIGN_IN_GAP
    : SIGN_IN_BUTTON_HEIGHT;


// Endpoint
export default function Auth() {

    const [code, setCode] = useState('');
    const [userDataRequired, setUserDataRequired] = useState(false);
    const [tokenResponse, setTokenResponse] = useState<AuthSession.TokenResponse>();
    const [name, setName] = useState('');
    const [handle, setHandle] = useState('');
    const router = useRouter();
    const [user, setUser] = useState<User | null>(null);
    const [image, setImage] = useState<string | null>(null);
    // From picking an account (Apple or Google) until the feed or account
    // setup opens: the sign-in buttons become a spinner, so it doesn't look
    // stuck while the sign-in and profile load
    const [signingIn, setSigningIn] = useState(false);
    // Saving the name and handle (Continue shows a spinner)
    const [savingProfile, setSavingProfile] = useState(false);
    // A profile photo is required. 'checking': uploaded, waiting for the
    // server's explicit-content check; 'ready': approved, so Continue works
    const [photoStatus, setPhotoStatus] = useState<'none' | 'checking' | 'ready'>('none');

    const auth = getAuth();
    const insets = useSafeAreaInsets();
    const queryClient = useQueryClient();

    // Signed in and set up: the feed, or the shared tape link they opened
    // before they had an account
    const goHome = async () => {
        const pending = await takePendingInvite();
        router.replace((pending ? invitePath(pending) : '/feed') as any);
    };

    const {
        data: userResponse,
        isLoading,
        isFetching,
        isError: profileFailed,
        refetch,
    } = useUserInfo(user);

    const pickImage = async () => {
        // No permissions request is necessary for launching the image library.
        // Manually request permissions for videos on iOS when `allowsEditing` is set to `false`
        // and `videoExportPreset` is `'Passthrough'` (the default), ideally before launching the picker
        // so the app users aren't surprised by a system dialog after picking a video.
        // See "Invoke permissions for videos" sub section for more details.
        const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();

        if (!permissionResult.granted) {
            Alert.alert('Permission required', 'Permission to access the media library is required.');
            return;
        }

        let result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            // Square, like the album art it becomes
            aspect: [1, 1],
            // 0.8 like the profile screen: a smaller, faster upload. The
            // server downsizes profile photos after upload either way.
            quality: 0.8,
        });

        if (result.canceled) return;

        const uri = result.assets[0].uri;
        setImage(uri);
        setPhotoStatus('checking');

        const signedInUser = auth.currentUser;
        if (!signedInUser) return;
        try {
            // The same upload the settings screen uses
            const review = await uploadProfilePhoto(signedInUser, uri);
            if (review === 'rejected') {
                setImage(null);
                setPhotoStatus('none');
                Alert.alert('Photo not allowed', "This photo can't be used because it may contain explicit content. Please choose another.");
                return;
            }
            // (A slow check still counts as done: the server removes the
            // photo later if it turns out explicit)
            setPhotoStatus('ready');
        } catch (error) {
            console.log(error);
            reportError(error, { where: 'account setup photo upload' });
            setImage(null);
            setPhotoStatus('none');
            // Beta shows the actual error, to find what's failing
            const detail = APP_ENV === 'beta' ? `\n\n(${String((error as any)?.message ?? error).slice(0, 300)})` : '';
            Alert.alert("Couldn't upload your photo", `Please try again.${detail}`);
        }
    };

    const [request, response, googlePromptAsync] = AuthSession.useAuthRequest(
        {
            clientId: GOOGLE_CLIENT_ID,
            scopes: ['openid', 'profile', 'email'],
            redirectUri: AuthSession.makeRedirectUri({
                scheme: 'com.tapework'
            }),
            // Always ask which Google account, so going back from account
            // setup lets you pick a different one
            extraParams: { prompt: 'select_account' },
        },
        Google.discovery
    );

    // Account setup: back to the sign-in buttons, signed out, to use a
    // different account. The account just signed in to stays unfinished,
    // and signing in to it again opens setup again.
    const backToSignIn = async () => {
        Keyboard.dismiss();
        const signedIn = user;
        try {
            await signOut(auth);
        } catch (error) {
            reportError(error, { where: 'setup back to sign-in' });
        }
        if (signedIn) queryClient.removeQueries({ queryKey: ['userInfo', signedIn.uid] });
        setUser(null);
        setUserDataRequired(false);
        setName('');
        setHandle('');
        setImage(null);
        setPhotoStatus('none');
        setSigningIn(false);
        setCode('');
        setTokenResponse(undefined);
    };

    const updateUserInfo = async () => {
        if (savingProfile) return;
        setSavingProfile(true);
        const idToken = await auth.currentUser?.getIdToken();
        console.log(idToken);

        fetch(api('/update-user'), {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${idToken}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ name, handle })
        }).then((res) => {
            if (res.status === 409) {
                Alert.alert('That handle is taken', 'Please choose another one.');
                return;
            }
            if (res.status === 400) {
                Alert.alert('Check your handle', 'Use 2 to 30 letters, numbers, dots or underscores.');
                return;
            }
            if (!res.ok) throw new Error(`update-user failed (${res.status})`);
            // The saved profile now has a name and handle; update the app's
            // copy too, or the tabs would see the old empty one and send the
            // user straight back here
            const uid = auth.currentUser?.uid;
            if (uid) rememberSetupDone(uid);
            if (uid) {
                queryClient.setQueryData(['userInfo', uid], (old: any) => ({
                    ...(old ?? {}),
                    userData: { ...(old?.userData ?? {}), name, handle },
                }));
            }
            goHome();
        }).catch((error) => {
            console.log(error);
            reportError(error, { where: 'account setup' });
            Alert.alert("Couldn't save your profile", 'Please try again.');
        }).finally(() => setSavingProfile(false));
    }

    useEffect(() => {
        if (userResponse) {
            // A brand-new account's profile is made by the server a moment
            // after sign-in, so it can still be missing here: that's
            // "needs setup" too (reading it as present crashed this screen)
            if (!isProfileComplete(userResponse)) {
                setUserDataRequired(true);
                setSigningIn(false);
            } else {
                if (user) rememberSetupDone(user.uid);
                goHome();
            }
        }
    }, [userResponse])

    // The profile didn't load (no connection, server error): stop the
    // spinner and say so, rather than spinning forever
    useEffect(() => {
        if (!profileFailed) return;
        setSigningIn(false);
        Alert.alert("Couldn't sign in", 'Please check your connection and try again.', [
            { text: 'Try again', onPress: () => { setSigningIn(true); refetch(); } },
        ]);
    }, [profileFailed]);

    // Listen once. (It used to subscribe again on every render, piling up
    // listeners that each re-rendered the screen.)
    useEffect(() => onAuthStateChanged(auth, (signedIn) => {
        if (signedIn) {
            setUser(signedIn);
        }
    }), []);

    // Signed in: start loading the first feed song now, alongside the
    // profile, so the feed has it ready when it opens. Skipped when the app
    // will reopen on this user's last song instead.
    useEffect(() => {
        if (!user) return;
        AsyncStorage.getItem(SAVED_SONG_KEY)
            .then((saved) => {
                const savedUid = saved ? JSON.parse(saved)?.uid : null;
                if (savedUid === user.uid) return;
                return queryClient.fetchQuery({
                    queryKey: ['randomClip', user.uid],
                    queryFn: () => getRandomClipUrl(user),
                    staleTime: 15 * 60 * 1000,
                }).then(preloadSong);
            })
            .catch(() => { });
    }, [user?.uid]);

    useEffect(() => {
        if (code) {
            const asyncExchangeCode = async () => {
                const response = await AuthSession.exchangeCodeAsync(
                    {
                        clientId: GOOGLE_CLIENT_ID,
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

            asyncExchangeCode().catch((error) => {
                console.log(error);
                setSigningIn(false);
                Alert.alert('Sign in failed', 'Please try again.');
            });
        }
    }, [code]);

    const provider = new GoogleAuthProvider();

    useEffect(() => {
        if (response?.type === 'success') {
            setSigningIn(true);
            const { code } = response.params;
            setCode(code);
        } else if (response) {
            // Closed or failed: the buttons come back
            setSigningIn(false);
        }
    }, [response]);

    const signInWithApple = async () => {
        try {
            const credential = await AppleAuthentication.signInAsync({
                requestedScopes: [
                    AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
                    AppleAuthentication.AppleAuthenticationScope.EMAIL,
                ],
            });

            // credential.identityToken is the JWT Apple gives us
            const { identityToken } = credential;
            if (!identityToken) {
                throw new Error('Apple sign-in returned no identity token');
            }

            setSigningIn(true);
            const appleProvider = new OAuthProvider('apple.com');
            const firebaseCredential = appleProvider.credential({
                idToken: identityToken,
                rawNonce: credential.authorizationCode ?? undefined,
            });

            await signInWithCredential(auth, firebaseCredential);
        } catch (e: any) {
            setSigningIn(false);
            if (e.code === 'ERR_REQUEST_CANCELED') {
                // user cancelled — do nothing
            } else if (e.code === 'auth/user-disabled') {
                showSuspended();
            } else {
                console.error('Apple sign-in error:', e);
                Alert.alert('Sign in failed', e.message);
            }
        }
    };

    useEffect(() => {
        if (tokenResponse) {

            const credential = GoogleAuthProvider.credential(tokenResponse?.idToken);

            // Sign in with credential from the Google user.
            signInWithCredential(auth, credential)
                .catch((error) => {
                    console.log(error);
                    setSigningIn(false);
                    if (error?.code === 'auth/user-disabled') showSuspended();
                    else Alert.alert('Sign in failed', 'Please try again.');
                });
        }
    }, [tokenResponse]);

    // Name, handle and an approved photo are all required
    const canContinue = name.trim().length > 0 && handle.trim().length > 0 && photoStatus === 'ready';

    // --- Keep the setup fields above the keyboard ---
    // Measures where the fields and Continue button are on screen and slides
    // them up just enough to clear the keyboard, in step with it. (A
    // KeyboardAvoidingView here measured itself inside its parent, not on
    // the screen, so it barely moved and the keyboard covered the fields.)
    const panelRef = useRef<View>(null);
    const keyboardShift = useRef(new Animated.Value(0)).current;
    const currentShift = useRef(0);

    // --- Continue: halfway between the handle box and the screen's bottom ---
    // (Above the keyboard while it's open.) Placed on the screen, not in the
    // fields' column, so its spot doesn't move the fields.
    const [fieldsBottom, setFieldsBottom] = useState(0);
    const continueTop = useRef(new Animated.Value(0)).current;
    const continueRest = useRef(0);
    const keyboardOpen = useRef(false);
    const animateContinue = (top: number | null, duration?: number) => {
        keyboardOpen.current = top !== null;
        Animated.timing(continueTop, {
            toValue: top ?? continueRest.current,
            duration: duration || 250,
            useNativeDriver: false,
        }).start();
    };
    useEffect(() => {
        const animateTo = (value: number, duration?: number) => {
            currentShift.current = value;
            Animated.timing(keyboardShift, { toValue: value, duration: duration || 250, useNativeDriver: true }).start();
        };
        const onShow = (event: KeyboardEvent) => {
            const keyboardTop = event.endCoordinates.screenY;
            panelRef.current?.measureInWindow((_x, y, _w, height) => {
                // Room under the fields for Continue, which sits just above
                // the keyboard while it's open. Measured with any shift
                // already applied, so adjust from it.
                // (The panel ends with the space kept for Continue, so its
                // bottom is where Continue goes)
                const overlap = y + height + 16 - keyboardTop;
                const next = Math.min(currentShift.current - overlap, 0);
                if (next !== currentShift.current) animateTo(next, event.duration);
                animateContinue(keyboardTop - 16 - BUTTON_HEIGHT, event.duration);
            });
        };
        const onHide = (event: KeyboardEvent) => {
            animateTo(0, event?.duration);
            animateContinue(null, event?.duration);
        };
        const showSub = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', onShow);
        const hideSub = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', onHide);
        return () => { showSub.remove(); hideSub.remove(); };
    }, []);

    // The art area starts right under the header row and centers the art,
    // so the reel's center is halfway down it
    const [artAreaHeight, setArtAreaHeight] = useState(0);
    const [screenHeight, setScreenHeight] = useState(0);

    // Continue's resting spot, once the fields and screen are measured
    useEffect(() => {
        if (!fieldsBottom || !screenHeight) return;
        continueRest.current = (fieldsBottom + screenHeight) / 2 - BUTTON_HEIGHT / 2;
        if (!keyboardOpen.current) continueTop.setValue(continueRest.current);
    }, [fieldsBottom, screenHeight]);
    const headerHeight = insets.top + 8 + HEADER_ROW_HEIGHT;
    const artBottom = headerHeight + artAreaHeight / 2 + ART_SIZE / 2;

    // Same layout as the feed (header row, art area, title, progress bar,
    // controls), so the reel sits exactly where the feed's reel will be when
    // sign-in finishes. The title, progress bar and controls are real copies
    // made invisible, so their heights always match the feed's.
    return (
        <View style={styles.screen} onLayout={(e) => setScreenHeight(e.nativeEvent.layout.height)}>
            <StatusBar barStyle="light-content" />
            {image && (
                // Your photo behind everything, darkened like the other pages'
                // backgrounds (see header.tsx)
                <View style={StyleSheet.absoluteFill} pointerEvents="none">
                    <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,.8)' }]} />
                </View>
            )}
            {!image && artAreaHeight > 0 && screenHeight > 0 && (
                <TapeGrooves
                    centerY={headerHeight + artAreaHeight / 2}
                    height={screenHeight}
                    // Full strength down to the middle of the art, gone by the
                    // top of the sign-in buttons
                    fadeStartY={headerHeight + artAreaHeight / 2}
                    fadeEndY={(artBottom + screenHeight) / 2 - SIGN_IN_GROUP_HEIGHT / 2}
                />
            )}
            <View style={{ height: headerHeight }}>
                {/* Account setup: back to sign-in, to use another account.
                    Where every page's back button is: in the header row,
                    lined up with the art's left edge. */}
                {userDataRequired && (
                    <TouchableOpacity
                        style={[styles.backButton, { top: insets.top + 8 }]}
                        onPress={backToSignIn}
                        disabled={savingProfile}
                        hitSlop={10}
                        accessibilityLabel="Back to sign in"
                    >
                        <MaterialSymbol name="arrow_back_ios_new" size={SYMBOL_SIZE.back} color="white" />
                    </TouchableOpacity>
                )}
            </View>

            {/* Same bottom padding as the feed, which sits above the tab bar */}
            <View style={[styles.body, { paddingBottom: controlsBottomPadding(insets.bottom, true) }]}>
                <View style={styles.artArea} onLayout={(e) => setArtAreaHeight(e.nativeEvent.layout.height)}>
                    <TouchableOpacity
                        activeOpacity={0.8}
                        disabled={!userDataRequired}
                        onPress={() => pickImage()}
                        style={styles.art}
                    >
                        {image ? (
                            <Image source={{ uri: image }} style={[StyleSheet.absoluteFill, { borderRadius: ART_CORNER_RADIUS }]} contentFit="cover" />
                        ) : userDataRequired ? (
                            <Text style={styles.addPhoto}>Tap to add a profile image</Text>
                        ) : (
                            // Printed on the red "album art", top left
                            <View style={styles.artTitle} pointerEvents="none">
                                <BoldText style={styles.songName}>tapework</BoldText>
                                <Text style={styles.artistName}>Record over anything</Text>
                            </View>
                        )}
                        <Reel
                            size={REEL_SIZE}
                            isPlaying={false}
                            freeSpin
                            // The loading sign: turns while signing in or saving
                            spinning={signingIn || savingProfile || (!!user && !userResponse && !profileFailed && !userDataRequired)}
                        />
                    </TouchableOpacity>
                </View>

                <View>
                    {/* Invisible copy of the feed's title, progress bar and controls */}
                    <View style={styles.placeholder} pointerEvents="none">
                        <View style={styles.songContainer}>
                            <View style={styles.songTextWrapper}>
                                <BoldText style={styles.songName}>tapework</BoldText>
                                <Text style={styles.artistName}>tapework</Text>
                            </View>
                        </View>
                        <PlaybackProgressBar progress={0} currentTime={0} duration={0} style={styles.progress} />
                        <TransportControls
                            isPlaying={false}
                            isRecording={false}
                            onRecord={() => { }}
                            onPrev={() => { }}
                            onPlayPause={() => { }}
                            onNext={() => { }}
                            onAdd={() => { }}
                        />
                    </View>

                    {/* What's actually shown, over the same space */}
                    <Animated.View style={[StyleSheet.absoluteFill, styles.panel, { transform: [{ translateY: keyboardShift }] }]}>
                        {userDataRequired ? (
                            <View
                                style={styles.panelInner}
                                ref={panelRef}
                                collapsable={false}
                                // Where the handle box ends on screen (before any
                                // keyboard shift), for placing Continue
                                onLayout={() => {
                                    if (currentShift.current !== 0) return;
                                    // (Less the space kept where Continue was)
                                    panelRef.current?.measureInWindow((_x, y, _w, h) => setFieldsBottom(y + h - BUTTON_HEIGHT - CONTINUE_GAP));
                                }}
                            >
                                <TextInput
                                    style={styles.field}
                                    placeholder="Name"
                                    placeholderTextColor="rgba(255,255,255,0.4)"
                                    selectionColor="#FF2400"
                                    value={name}
                                    onChangeText={setName}
                                    returnKeyType="next"
                                />
                                <TextInput
                                    style={styles.field}
                                    placeholder="Handle"
                                    placeholderTextColor="rgba(255,255,255,0.4)"
                                    selectionColor="#FF2400"
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    value={handle}
                                    onChangeText={setHandle}
                                    returnKeyType="done"
                                />
                                {/* Where Continue used to be: holds the fields in
                                    their place now that Continue sits lower */}
                                <View style={{ height: BUTTON_HEIGHT }} />
                            </View>
                        ) : null}
                    </Animated.View>
                </View>
            </View>

            {/* Continue: halfway between the handle box and the bottom of the
                screen (just above the keyboard while it's open) */}
            {userDataRequired && fieldsBottom > 0 && screenHeight > 0 && (
                <Animated.View style={[styles.continueFloat, { top: continueTop }]}>
                    <TouchableOpacity
                        style={[styles.authButton, styles.continueButton, (!canContinue || savingProfile) && styles.authButtonDisabled]}
                        disabled={!canContinue || savingProfile}
                        onPress={updateUserInfo}
                        activeOpacity={0.8}
                        hitSlop={10}
                    >
                        <Text style={[styles.authButtonText, styles.continueText]}>Continue</Text>
                    </TouchableOpacity>
                </Animated.View>
            )}

            {/* Sign-in buttons, centered between the art's bottom edge and the
                bottom of the screen. Floating, so they can't move the reel. */}
            {!userDataRequired && artAreaHeight > 0 && screenHeight > 0 && (
                <View
                    style={[styles.signInButtons, {
                        top: (artBottom + screenHeight) / 2 - SIGN_IN_GROUP_HEIGHT / 2,
                    }]}
                >
                    {signingIn || (user && !userResponse && !profileFailed) ? (
                        // Signing in: the reel spins instead; the buttons step aside
                        <View style={{ height: SIGN_IN_GROUP_HEIGHT }} accessibilityLabel="Signing in" />
                    ) : (<>
                                {Platform.OS === 'ios' && (
                                    <AppleAuthentication.AppleAuthenticationButton
                                        buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                                        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                                        cornerRadius={SIGN_IN_BUTTON_RADIUS}
                                        style={styles.appleButton}
                                        onPress={signInWithApple}
                                    />
                                )}
                                {/* Matches Apple's black button */}
                                <TouchableOpacity style={[styles.authButton, styles.googleButton]} onPress={() => googlePromptAsync()} activeOpacity={0.8}>
                                    <GoogleLogo />
                                    <Text style={[styles.authButtonText, styles.googleButtonText]}>Sign in with Google</Text>
                                </TouchableOpacity>
                    </>)}
                </View>
            )}
        </View>
    );
}

// Thin black rings centered on the reel, like tape wound on a spool.
// Memoized: drawn once, never redrawn while the reel spins.
const GROOVE_SPACING = 16;
const GROOVE_WIDTH = 2;
// Dark gray, just above black, fading out toward the buttons
const GROOVE_COLOR = 'rgb(28,28,28)';

type TapeGroovesProps = {
    centerY: number;
    height: number;
    // The rings fade from full strength at fadeStartY to nothing at fadeEndY
    fadeStartY: number;
    fadeEndY: number;
};

const TapeGrooves = React.memo(({ centerY, height, fadeStartY, fadeEndY }: TapeGroovesProps) => {
    const width = Dimensions.get('window').width;
    const centerX = width / 2;
    // Far enough to reach the farthest corner of the screen
    const maxRadius = Math.hypot(centerX, Math.max(centerY, height - centerY));
    const rings: number[] = [];
    for (let r = REEL_SIZE / 2 + GROOVE_SPACING; r <= maxRadius; r += GROOVE_SPACING) {
        rings.push(r);
    }
    return (
        <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
            <Defs>
                <LinearGradient id="grooveFade" x1={0} y1={fadeStartY} x2={0} y2={fadeEndY} gradientUnits="userSpaceOnUse">
                    <Stop offset={0} stopColor={GROOVE_COLOR} stopOpacity={1} />
                    <Stop offset={1} stopColor={GROOVE_COLOR} stopOpacity={0} />
                </LinearGradient>
            </Defs>
            {rings.map((r) => (
                <Circle key={r} cx={centerX} cy={centerY} r={r} stroke="url(#grooveFade)" strokeWidth={GROOVE_WIDTH} fill="none" />
            ))}
        </Svg>
    );
});

// Google's multicolor "G", as Google's sign-in branding requires
function GoogleLogo() {
    return (
        <Svg width={18} height={18} viewBox="0 0 48 48" style={{ marginRight: 8 }}>
            <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
            <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
            <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </Svg>
    );
}

const styles = StyleSheet.create({
    // Same spot as the header's back button on other pages: a 44pt row,
    // 7.5% in, so it lines up with the art's left edge
    backButton: {
        position: 'absolute',
        left: '7.5%',
        height: HEADER_ROW_HEIGHT,
        justifyContent: 'center',
        zIndex: 20,
    },
    screen: {
        flex: 1,
        backgroundColor: '#000',
    },
    // Same as the feed's player area (playerControls.tsx `container`)
    body: {
        flex: 1,
        width: '100%',
    },
    // Same as the feed's art area: fills the space above the title and
    // centers the art square in it
    artArea: {
        flex: 1,
        justifyContent: 'center',
        paddingVertical: 16,
    },
    // Same size and spot as the feed's album art (85% of the screen width)
    art: {
        width: ART_SIZE,
        height: ART_SIZE,
        alignSelf: 'center',
        alignItems: 'center',
        justifyContent: 'center',
        // Red "album art" with the feed art's corners and floating shadow
        // (mixtapeArt.tsx). No overflow: hidden, which would clip the shadow.
        borderRadius: ART_CORNER_RADIUS,
        backgroundColor: ACCENT_RED,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.5,
        shadowRadius: 20,
        elevation: 12,
    },
    artTitle: {
        position: 'absolute',
        top: 20,
        left: 20,
        right: 20,
    },
    // At the top of the art, the same distance in as the title on the
    // sign-in screen
    addPhoto: {
        position: 'absolute',
        top: 20,
        color: 'rgba(255,255,255,0.85)',
        fontSize: 15,
    },
    placeholder: {
        opacity: 0,
    },
    // Copies of the feed's title, progress bar spacing (playerControls.tsx)
    songContainer: {
        alignItems: 'center',
    },
    songTextWrapper: {
        width: '85%',
        alignItems: 'flex-start',
    },
    songName: {
        fontSize: 24,
        fontWeight: '500',
        textAlign: 'left',
        letterSpacing: -0.5,
        fontFamily: 'Quicksand_600SemiBold',
        color: '#fff',
    },
    artistName: {
        fontSize: 16,
        fontWeight: '400',
        marginTop: 4,
        textAlign: 'left',
        letterSpacing: .3,
        color: 'rgba(255,255,255,0.75)',
    },
    progress: {
        width: '85%',
        alignSelf: 'center',
        marginTop: 10,
        marginBottom: 2,
    },
    panel: {
        flex: 1,
    },
    // Title at the top, like the feed's song title; buttons below it
    panelInner: {
        flex: 1,
        width: '85%',
        alignSelf: 'center',
        justifyContent: 'flex-end',
        gap: 12,
    },
    // Centered pair; `top` is set so it sits midway below the reel
    signInButtons: {
        position: 'absolute',
        left: 0,
        right: 0,
        alignItems: 'center',
        gap: SIGN_IN_GAP,
        zIndex: 10,
    },
    appleButton: {
        width: SIGN_IN_BUTTON_WIDTH,
        height: SIGN_IN_BUTTON_HEIGHT,
    },
    authButton: {
        height: BUTTON_HEIGHT,
        borderRadius: BUTTON_HEIGHT / 2,
        backgroundColor: '#000',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    googleButton: {
        width: SIGN_IN_BUTTON_WIDTH,
        height: SIGN_IN_BUTTON_HEIGHT,
        borderRadius: SIGN_IN_BUTTON_RADIUS,
    },
    // Apple sizes its label to the button height; ~17pt at 44pt tall
    googleButtonText: {
        fontSize: 17,
    },
    authButtonDisabled: {
        opacity: 0.4,
    },
    // Continue's row, placed on the screen (top is set in code)
    continueFloat: {
        position: 'absolute',
        left: 0,
        right: 0,
        alignItems: 'center',
        zIndex: 10,
    },
    // Account setup's Continue: just the word, no box, in the app's font
    continueButton: {
        paddingHorizontal: 24,
        backgroundColor: 'transparent',
    },
    continueText: {
        fontFamily: 'Quicksand_600SemiBold',
        fontWeight: undefined,
    },
    // Close to Apple's button label so the two buttons read as a pair
    authButtonText: {
        color: '#fff',
        fontSize: 19,
        fontWeight: '500',
        fontFamily: Platform.OS === 'ios' ? 'System' : undefined,
    },
    // Same as the highlighted song on the artist page: a faint see-through
    // box with rounded corners, in the app's font
    field: {
        height: BUTTON_HEIGHT,
        borderRadius: 10,
        backgroundColor: 'rgba(255,255,255,0.07)',
        paddingHorizontal: 12,
        fontSize: 16,
        color: '#fff',
        fontFamily: 'Quicksand_400Regular',
    },
});
