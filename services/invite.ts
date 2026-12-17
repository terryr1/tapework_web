import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * A shared tape link opened before the person was signed in (or finished
 * setting up their profile). It's kept here, and opened right after, so
 * signing up in the middle of a link doesn't lose it.
 */
const KEY = 'pendingInvite';

export type PendingInvite = { id: string; code?: string };

export const savePendingInvite = (invite: PendingInvite) =>
    AsyncStorage.setItem(KEY, JSON.stringify(invite)).catch(() => { });

/** The saved link, which is cleared as it's returned */
export async function takePendingInvite(): Promise<PendingInvite | null> {
    try {
        const saved = await AsyncStorage.getItem(KEY);
        if (!saved) return null;
        await AsyncStorage.removeItem(KEY);
        const invite = JSON.parse(saved);
        return typeof invite?.id === 'string' ? invite : null;
    } catch {
        return null;
    }
}

/** The in-app path that opens a shared tape link */
export const invitePath = (invite: PendingInvite) =>
    `/t/${encodeURIComponent(invite.id)}${invite.code ? `?i=${encodeURIComponent(invite.code)}` : ''}`;
