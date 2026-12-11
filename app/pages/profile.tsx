import Ionicons from '@expo/vector-icons/Ionicons';
import { api } from '@/services/env';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { getAuth, signOut } from 'firebase/auth';
import { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    Linking,
    Pressable,
    ScrollView,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { deleteAccount, getPhotoReviewState, useUserInfo, waitForPhotoReview } from '../api/tapeworkFunctions';
import { SUPPORT_EMAIL } from '@/services/env';
import { reportError } from '@/services/crashReporting';
import { useNowPlaying } from '../components/NowPlayingContext';
import { useGlobalAudioPlayer } from '../components/AudioPlayerContext';
import Header from '../components/header';
import MaterialSwitch from '../components/materialSwitch';
import { BoldText, Text } from '../components/text';
import { bumpImageVersion, getImageUrl, iconSize, textColor } from '../constants';
import { MaterialSymbol, SYMBOL_SIZE } from '../components/materialSymbols';

// Hosted on Firebase Hosting (tapework_service/hosting/public)
const PRIVACY_URL = 'https://tapework-4d285.web.app/privacy';
const TERMS_URL = 'https://tapework-4d285.web.app/terms';

export default function Profile() {
    const auth = getAuth();
    // The user this screen opened with. Kept for the screen's lifetime: right
    // after sign-out the screen can render once more before it closes, and
    // reading auth.currentUser then (null) would crash it.
    const [user] = useState(() => auth.currentUser);
    const router = useRouter();
    const player = useGlobalAudioPlayer();
    const [editing, setEditing] = useState(false);
    const [name, setName] = useState('');
    const [handle, setHandle] = useState('');
    const [saving, setSaving] = useState(false);
    const [avatarUrl, setAvatarUrl] = useState(() => getImageUrl(user?.uid ?? ''));
    // While the server checks a new photo for explicit content
    const [checkingPhoto, setCheckingPhoto] = useState(false);
    // "Block explicit content": hides songs marked explicit
    const [blockExplicit, setBlockExplicit] = useState(false);

    if (!user) {
        throw new Error('User not signed in');
    }

    const { data: userResponse } = useUserInfo(user);
    const queryClient = useQueryClient();
    const nowPlaying = useNowPlaying();


    useEffect(() => {
        if (userResponse?.userData) {
            setName(userResponse.userData.name || '');
            setHandle(userResponse.userData.handle || '');
            setBlockExplicit(userResponse.userData.blockExplicit === true);
        }
    }, [userResponse]);

    const pickAndUploadImage = async () => {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
            Alert.alert('Permission required', 'Allow access to your photo library.');
            return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.8,
        });
        if (result.canceled) return;
        const uri = result.assets[0].uri;
        const idToken = await user.getIdToken();
        const ext = uri.split('.').pop();
        const fileName = `${user.uid}.${ext}`;
        try {
            // To tell when the server has checked the new photo
            const reviewBefore = await getPhotoReviewState(user);
            const urlRes = await fetch(api('/get-upload-url'), {
                method: 'POST',
                headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ fileName, mediaType: 'image' }),
            });
            const { uploadUrl } = await urlRes.json();
            if (!uploadUrl) throw new Error(`no upload url (${urlRes.status})`);
            const blob = await (await fetch(uri)).blob();
            const putRes = await fetch(uploadUrl, {
                method: 'PUT',
                body: blob,
                headers: { 'content-type': 'application/octet-stream' },
            });
            // fetch doesn't throw on a rejected upload, so check the status
            if (!putRes.ok) throw new Error(`upload failed (${putRes.status}): ${await putRes.text()}`);
            // The server checks the photo for explicit content before
            // publishing it; show it once it's approved
            setCheckingPhoto(true);
            const review = await waitForPhotoReview(user, reviewBefore);
            setCheckingPhoto(false);
            if (review === 'rejected') {
                Alert.alert('Photo not allowed', "This photo can't be used because it may contain explicit content. Please choose another.");
                return;
            }
            if (review === 'timeout') {
                Alert.alert('Still checking your photo', "It'll show up here once it's approved.");
                return;
            }
            bumpImageVersion(user.uid);
            setAvatarUrl(getImageUrl(user.uid));
            refreshEverywhere();
        } catch (e) {
            setCheckingPhoto(false);
            console.error('Image upload error', e);
            reportError(e, { where: 'profile photo upload' });
            Alert.alert('Photo not updated', 'The upload failed. Please try again.');
        }
    };

    // After a profile change, drop the app's saved copies so the new photo,
    // name or handle shows everywhere: your profile, your songs (lists,
    // Liked, search) and the song on screen. The feed's current song is
    // kept (refetching it would skip ahead).
    const refreshEverywhere = (newName?: string) => {
        queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'randomClip' });
        nowPlaying.refreshArtist(user.uid, newName);
    };

    // Flips at once; goes back if saving fails. Then every list reloads
    // without (or with) explicit songs.
    const toggleBlockExplicit = async (value: boolean) => {
        setBlockExplicit(value);
        try {
            const idToken = await user.getIdToken();
            const res = await fetch(api('/update-user'), {
                method: 'POST',
                headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ blockExplicit: value }),
            });
            if (!res.ok) throw new Error(`setting not saved (${res.status})`);
            refreshEverywhere();
        } catch (e) {
            console.warn(e);
            setBlockExplicit(!value);
            Alert.alert('Setting not saved', 'Please try again.');
        }
    };

    const saveProfile = async () => {
        if (!name.trim() || !handle.trim()) return;
        setSaving(true);
        try {
            const idToken = await user.getIdToken();
            const res = await fetch(api('/update-user'), {
                method: 'POST',
                headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: name.trim(), handle: handle.trim() }),
            });
            if (res.status === 409) {
                Alert.alert('That handle is taken', 'Please choose another one.');
                return;
            }
            if (res.status === 400) {
                Alert.alert('Check your handle', 'Use 2 to 30 letters, numbers, dots or underscores.');
                return;
            }
            if (!res.ok) throw new Error(`update failed (${res.status})`);
            setEditing(false);
            refreshEverywhere(name.trim());
        } catch (e) {
            console.error('Save profile error', e);
            reportError(e, { where: 'save profile' });
            Alert.alert("Couldn't save your profile", 'Please try again.');
        } finally {
            setSaving(false);
        }
    };

    const doSignOut = async () => {
        try {
            await player.stop();
        } catch (e) {
            console.log('Error stopping audio on sign out', e);
        }

        try {
            await signOut(auth);
        } catch (e) {
            console.error('Sign out error', e);
            Alert.alert('Sign out failed', 'Please try again.');
            return;
        }

        // Forget this account's saved data (profile, lists, likes), so the
        // next person to sign in doesn't see any of it
        queryClient.clear();

        // Sign out first (otherwise the auth screen still sees the user and
        // bounces back to the feed), then go to the sign-in page. The tabs
        // close because no one is signed in; dismissAll closes this page.
        if (router.canDismiss()) {
            router.dismissAll();
        }
        router.replace('/pages/auth');
    };

    // --- Deleting the account (Apple requires it in the app) ---
    const [deleting, setDeleting] = useState(false);
    const doDeleteAccount = async () => {
        if (!user || deleting) return;
        setDeleting(true);
        try {
            await deleteAccount(user);
        } catch (e) {
            setDeleting(false);
            reportError(e, { where: 'delete account' });
            Alert.alert("Couldn't delete your account", `Please try again. If it keeps failing, email ${SUPPORT_EMAIL}.`);
            return;
        }
        // The account is gone: clear everything here like signing out does
        await doSignOut();
    };

    const handleDeleteAccount = () => {
        Alert.alert(
            'Delete your account?',
            'This deletes your profile, photo, tapes, recordings, likes and follows, for good. Your layers also disappear from other people\'s tapes. This can\'t be undone.',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Continue',
                    style: 'destructive',
                    // A second check, since it can't be undone
                    onPress: () => Alert.alert('Are you sure?', 'Everything will be deleted right away.', [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Delete account', style: 'destructive', onPress: doDeleteAccount },
                    ]),
                },
            ],
        );
    };

    const handleSignOut = () => {
        Alert.alert('Sign out', 'Are you sure?', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Sign out', style: 'destructive', onPress: doSignOut },
        ]);
    };

    const avatarUri = avatarUrl;

    const headerLeft = (
        <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
            <MaterialSymbol name="arrow_back_ios_new" size={SYMBOL_SIZE.back} color={textColor} />
        </TouchableOpacity>
    );

    const headerRight = editing ? (
        <TouchableOpacity onPress={saveProfile} disabled={saving}>
            <Text style={styles.headerAction}>{saving ? 'Saving…' : 'Save'}</Text>
        </TouchableOpacity>
    ) : (
        <TouchableOpacity onPress={() => setEditing(true)}>
            <Text style={styles.headerAction}>Edit</Text>
        </TouchableOpacity>
    );

    const headerCenter = (
        <BoldText style={{ color: textColor, fontSize: 17, letterSpacing: 0.3 }}>
            {editing ? 'Edit Profile' : 'Profile'}
        </BoldText>
    );

    return (
        <View style={styles.container}>
            <Header
                leftContent={headerLeft}
                rightContent={headerRight}
                centerContent={headerCenter}
                backgroundImageSource={avatarUri}
                // Only as tall as its buttons. (Stretching to fill the leftover
                // space made the gap above the photo depend on how long the
                // list is, so a new section made the gap vanish.)
                style={{ flex: 0 }}
            />
            <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>

                {/* Avatar */}
                <TouchableOpacity
                    style={styles.avatarWrap}
                    onPress={editing ? pickAndUploadImage : undefined}
                    activeOpacity={editing ? 0.7 : 1}
                >
                    <Image source={{ uri: avatarUri }} style={styles.avatar} />
                    {checkingPhoto && (
                        <View style={[styles.avatar, styles.avatarChecking]}>
                            <ActivityIndicator color="#fff" />
                        </View>
                    )}
                    {editing && (
                        <View style={styles.avatarEditBadge}>
                            <Ionicons name="pencil" size={12} color="#fff" />
                        </View>
                    )}
                </TouchableOpacity>

                {/* Name / handle */}
                {editing ? (
                    <View style={styles.editFields}>
                        <View style={styles.fieldRow}>
                            <Text style={styles.fieldLabel}>Display name</Text>
                            <TextInput
                                style={styles.fieldInput}
                                value={name}
                                onChangeText={setName}
                                autoCapitalize="words"
                                placeholderTextColor="rgba(255,255,255,0.3)"
                                selectionColor="#FF2400"
                            />
                        </View>
                        <View style={styles.fieldRow}>
                            <Text style={styles.fieldLabel}>Handle</Text>
                            <TextInput
                                style={styles.fieldInput}
                                value={handle}
                                onChangeText={setHandle}
                                autoCapitalize="none"
                                placeholderTextColor="rgba(255,255,255,0.3)"
                                selectionColor="#FF2400"
                            />
                        </View>
                    </View>
                ) : (
                    <View style={styles.nameBlock}>
                        <BoldText style={styles.displayName}>{name || 'No name set'}</BoldText>
                        <Text style={styles.handleText}>@{handle || 'no-handle'}</Text>
                    </View>
                )}

                {/* Settings rows, styled like the artist page's song list */}
                <View style={styles.section}>
                    <Text style={styles.sectionLabel}>ACCOUNT</Text>
                    <SettingRow label="Edit name & handle" onPress={() => setEditing(true)} />
                    <SettingRow label="Change profile photo" onPress={pickAndUploadImage} />
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionLabel}>CONTENT</Text>
                    <Pressable
                        style={[styles.settingRow, styles.switchRow]}
                        onPress={() => toggleBlockExplicit(!blockExplicit)}
                        accessibilityRole="switch"
                        accessibilityState={{ checked: blockExplicit }}
                    >
                        <Text style={styles.settingText}>Block explicit content</Text>
                        <MaterialSwitch
                            value={blockExplicit}
                            onValueChange={toggleBlockExplicit}
                            accessibilityLabel="Block explicit content"
                        />
                    </Pressable>
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionLabel}>ABOUT</Text>
                    <SettingRow label="Privacy Policy" onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL)} />
                    <SettingRow label="Terms of Service" onPress={() => WebBrowser.openBrowserAsync(TERMS_URL)} />
                    <SettingRow label="Contact support" onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
                </View>


                <View style={styles.section}>
                    <SettingRow label="Sign out" destructive onPress={handleSignOut} />
                    {deleting ? (
                        <View style={styles.settingRow}>
                            <ActivityIndicator color="#ff453a" />
                        </View>
                    ) : (
                        <SettingRow label="Delete account" destructive onPress={handleDeleteAccount} />
                    )}
                </View>

            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    scroll: {
        width: '100%',
        flex: 1,
    },
    scrollContent: {
        alignItems: 'center',
        paddingBottom: 60,
    },
    headerAction: {
        color: '#FF2400',
        fontSize: 16,
        fontWeight: '600',
    },
    avatarWrap: {
        position: 'relative',
        // A fixed gap below the header, whatever the list's length
        marginTop: 48,
        marginBottom: 16,
    },
    avatar: {
        width: 88,
        height: 88,
        borderRadius: 44,
        backgroundColor: '#333',
    },
    avatarChecking: {
        position: 'absolute',
        top: 0,
        left: 0,
        backgroundColor: 'rgba(0,0,0,0.55)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    avatarEditBadge: {
        position: 'absolute',
        bottom: 2,
        right: 2,
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: '#FF2400',
        alignItems: 'center',
        justifyContent: 'center',
    },
    nameBlock: {
        alignItems: 'center',
        marginBottom: 24,
    },
    displayName: {
        fontSize: 22,
        color: '#fff',
        letterSpacing: -0.3,
        fontFamily: 'Quicksand_600SemiBold',
    },
    handleText: {
        fontSize: 14,
        color: 'rgba(255,255,255,0.45)',
        marginTop: 4,
    },
    editFields: {
        width: '85%',
        marginBottom: 24,
        gap: 16,
    },
    fieldRow: {
        gap: 6,
    },
    fieldLabel: {
        fontSize: 11,
        color: 'rgba(255,255,255,0.4)',
        textTransform: 'uppercase',
        letterSpacing: 0.6,
    },
    fieldInput: {
        fontSize: 16,
        color: '#fff',
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(255,255,255,0.15)',
        paddingVertical: 8,
        fontFamily: 'Quicksand_400Regular',
    },
    // Same width, spacing and label style as the artist page's song list
    section: {
        width: '85%',
        marginTop: 16,
    },
    sectionLabel: {
        fontSize: 11,
        fontWeight: '700',
        color: 'rgba(255,255,255,0.35)',
        letterSpacing: 0.8,
        textTransform: 'uppercase',
        marginBottom: 6,
        // Same left edge as the row text (rows have 12pt of padding), so
        // headings and options, including Sign out, line up
        marginLeft: 12,
    },
    settingRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingVertical: 14,
        paddingHorizontal: 12,
        marginBottom: 4,
        borderRadius: 10,
    },
    // The switch is 32pt tall: less padding keeps the row the same height as
    // the others (~48pt), and it sits flush with the right edge of the
    // section (the same edge as the header's right icon)
    switchRow: {
        paddingVertical: 8,
        paddingRight: 0,
    },
    settingRowPressed: {
        backgroundColor: 'rgba(255,255,255,0.12)',
    },
    settingText: {
        fontSize: 15,
        color: '#fff',
        fontFamily: 'Quicksand_400Regular',
    },
});

/** One tappable settings row: rounded, darkens while pressed, like a song row */
function SettingRow({ label, onPress, destructive }: {
    label: string;
    onPress?: () => void;
    destructive?: boolean;
}) {
    return (
        <Pressable
            onPress={onPress}
            style={({ pressed }) => [styles.settingRow, pressed && styles.settingRowPressed]}
        >
            <Text style={[styles.settingText, destructive && { color: '#ff453a' }]}>{label}</Text>
        </Pressable>
    );
}
