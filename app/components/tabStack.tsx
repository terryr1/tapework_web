import { Stack } from 'expo-router';
import { primaryColor } from '../constants';

/**
 * The page stack inside one tab: the tab's main page, plus the artist page
 * and recorder opened from it. They open inside the tab, so the tab bar
 * stays, and going back returns to where you were in that tab.
 * Same look as the app's root stack: no header, no slide animation.
 */
export default function TabStack() {
    return (
        <Stack
            screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: primaryColor },
                animation: 'none',
            }}
        />
    );
}
