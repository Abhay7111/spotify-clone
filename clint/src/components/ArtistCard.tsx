import { Link } from 'react-router-dom';
import { useApp, type Artist } from '../app/AppContext';

export function ArtistCard({ artist }: { artist: Artist }) {
  const { followedIds, toggleFollow } = useApp();
  const followed = followedIds.includes(artist.id);
  return (
    <article className="artist-card">
      <Link to={`/artist/${artist.id}`} className="artist-image-link">{artist.image ? <img className="artist-image" src={artist.image} alt={artist.name} loading="lazy" /> : <span className="artist-image artist-avatar-placeholder"><i className="ri-user-line" /></span>}<span className="artist-play"><i className="ri-arrow-right-up-line" /></span></Link>
      <div className="artist-card-info"><Link className="artist-name" to={`/artist/${artist.id}`}>{artist.name}</Link><span className="artist-label">Artist · {artist.followers.toLocaleString()} followers</span><button className={`follow-button ${followed ? 'following' : ''}`} onClick={() => toggleFollow(artist.id)}>{followed ? 'Following' : 'Follow'}{followed && <i className="ri-check-line" />}</button></div>
    </article>
  );
}
