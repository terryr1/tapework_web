import { useAuthUser } from '@/services/firebase';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { isSetupDoneHere } from './api/tapeworkFunctions';

// Launch screen: once Firebase has restored any saved sign-in, go to the
// feed if signed in with a finished account, or the sign-in page otherwise.
// An account whose setup isn't known to be finished on this phone opens on
// the sign-in page, which checks the profile and goes on to setup (or the
// feed), so an unfinished account never flashes the feed first. Until then,
// just black, so a signed-in user doesn't flash through the sign-in page.
export default function HomeScreen() {
  const user = useAuthUser();
  const [setupDone, setSetupDone] = useState<boolean | null>(null);

  useEffect(() => {
    if (user === 'loading') return;
    if (!user) {
      setSetupDone(false);
      return;
    }
    let current = true;
    setSetupDone(null);
    isSetupDoneHere(user.uid).then((done) => current && setSetupDone(done));
    return () => { current = false; };
  }, [user === 'loading' ? 'loading' : user?.uid ?? null]);

  if (user === 'loading' || setupDone === null) {
    return <View style={{ flex: 1, backgroundColor: 'rgb(10,10,10)' }} />;
  }
  return <Redirect href={user && setupDone ? '/feed' : '/pages/auth'} />;
}
