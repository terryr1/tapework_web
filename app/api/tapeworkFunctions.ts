import { useQuery } from "@tanstack/react-query";
import { User } from "firebase/auth";

const staleTime = 15 * 60 * 1000; // 15 minutes

const getRandomClipUrl = async (user: User) => {
    console.log("GETTING RANDOM CLIP AGAIN");

    const idToken = await user.getIdToken();

    const response = await fetch("https://tapework-6sddqqy7.uc.gateway.dev/get-random-clip-url", {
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
        enabled: !!user,
        staleTime: staleTime,
    });
}

const getClip = async (user: User, clipId: string) => {
    console.log("GETTING CLIP: ", clipId);

    const idToken = await user.getIdToken();

    const response = await fetch(`https://tapework-6sddqqy7.uc.gateway.dev/get-clip-url?clipId=${clipId}`, {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${idToken}`,
        },
    });

    return response.json()
}

export function useClip(user: User, clipId: string, enabled = true) {
    return useQuery({
        queryKey: ['clip', user.uid, clipId],
        queryFn: () => getClip(user, clipId),
        enabled: !!user,
        staleTime: staleTime,
    });
}

const getUserInfo = async (user: User | null) => {
    console.log("GETTING USER INFO AGAIN");

    const idToken = await user?.getIdToken();

    const response = await fetch("https://tapework-6sddqqy7.uc.gateway.dev/get-user", {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${idToken}`,
        },
    });
    return response.json();
}

export function useUserInfo(user: User | null, enabled = true) {
    return useQuery({
        queryKey: ['userInfo', user?.uid],
        queryFn: () => getUserInfo(user),
        enabled: !!user,
        staleTime: staleTime,
    });
}

const getArtistClips = async (user: User | null, artistId: string) => {
    console.log("GETTING ARTIST CLIPS artistId: ", artistId);

    const idToken = await user?.getIdToken();

    const response = await fetch(`https://tapework-6sddqqy7.uc.gateway.dev/get-artist-clips?artistId=${artistId}`, {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${idToken}`,
        },
    });
    return response.json();
}

export function useArtistClips(user: User | null, artistId: string, enabled = true) {
    return useQuery({
        queryKey: ['artistClips', user?.uid, artistId],
        queryFn: () => getArtistClips(user, artistId),
        enabled: !!user,
        staleTime: staleTime,
    });
}