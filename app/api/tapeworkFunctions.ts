import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { api, GATEWAY_URL } from '@/services/env';
import { User } from "firebase/auth";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setImageVersion } from "../constants";

// Cached data shows instantly; after 30 seconds it's refreshed in the
// background the next time a screen shows it, the app comes back to the
// front, or a tab is opened. (It was 15 minutes, with no refresh on return,
// so changes on the server took up to 15 minutes to show.)
const staleTime = 30 * 1000;

/** An API error with its HTTP status, so callers can tell "gone" (404) from a network problem */
export class ApiError extends Error {
    constructor(public status: number, message: string) {
        super(message);
    }
}

// A failed request throws instead of returning its error body: otherwise the
// error was cached as if it were the data and shown until the cache expired
const readJson = async (response: Response, what: string) => {
    if (!response.ok) throw new ApiError(response.status, `${what} failed (${response.status})`);
    return response.json();
};

/**
 * The next song in the feed. `peek`: just look at what Next would give,
 * without moving the feed forward (used to download it ahead of time).
 */
export const getRandomClipUrl = async (user: User, peek = false) => {
    const idToken = await user.getIdToken();

    const response = await fetch(`${GATEWAY_URL}/get-random-clip-url${peek ? '?peek=1' : ''}`, {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${idToken}`,
        },
    });

    return response.json()
}

export function useRandomClip(user: User, enabled = true) {
    return useQuery({
        queryKey: ['randomClip', user.uid],
        queryFn: () => getRandomClipUrl(user),
        enabled: !!user && enabled,
        // Never refreshed on its own: each fetch moves the feed forward, so a
        // background refresh would skip the song on screen
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
    });
}

export const getPrevClip = async (user: User) => {
    const idToken = await user.getIdToken();

    const response = await fetch(api('/get-prev-clip'), {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${idToken}`,
        },
    });

    return response.json()
}

// export function usePrevClip(user: User, enabled = true) {
//     return useQuery({
//         queryKey: ['prevClip', user.uid],
//         queryFn: () => getPrevClip(user),
//         enabled: !!user,
//         staleTime: staleTime,
//     });
// }

export const getClip = async (user: User, clipId: string) => {
    const idToken = await user.getIdToken();

    const response = await fetch(`${GATEWAY_URL}/get-clip-url?clipId=${encodeURIComponent(clipId)}`, {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${idToken}`,
        },
    });

    return readJson(response, 'getClip');
}

export function useClip(user: User, clipId: string, enabled = true) {
    return useQuery({
        queryKey: ['clip', user.uid, clipId],
        queryFn: () => getClip(user, clipId),
        // No song id yet (e.g. a screen still picking one): don't call the
        // server with an empty id, which fails
        enabled: !!user && !!clipId && enabled,
        staleTime: staleTime,
    });
}

const getUserInfo = async (user: User | null) => {
    console.log("GETTING USER INFO AGAIN");

    const idToken = await user?.getIdToken();

    const response = await fetch(api('/get-user'), {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${idToken}`,
        },
    });
    const data = await readJson(response, 'getUserInfo');
    // Your photo's URL gets its "last changed" time, so a new photo shows
    // everywhere instead of a cached old one
    if (user) setImageVersion(user.uid, data?.userData?.imageUpdatedAt);
    return data;
}

/** The photo-review fields on your user doc, to compare before and after an upload */
export const getPhotoReviewState = async (user: User) => {
    const data = await getUserInfo(user).catch(() => null);
    return {
        updatedAt: data?.userData?.imageUpdatedAt ?? 0,
        rejectedAt: data?.userData?.imageRejectedAt ?? 0,
    };
};

/**
 * After uploading a profile photo: the server checks it for explicit content
 * before publishing it. Waits for the outcome (up to `timeoutMs`).
 * `before` is getPhotoReviewState() from just before the upload.
 */
export const waitForPhotoReview = async (
    user: User,
    before: { updatedAt: number; rejectedAt: number },
    timeoutMs = 30000,
): Promise<'approved' | 'rejected' | 'timeout'> => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        const now = await getPhotoReviewState(user);
        if (now.rejectedAt > before.rejectedAt) return 'rejected';
        if (now.updatedAt > before.updatedAt) return 'approved';
    }
    return 'timeout';
};

