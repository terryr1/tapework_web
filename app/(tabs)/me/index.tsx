import { getAuth } from 'firebase/auth';
import Artist from '../../pages/artist';

// The signed-in user's own artist page
export default function MeTab() {
    const uid = getAuth().currentUser?.uid;
    return <Artist artistId={uid} inTab />;
}
