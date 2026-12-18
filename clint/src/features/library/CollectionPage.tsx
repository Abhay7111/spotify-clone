import { Link } from 'react-router-dom';
import { useApp } from '../../app/AppContext';
import { TrackCard } from '../../components/TrackCard';

export function CollectionPage({ type }: { type: 'liked' | 'history' }) {
  const { savedTrackIds, history, serverTracks, uploadedTracks, playTrack } = useApp();
  const allTracks = [...new Map([...serverTracks, ...uploadedTracks].map((track) => [track.id, track])).values()];
  const tracks = type === 'liked'
    ? allTracks.filter((track) => savedTrackIds.includes(track.id))
    : history;
  const count = type === 'liked' ? savedTrackIds.length : tracks.length;
  const isLiked = type === 'liked';
  const title = isLiked ? 'Liked songs' : 'Listening history';

  return <div className="collection-page">
    <Link className="text-link" to="/library"><i className="ri-arrow-left-line" /> Your library</Link>
    <section className={`collection-hero ${isLiked ? 'liked-collection-hero' : 'history-collection-hero'}`}>
      <span className="collection-hero-art"><i className={isLiked ? 'ri-heart-fill' : 'ri-time-line'} /></span>
      <div>
        <p className="eyebrow">{isLiked ? 'YOUR FAVORITES' : 'YOUR RECENT LISTENS'}</p>
        <h1>{title}</h1>
        <p>{count} {count === 1 ? 'song' : 'songs'}</p>
      </div>
      {tracks.length > 0 && <button className="play-button" aria-label={`Play ${title}`} onClick={() => playTrack(tracks[0], tracks)}><i className="ri-play-fill" /></button>}
    </section>
    {tracks.length
      ? <div className="track-grid collection-track-grid">{tracks.map((track) => <TrackCard key={track.id} track={track} queue={tracks} />)}</div>
      : <div className="empty-panel"><i className={isLiked ? 'ri-heart-line' : 'ri-time-line'} /><strong>{isLiked ? 'A home for your favorites.' : 'Your listening history is ready when you are.'}</strong><span>{isLiked ? 'Tap the heart on any song to keep it here.' : 'Play a song and it will appear here.'}</span><Link className="text-link" to="/search">Discover music <i className="ri-arrow-right-line" /></Link></div>}
  </div>;
}