/**
 * Whether the account has finished setup (a name and a handle). False while
 * a brand-new account's profile doesn't exist yet, too.
 */
export const isProfileComplete = (response: any) =>
    !!response?.userData?.name && !!response?.userData?.handle;

// Remembered on the phone once an account's setup is done, so the app can
// open straight on the feed for it. Without it (a new account, or the first
// launch after this was added) the app opens on the sign-in page, which
// checks the profile and goes on to setup or the feed.
const setupDoneKey = (uid: string) => `setupDone:${uid}`;
export const rememberSetupDone = (uid: string) =>
    AsyncStorage.setItem(setupDoneKey(uid), '1').catch(() => { });
export const isSetupDoneHere = async (uid: string) =>
    (await AsyncStorage.getItem(setupDoneKey(uid)).catch(() => null)) === '1';

export function useUserInfo(user: User | null, enabled = true) {
    return useQuery({
        queryKey: ['userInfo', user?.uid],
        queryFn: () => getUserInfo(user),
        enabled: !!user,
        staleTime: staleTime,
    });
}

// Exported so the feed can pre-load the artist page's song list
export const getArtistClips = async (user: User | null, artistId: string) => {
    console.log("GETTING ARTIST CLIPS artistId: ", artistId);

    const idToken = await user?.getIdToken();

    const response = await fetch(`${GATEWAY_URL}/get-artist-clips?artistId=${encodeURIComponent(artistId)}`, {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${idToken}`,
        },
    });
    const data = await readJson(response, 'getArtistClips');
    // The artist's photo URL gets its "last changed" time, so a new photo
    // shows on their page instead of a cached old one
    setImageVersion(artistId, data?.artistImageUpdatedAt);
    return data;
}

export function useArtistClips(user: User | null, artistId: string, enabled = true) {
    return useQuery({
        queryKey: ['artistClips', user?.uid, artistId],
        queryFn: () => getArtistClips(user, artistId),
        enabled: !!user && !!artistId && enabled,
        staleTime: staleTime,
    });
}

const searchArtists = async (user: User | null, searchTerm: string) => {
    if(!searchTerm || searchTerm.length == 0) {
        return {};
    }

    const idToken = await user?.getIdToken();

    // Encoded, so spaces, '&' or '#' in a search don't break the request
    const response = await fetch(`${GATEWAY_URL}/search-artists?searchTerm=${encodeURIComponent(searchTerm)}`, {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${idToken}`,
        },
    });
    return readJson(response, 'searchArtists');
}

export function useSearchArtists(user: User | null, searchTerm: string, enabled = true) {
    return useQuery({
        queryKey: ['searchArtists', user?.uid, searchTerm],
        queryFn: () => searchArtists(user, searchTerm),
        enabled: !!user,
        staleTime: staleTime,
    });
}

// --- Likes ---
// Through the API gateway, like every other call

type LikedSong = { compositeId: string; compositeData: any };
type LikedClipsResponse = { data: LikedSong[] };

const likedClipsKey = (uid?: string) => ['likedClips', uid];

const getLikedClips = async (user: User): Promise<LikedClipsResponse> => {
    const idToken = await user.getIdToken();
    const response = await fetch(`${GATEWAY_URL}/get-liked-clips`, {
        headers: { "Authorization": `Bearer ${idToken}` },
    });
    if (!response.ok) throw new Error(`getLikedClips failed (${response.status})`);
    return response.json();
}

/** The signed-in user's liked songs, most recently liked first */
export function useLikedClips(user: User | null) {
    return useQuery({
        queryKey: likedClipsKey(user?.uid),
        queryFn: () => getLikedClips(user as User),
        enabled: !!user,
        staleTime: staleTime,
    });
}

/**
 * Like or unlike a song. The heart and the Liked list update right away;
 * if the request fails they go back to how they were.
 * `compositeData` (title, artist, ...) lets a new like show in the Liked
 * list straight away instead of after the list reloads.
 */
