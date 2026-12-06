import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { User } from 'firebase/auth';
import { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Keyboard,
    Pressable,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSearchArtists } from '../api/tapeworkFunctions';
import { getImageUrl } from '../constants';
import { BoldText, Text } from './text';

type Props = {
    user: User;
    onClose: () => void;
    onSelectArtist: (artistId: string) => void;
    // A song: open its artist's page with the song selected
    onSelectSong: (artistId: string, compositeId: string) => void;
    // The feed's background image, so search looks like part of the feed
    backgroundImageSource?: string;
};

// Wait this long after the last keystroke before searching, so typing a
// handle sends one request instead of one per letter
const SEARCH_DEBOUNCE_MS = 250;

/**
 * Full-screen artist search, iOS style: a rounded search field with a
 * Cancel button, and results in the same row style as the app's other lists.
 */
type Row =
    | { kind: 'label'; key: string; label: string }
    | { kind: 'artist'; key: string; artist: any }
    | { kind: 'song'; key: string; song: any };

export default function SearchOverlay({ user, onClose, onSelectArtist, onSelectSong, backgroundImageSource }: Props) {
    const insets = useSafeAreaInsets();
    const [query, setQuery] = useState('');
    const [debouncedQuery, setDebouncedQuery] = useState('');

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedQuery(query.trim()), SEARCH_DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [query]);

    const { data, isFetching } = useSearchArtists(user, debouncedQuery);
    const artists: any[] = debouncedQuery.length > 0 ? (data?.data ?? []) : [];
    const songs: any[] = debouncedQuery.length > 0 ? (data?.songs ?? []) : [];
    // One list: ARTISTS, then SONGS
    const results: Row[] = [
        ...(artists.length ? [{ kind: 'label' as const, key: 'artists-label', label: 'ARTISTS' }] : []),
        ...artists.map((artist) => ({ kind: 'artist' as const, key: 'a-' + artist.userId, artist })),
        ...(songs.length ? [{ kind: 'label' as const, key: 'songs-label', label: 'SONGS' }] : []),
        ...songs.map((song) => ({ kind: 'song' as const, key: 's-' + song.compositeId, song })),
    ];
    const waiting = query.trim() !== debouncedQuery || isFetching;

    const close = () => {
        Keyboard.dismiss();
        onClose();
    };

    return (
        <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
            {/* Same background as the feed: the artist photo under an 80% black
                layer. The header already loaded it, so it's cached and instant. */}
            {backgroundImageSource ? (
                <Image
                    source={{ uri: backgroundImageSource }}
                    cachePolicy="memory-disk"
                    transition={0}
                    contentFit="cover"
                    style={StyleSheet.absoluteFill}
                />
            ) : null}
            <View style={[StyleSheet.absoluteFill, styles.backgroundShade]} />

            {/* Search bar */}
            <View style={styles.barRow}>
                <View style={styles.field}>
                    <Ionicons name="search" size={17} color="rgba(0,0,0,0.45)" />
                    <TextInput
                        style={styles.input}
                        value={query}
                        onChangeText={setQuery}
                        placeholder="Search artists and songs"
                        placeholderTextColor="rgba(0,0,0,0.4)"
                        autoFocus
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="search"
                        selectionColor="#FF2400"
                    />
                    {query.length > 0 && (
                        <TouchableOpacity onPress={() => setQuery('')} hitSlop={10}>
                            <Ionicons name="close-circle" size={17} color="rgba(0,0,0,0.35)" />
                        </TouchableOpacity>
                    )}
                </View>
                <TouchableOpacity onPress={close} hitSlop={10}>
                    <Text style={styles.cancel}>Cancel</Text>
                </TouchableOpacity>
            </View>

            <FlatList
                data={results}
                keyExtractor={(item) => item.key}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                contentContainerStyle={styles.listContent}
                ListEmptyComponent={
                    <View style={styles.emptyState}>
                        {query.trim().length === 0 ? (
                            <Text style={styles.emptyText}>Find artists by name or handle, or songs by title</Text>
                        ) : waiting ? (
                            <ActivityIndicator color="rgba(255,255,255,0.5)" />
                        ) : (
                            <Text style={styles.emptyText}>
                                Nothing matches “{query.trim()}”
                            </Text>
                        )}
                    </View>
                }
                renderItem={({ item }) => {
                    if (item.kind === 'label') {
                        return <Text style={styles.sectionLabel}>{item.label}</Text>;
                    }
                    if (item.kind === 'song') {
                        const song = item.song;
                        return (
                            <Pressable
                                onPress={() => {
                                    Keyboard.dismiss();
                                    onSelectSong(song.artistId, song.compositeId);
                                }}
                                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                            >
                                {/* The artist's photo, square like album art */}
                                <Image
                                    source={{ uri: getImageUrl(song.artistId) }}
                                    cachePolicy="memory-disk"
                                    transition={0}
                                    style={styles.songArt}
                                />
                                <View style={styles.rowText}>
                                    <BoldText style={styles.name} numberOfLines={1}>{song.title}</BoldText>
                                    <Text style={styles.handle} numberOfLines={1}>{song.artistName}</Text>
                                </View>
                                <Ionicons name="play" size={18} color="rgba(255,255,255,0.45)" />
                            </Pressable>
                        );
                    }
                    const artist = item.artist;
                    return (
                        <Pressable
                            onPress={() => {
                                Keyboard.dismiss();
                                onSelectArtist(artist.userId);
                            }}
                            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                        >
                            <Image
                                source={{ uri: getImageUrl(artist.userId) }}
                                cachePolicy="memory-disk"
                                transition={0}
                                style={styles.avatar}
                            />
                            <View style={styles.rowText}>
                                <BoldText style={styles.name} numberOfLines={1}>
                                    {artist.name || artist.handle}
                                </BoldText>
                                {artist.handle ? (
                                    <Text style={styles.handle} numberOfLines={1}>@{artist.handle}</Text>
                                ) : null}
                            </View>
                            <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.45)" />
                        </Pressable>
                    );
                }}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    screen: {
        ...StyleSheet.absoluteFillObject,
        // Solid app background under the photo, so the feed never shows through
        backgroundColor: 'rgb(10,10,10)',
        zIndex: 100,
    },
    // Matches the darkening layer on the feed's header background
    backgroundShade: {
        backgroundColor: 'rgba(0,0,0,0.8)',
    },
    barRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        width: '90%', // same width as the header
        alignSelf: 'center',
        marginBottom: 12,
    },
    field: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        height: 40,
        paddingHorizontal: 12,
        borderRadius: 12,
        // Solid white like the feed menu, with dark text
        backgroundColor: '#fff',
    },
    input: {
        flex: 1,
        fontSize: 16,
        color: '#111',
        fontFamily: 'Quicksand_400Regular',
        paddingVertical: 0,
    },
    cancel: {
        fontSize: 16,
        color: '#FF2400',
        fontWeight: '600',
    },
    // Rows match the artist song list and profile settings
    listContent: {
        paddingHorizontal: '5%',
        paddingBottom: 40,
    },
    sectionLabel: {
        fontSize: 11,
        fontWeight: '700',
        color: 'rgba(255,255,255,0.35)',
        letterSpacing: 0.8,
        marginTop: 10,
        marginBottom: 6,
        marginLeft: 4,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 10,
        paddingHorizontal: 12,
        marginBottom: 4,
        borderRadius: 10,
    },
    rowPressed: {
        backgroundColor: 'rgba(255,255,255,0.12)',
    },
    avatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: '#2a2a2a',
    },
    songArt: {
        width: 40,
        height: 40,
        borderRadius: 5,
        backgroundColor: '#2a2a2a',
    },
    rowText: {
        flex: 1,
    },
    name: {
        fontSize: 15,
        color: '#fff',
    },
    handle: {
        fontSize: 12,
        color: 'rgba(255,255,255,0.45)',
        marginTop: 2,
    },
    emptyState: {
        alignItems: 'center',
        marginTop: 48,
    },
    emptyText: {
        fontSize: 14,
        color: 'rgba(255,255,255,0.45)',
    },
});
