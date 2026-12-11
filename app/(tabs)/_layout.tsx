import { useAuthUser } from '@/services/firebase';
import { Redirect, Tabs } from 'expo-router';
import { User } from 'firebase/auth';
import { View } from 'react-native';
import { isProfileComplete, useUserInfo } from '../api/tapeworkFunctions';
import { TabBarContext, TapeTabBar } from '../components/tabBar';

// Feed (default) | Liked | You. Each tab stays mounted while you switch, so
// the feed keeps its place.
export default function TabsLayout() {
    // Every tab needs a signed-in user. Wait for Firebase to restore a saved
    // sign-in before showing them; signed out goes to the sign-in page.
    const user = useAuthUser();
    if (user === 'loading') {
        return <View style={{ flex: 1, backgroundColor: 'rgb(10,10,10)' }} />;
    }
    if (!user) {
        return <Redirect href="/pages/auth" />;
    }
    return <SignedInTabs user={user} />;
}

function SignedInTabs({ user }: { user: User }) {
    // Signed in but setup never finished (no name or handle, e.g. the app
    // closed during it): back to setup. The tabs show meanwhile, so a
    // finished account never waits on this.
    const { data: userInfo } = useUserInfo(user);
    if (userInfo && !isProfileComplete(userInfo)) {
        return <Redirect href="/pages/auth" />;
    }

    return (
        <TabBarContext.Provider value={true}>
            <Tabs
                initialRouteName="feed"
                tabBar={(props) => <TapeTabBar {...props} />}
                screenOptions={{
                    headerShown: false,
                    // The bar floats over the screen, so screens fill the whole height
                    tabBarStyle: { position: 'absolute' },
                    sceneStyle: { backgroundColor: 'rgb(10,10,10)' },
                }}
            >
                <Tabs.Screen name="feed" />
                <Tabs.Screen name="liked" />
                <Tabs.Screen name="me" />
            </Tabs>
        </TabBarContext.Provider>
    );
}