export function useToggleLike(user: User | null) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ compositeId, liked }: { compositeId: string; liked: boolean; compositeData?: any }) => {
            const idToken = await user?.getIdToken();
            const response = await fetch(`${GATEWAY_URL}/like-clip`, {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${idToken}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ compositeId, liked }),
            });
            if (!response.ok) throw new Error(`likeClip failed (${response.status})`);
            return response.json();
        },
        onMutate: async ({ compositeId, liked, compositeData }) => {
            const key = likedClipsKey(user?.uid);
            await queryClient.cancelQueries({ queryKey: key });
            const previous = queryClient.getQueryData<LikedClipsResponse>(key);
            const others = (previous?.data ?? []).filter((song) => song.compositeId !== compositeId);
            queryClient.setQueryData<LikedClipsResponse>(key, {
                data: liked ? [{ compositeId, compositeData: compositeData ?? {} }, ...others] : others,
            });
            return { previous };
        },
        onError: (error, _vars, context) => {
            console.error('Like failed', error);
            queryClient.setQueryData(likedClipsKey(user?.uid), context?.previous);
        },
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: likedClipsKey(user?.uid) });
        },
    });
}

/** Whether a song is liked, and a function to flip it */
export function useLike(user: User | null, compositeId: string | undefined, compositeData?: any) {
    const { data } = useLikedClips(user);
    const toggle = useToggleLike(user);
    const liked = !!compositeId && !!data?.data.some((song) => song.compositeId === compositeId);
    return {
        liked,
        toggleLike: () => {
            if (!compositeId) return;
            toggle.mutate({ compositeId, liked: !liked, compositeData });
        },
    };
}

/**
 * Block or unblock someone. Their tapes stop showing to you (feed, artist
 * page, Liked, search); blocking also unfollows them. They aren't told.
 * Refreshes everything cached that could hold their tapes.
 */
