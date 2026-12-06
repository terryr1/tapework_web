import { useAuthUser } from '@/services/firebase';
import { Redirect } from 'expo-router';
import { View } from 'react-native';

// Launch screen: once Firebase has restored any saved sign-in, go to the
// feed if signed in, or the sign-in page if not. Until then, just black, so
// a signed-in user doesn't flash through the sign-in page.
export default function HomeScreen() {
  const user = useAuthUser();

  if (user === 'loading') {
    return <View style={{ flex: 1, backgroundColor: 'rgb(10,10,10)' }} />;
  }
  return <Redirect href={user ? '/feed' : '/pages/auth'} />;
}
