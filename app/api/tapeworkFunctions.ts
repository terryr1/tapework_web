import { useQuery } from "@tanstack/react-query";
import { User } from "firebase/auth";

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
        staleTime: Infinity,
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
        staleTime: Infinity,
    });
}