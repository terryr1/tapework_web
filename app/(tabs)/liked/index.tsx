import Artist from '../../pages/artist';

// The signed-in user's liked songs, laid out like an artist page
export default function LikedTab() {
    return <Artist mode="liked" inTab />;
}
