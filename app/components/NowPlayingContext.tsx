import { useAuthUser } from '@/services/firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { loadSongInTwoSteps } from '../api/mediaCache';
import { ApiError, getClip } from '../api/tapeworkFunctions';
import { reportError } from '@/services/crashReporting';
import { getImageUrl } from '../constants';
import { ClipDetails } from './mixtape/mixtape';

/**
 * The one song the app is playing, shared by every player screen (the feed,
 * the Liked tab, your page and other artist pages). Picking a song anywhere
 * shows it everywhere, so switching tabs keeps the same song on screen and
 * playing.
 *
 * This holds what's shown (art, titles, track mutes). The screen in view
 * loads it into the audio player (see the player controls), so a screen in
 * the background never swaps the song out.
 *
 * The last song is also saved on the phone, so the app opens showing it
 * right away (its art and audio are already in the caches) instead of
 * waiting for the server.
 */

const EMPTY_CLIP: ClipDetails = { streamUri: '', title: '', artistName: '', artistId: '', artUri: '', id: '', enabled: false };
export const SAVED_SONG_KEY = 'tapework.nowPlaying.v1';

type NowPlaying = {
    compositeId: string;
    compositeData: any; // title, artistId, artistName, clipIds, ...
    clips: ClipDetails[]; // its tracks: art right away, audio once downloaded
    /**
     * True once the saved song from last time has been put back, or there
     * wasn't one. The feed waits for this before fetching a new song.
     */
    restoreDone: boolean;
    /** Show a song from an API response ({ clipData, compositeData }) */
    showSong: (response: any) => void;
    /** Mute / unmute one track (tapping its art tile) */
    updateClip: (index: number, clip: ClipDetails) => void;
    /**
     * An artist changed their profile: redraw their photo (its URL version
     * changed) and, if given, their new name on the song on screen
     */
    refreshArtist: (artistId: string, artistName?: string) => void;
};

const NowPlayingContext = createContext<NowPlaying | null>(null);

export function NowPlayingProvider({ children }: { children: React.ReactNode }) {
    const [compositeId, setCompositeId] = useState('');
    const [compositeData, setCompositeData] = useState<any>(undefined);
    const [clips, setClips] = useState<ClipDetails[]>([EMPTY_CLIP]);
    const [restoreDone, setRestoreDone] = useState(false);
    // Which song is current, so an older song's downloads finishing late
    // can't replace a newer one
    const songToken = useRef(0);
    // A song has been shown for the current user (so restoring is skipped)
    const hasShown = useRef(false);
    const authUser = useAuthUser();
    const uid = authUser && authUser !== 'loading' ? authUser.uid : null;

    const display = useCallback((response: any, onFail?: () => void) => {
        const id = response?.compositeData?.id;
        if (!response?.clipData || !id) return false;
        hasShown.current = true;
        setCompositeId(id);
        setCompositeData(response.compositeData);
        const token = ++songToken.current;
        loadSongInTwoSteps(response.clipData, setClips as any, () => token === songToken.current)
            .catch((error) => {
                console.warn('Could not load song', error);
                reportError(error, { where: 'load song', songId: id });
                if (token === songToken.current) onFail?.();
            });
        return true;
    }, []);

    const showSong = useCallback((response: any) => {
        if (!display(response)) return;
        if (uid) {
            AsyncStorage.setItem(SAVED_SONG_KEY, JSON.stringify({ uid, response })).catch(() => { });
        }
    }, [display, uid]);

    // Signed out, or someone else signed in: start over, so the next person
    // doesn't see the previous person's song
    const lastUid = useRef<string | null | undefined>(undefined);
    useEffect(() => {
        if (authUser === 'loading') return;
        if (lastUid.current !== undefined && lastUid.current !== uid) {
            songToken.current++; // drop any song still downloading
            hasShown.current = false;
            setCompositeId('');
            setCompositeData(undefined);
            setClips([EMPTY_CLIP]);
            setRestoreDone(false);
        }
        lastUid.current = uid;
    }, [authUser, uid]);

    // The song restored from the phone, checked against the server: deleted
    // means move on to a new song; otherwise take the latest title and names.
    // The audio and art stay as they are (same files), so nothing reloads.
    const refreshSaved = useCallback(async (user: User, id: string, token: number, clear: () => void) => {
        let fresh: any;
        try {
            fresh = await getClip(user, id);
        } catch (error) {
            // Gone from the server. (Offline or a server error: keep it.)
            if (error instanceof ApiError && error.status === 404) clear();
            return;
        }
        if (token !== songToken.current || !fresh?.compositeData) return;
        setCompositeData(fresh.compositeData);
        setClips((prev) => prev.map((clip) => {
            const latest = fresh.clipData?.find((c: any) => c.id === clip.id);
            return latest ? { ...clip, title: latest.title, artistName: latest.artistName } : clip;
        }));
        AsyncStorage.setItem(SAVED_SONG_KEY, JSON.stringify({ uid: user.uid, response: fresh })).catch(() => { });
    }, []);

    // Put last time's song back once we know who's signed in
    useEffect(() => {
        if (authUser === 'loading' || restoreDone) return;
        if (!uid) {
            setRestoreDone(true);
            return;
        }
        let cancelled = false;
        AsyncStorage.getItem(SAVED_SONG_KEY)
            .then((saved) => {
                if (cancelled || !saved || hasShown.current) return;
                const { uid: savedUid, response } = JSON.parse(saved);
                if (savedUid !== uid) return;
                // If its audio can't be loaded any more (not cached and its
                // download link expired), fall back to a fresh song
                const token = songToken.current + 1;
                const clear = () => {
                    if (token !== songToken.current) return; // another song since
                    setCompositeId('');
                    setCompositeData(undefined);
                    setClips([EMPTY_CLIP]);
                };
                if (!display(response, clear)) return;
                // It was saved on the phone, maybe long ago: check it with the
                // server, which has the latest title and names
                // (Signed in here: the effect returns early while loading or signed out)
                refreshSaved(authUser as User, response.compositeData.id, token, clear);
            })
            .catch(() => { })
            .finally(() => {
                if (!cancelled) setRestoreDone(true);
            });
        return () => {
            cancelled = true;
        };
    }, [authUser, uid, restoreDone]);

    const updateClip = useCallback((index: number, clip: ClipDetails) => {
        setClips((prev) => {
            const next = [...prev];
            next[index] = clip;
            return next;
        });
    }, []);

    const refreshArtist = useCallback((artistId: string, artistName?: string) => {
        setClips((prev) => prev.map((clip) => clip.artistId === artistId
            ? { ...clip, artUri: getImageUrl(artistId), ...(artistName ? { artistName } : {}) }
            : clip));
        if (artistName) {
            setCompositeData((prev: any) => prev?.artistId === artistId ? { ...prev, artistName } : prev);
        }
    }, []);

    return (
        <NowPlayingContext.Provider value={{ compositeId, compositeData, clips, restoreDone, showSong, updateClip, refreshArtist }}>
            {children}
        </NowPlayingContext.Provider>
    );
}

export function useNowPlaying() {
    const ctx = useContext(NowPlayingContext);
    if (!ctx) throw new Error('useNowPlaying must be used inside NowPlayingProvider');
    return ctx;
}
