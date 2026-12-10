import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { FIREBASE_CONFIG } from './env';
import { useEffect, useState } from 'react';
import {
    Auth,
    getAuth,
    initializeAuth,
    onAuthStateChanged,
    User,
    // Only in Firebase's React Native build, which Metro picks through the
    // package's "react-native" export. TypeScript reads the web types, which
    // don't list it.
    // @ts-ignore
    getReactNativePersistence,
} from 'firebase/auth';

// Beta or production (services/env.ts)
const firebaseConfig = FIREBASE_CONFIG;

// Imported first by app/_layout.tsx, so this runs before any screen calls
// getAuth(). Guarded so a fast refresh doesn't initialize twice.
export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

const createAuth = (): Auth => {
    try {
        // Keeps the signed-in user on the phone, so reopening the app doesn't
        // ask to sign in again. Without this, auth only lives in memory.
        return initializeAuth(firebaseApp, {
            persistence: getReactNativePersistence(AsyncStorage),
        });
    } catch {
        // Already initialized (fast refresh)
        return getAuth(firebaseApp);
    }
};

export const auth = createAuth();

/**
 * The signed-in user, once Firebase has finished restoring any saved
 * sign-in. 'loading' until then (on launch `auth.currentUser` is briefly
 * null even for a signed-in user), then the user or null.
 */
export function useAuthUser(): User | null | 'loading' {
    const [user, setUser] = useState<User | null | 'loading'>(
        auth.currentUser ?? 'loading'
    );
    useEffect(() => onAuthStateChanged(auth, setUser), []);
    return user;
}