export async function setBlocked(
    user: User,
    artistId: string,
    blocked: boolean,
    queryClient: ReturnType<typeof useQueryClient>,
) {
    const idToken = await user.getIdToken();
    const res = await fetch(`${GATEWAY_URL}/block-artist?artistId=${encodeURIComponent(artistId)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ unblock: !blocked }),
    });
    if (!res.ok) throw new ApiError(res.status, `block failed (${res.status})`);
    queryClient.invalidateQueries({ queryKey: ['artistClips'] });
    queryClient.invalidateQueries({ queryKey: likedClipsKey(user.uid) });
    queryClient.invalidateQueries({ queryKey: ['searchArtists'] });
    return (await res.json()) as { blocked: boolean };
}

/**
 * Deletes the signed-in account and everything it made (Apple requires
 * this be possible in the app). The caller signs out afterwards.
 */
export async function deleteAccount(user: User) {
    const idToken = await user.getIdToken();
    const res = await fetch(api('/delete-account'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE' }),
    });
    if (!res.ok) throw new ApiError(res.status, `delete account failed (${res.status})`);
}

/**
 * Uploads a new profile photo and waits for the server's explicit-content
 * check. The same steps the settings screen has always used. Throws (with
 * the failing step and status in the message) if the upload fails.
 */
export async function uploadProfilePhoto(user: User, uri: string): Promise<'approved' | 'rejected' | 'timeout'> {
    const ext = uri.split('.').pop() || 'jpg';
    const reviewBefore = await getPhotoReviewState(user);
    const idToken = await user.getIdToken();
    const urlRes = await fetch(api('/get-upload-url'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: `${user.uid}.${ext}`, mediaType: 'image' }),
    });
    const text = await urlRes.text();
    let uploadUrl: string | undefined;
    try { uploadUrl = JSON.parse(text)?.uploadUrl; } catch { /* not JSON: reported below */ }
    if (!urlRes.ok || !uploadUrl) {
        throw new ApiError(urlRes.status, `upload link failed (${urlRes.status}): ${text.slice(0, 200)}`);
    }
    const blob = await (await fetch(uri)).blob();
    const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        body: blob,
        headers: { 'content-type': 'application/octet-stream' },
    });
    if (!putRes.ok) throw new ApiError(putRes.status, `photo upload failed (${putRes.status}): ${(await putRes.text()).slice(0, 200)}`);
    return waitForPhotoReview(user, reviewBefore);
}

// --- Sharing: who can see a tape (see tapework_service audience.ts) ---

export type Visibility = 'public' | 'followers' | 'group' | 'private';
export type Sharing = { visibility: Visibility; groupId?: string | null };
export type Person = { userId: string; name: string; handle: string };
export type SharingGroup = { groupId: string; name: string; memberIds: string[]; members: Person[] };

/** A tape's sharing, with anything missing read as public (older tapes) */
export const sharingOf = (data: any): Sharing => {
    const v = data?.visibility;
    if (v === 'followers' || v === 'private') return { visibility: v };
    if (v === 'group' && typeof data?.groupId === 'string') return { visibility: 'group', groupId: data.groupId };
    return { visibility: 'public' };
};

const getGroups = async (user: User): Promise<{ groups: SharingGroup[]; followers: Person[] }> => {
    const idToken = await user.getIdToken();
    const response = await fetch(`${GATEWAY_URL}/get-groups`, { headers: { Authorization: `Bearer ${idToken}` } });
    return readJson(response, 'getGroups');
};

/** Your sharing groups, and your followers to pick members from */
export function useGroups(user: User | null, enabled = true) {
    return useQuery({
        queryKey: ['groups', user?.uid],
        queryFn: () => getGroups(user!),
        enabled: !!user && enabled,
        staleTime: staleTime,
    });
}

/** Deletes one of your groups. Its tapes then play only for you. */
export async function deleteGroup(user: User, groupId: string) {
    const idToken = await user.getIdToken();
    const res = await fetch(`${GATEWAY_URL}/delete-group`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ groupId }),
    });
    if (!res.ok) throw new ApiError(res.status, `delete group failed (${res.status})`);
}

/** Makes a group (no groupId) or changes one. Throws with the server's message. */
export async function saveGroup(user: User, group: { groupId?: string; name: string; memberIds: string[] }) {
    const idToken = await user.getIdToken();
    const res = await fetch(`${GATEWAY_URL}/save-group`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(group),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, body?.message ?? `save group failed (${res.status})`);
    return body as { groupId: string; name: string; memberIds: string[] };
}

// --- Tapes you just saved: shown on your page at once ---
// The server makes a tape a moment after its audio lands in storage, so for
// a few seconds it isn't in your list yet. A tape you just saved is shown
// at once as a "Saving…" row, while the app asks the server every second or
// two; the real tape replaces the row as soon as it exists.

export type PendingTape = {
    id: string;
    uid: string;
    title: string;
    layers: number;
    duration?: number;
    sharing: Sharing;
    // The tapes already on your page when it was saved, to tell the new one
    knownIds: string[];
};

let pendingTapes: PendingTape[] = [];
const pendingListeners = new Set<() => void>();
const setPendingTapes = (next: PendingTape[]) => {
    pendingTapes = next;
    pendingListeners.forEach((listener) => listener());
};

/** The tapes just saved that the server hasn't made yet */
export const usePendingTapes = () =>
    useSyncExternalStore(
        (listener) => { pendingListeners.add(listener); return () => { pendingListeners.delete(listener); }; },
        () => pendingTapes,
    );

const ownTapesKey = (uid: string) => ['artistClips', uid, uid];

/**
 * Asks for your tapes again every second or two (a little slower as it goes)
 * until `done` is true of them or `maxMs` pass, updating the list each time.
 */
async function pollOwnTapes(
    user: User,
    queryClient: ReturnType<typeof useQueryClient>,
    done: (tapes: any[]) => boolean,
    maxMs: number,
) {
    const start = Date.now();
    let wait = 1000;
    while (Date.now() - start < maxMs) {
        await new Promise((resolve) => setTimeout(resolve, wait));
        wait = Math.min(wait + 500, 3000);
        try {
            const result = await getArtistClips(user, user.uid);
            queryClient.setQueryData(ownTapesKey(user.uid), result);
            if (done(result?.data ?? [])) return true;
        } catch {
            // Offline for a moment: try again
        }
    }
    return false;
}

/** A new tape was saved: show it now, and swap in the real one when it's made */
export function showSavedTape(
    user: User,
    queryClient: ReturnType<typeof useQueryClient>,
    tape: { title: string; layers: number; duration?: number; sharing: Sharing },
) {
    const cached: any = queryClient.getQueryData(ownTapesKey(user.uid));
    const knownIds: string[] = (cached?.data ?? []).map((s: any) => s.compositeId);
    const item: PendingTape = { id: `pending-${Date.now()}-${Math.random()}`, uid: user.uid, knownIds, ...tape };
    setPendingTapes([item, ...pendingTapes]);
    pollOwnTapes(
        user,
        queryClient,
        (tapes) => tapes.some((s) => !knownIds.includes(s.compositeId) && s.compositeData?.title === tape.title),
        45000,
    ).finally(() => setPendingTapes(pendingTapes.filter((p) => p.id !== item.id)));
}

/** Changes a tape's row on your page now (an edit just saved) */
export function patchOwnTape(
    queryClient: ReturnType<typeof useQueryClient>,
    uid: string,
    compositeId: string,
    fields: Record<string, unknown>,
) {
    queryClient.setQueryData(ownTapesKey(uid), (old: any) =>
        old?.data
            ? { ...old, data: old.data.map((s: any) => s.compositeId === compositeId ? { ...s, compositeData: { ...s.compositeData, ...fields } } : s) }
            : old);
}

/** After re-recording your layer in a tape: refresh until the server has swapped it in */
export function watchEditedTape(
    user: User,
    queryClient: ReturnType<typeof useQueryClient>,
    compositeId: string,
) {
    const cached: any = queryClient.getQueryData(ownTapesKey(user.uid));
    const before = cached?.data?.find((s: any) => s.compositeId === compositeId)?.compositeData?.layerReplacedAt ?? 0;
    pollOwnTapes(
        user,
        queryClient,
        (tapes) => (tapes.find((s) => s.compositeId === compositeId)?.compositeData?.layerReplacedAt ?? 0) !== before,
        30000,
    );
}

// --- Sharing a tape by link ---

/** What the server answers when asked for a tape's share link */
export type ShareLinkResult = { link: string; visibility: Visibility } | { needsGroup: true };

/** The link to share a tape you can hear (or, for your own private tape, that it needs a group first) */
export async function getShareLink(user: User, compositeId: string): Promise<ShareLinkResult> {
    const idToken = await user.getIdToken();
    const res = await fetch(`${GATEWAY_URL}/share-tape`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ compositeId }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, body?.message ?? `share failed (${res.status})`);
    return body;
}

export type JoinTapeResult =
    | { ok: true; artistId: string; compositeId: string; joined?: boolean; groupName?: string }
    | { ok: false; reason: 'followers_only'; artistId: string; artistName: string }
    | { ok: false; reason: 'full' | 'not_found' };

/** Opens a shared link: joins the tape's group when the code is the group's, and says where to go */
export async function joinTape(user: User, compositeId: string, code?: string): Promise<JoinTapeResult> {
    const idToken = await user.getIdToken();
    const res = await fetch(`${GATEWAY_URL}/join-tape`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ compositeId, ...(code ? { code } : {}) }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true, ...body };
    if (res.status === 403 && body?.error === 'followers_only') {
        return { ok: false, reason: 'followers_only', artistId: body.artistId, artistName: body.artistName ?? '' };
    }
    if (res.status === 409) return { ok: false, reason: 'full' };
    if (res.status === 404) return { ok: false, reason: 'not_found' };
    throw new ApiError(res.status, `join failed (${res.status})`);
}

/** Changes only who can hear one of your tapes */
export async function setTapeSharing(user: User, compositeId: string, sharing: Sharing) {
    const idToken = await user.getIdToken();
    const res = await fetch(`${GATEWAY_URL}/update-composite`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ compositeId, visibility: sharing.visibility, ...(sharing.groupId ? { groupId: sharing.groupId } : {}) }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, body?.message ?? `sharing failed (${res.status})`);
}
