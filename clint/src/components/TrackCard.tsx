import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, type Track } from '../app/AppContext';

export function TrackCard({ track, compact = false, queue }: { track: Track; compact?: boolean; queue?: Track[] }) {
  const { playTrack, currentTrack, savedTrackIds, toggleSaved, playlists, addTrackToPlaylist } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
  const [menuError, setMenuError] = useState('');
  const saved = savedTrackIds.includes(track.id);
  return (
    <article className={`track-card ${compact ? 'compact' : ''}`}>
      <div className="track-art">
        {track.cover ? <img src={track.cover} alt={`${track.title} cover`} loading="lazy" /> : <span className="artwork-placeholder"><i className="ri-music-2-line" /></span>}
        <button className="card-play play-button" aria-label={`Play ${track.title}`} onClick={() => playTrack(track, queue)}><i className={currentTrack?.id === track.id ? 'ri-pause-fill' : 'ri-play-fill'} /></button>
        <button className={`card-more icon-button ${menuOpen ? 'is-visible' : ''}`} aria-label={`Options for ${track.title}`} onClick={() => setMenuOpen((open) => !open)}><i className="ri-more-fill" /></button>
      </div>
      {menuOpen && <div className="track-menu"><button onClick={() => { toggleSaved(track.id); setMenuOpen(false); }}>{saved ? 'Remove from liked songs' : 'Save to liked songs'}</button><button onClick={() => setPlaylistMenuOpen((open) => !open)}>Add to playlist <i className="ri-arrow-right-s-line" /></button>{playlistMenuOpen && (playlists.length ? playlists.map((playlist) => <button key={playlist.id} onClick={async () => { try { await addTrackToPlaylist(playlist.id, track.id); setMenuOpen(false); setMenuError(''); } catch (error) { setMenuError(error instanceof Error ? error.message : 'Track could not be saved to this playlist.'); } }}>{playlist.name}</button>) : <span className="track-menu-empty">Create a playlist in Your library first.</span>)}{menuError && <span className="track-menu-error">{menuError}</span>}{!track.createdByAdmin && <Link to={`/artist/${track.artistId}`}>Go to artist</Link>}</div>}
      <div className="track-meta"><div className="track-title-row"><strong>{track.title}</strong>{saved && <i className="ri-heart-fill saved-indicator" />}</div>{track.createdByAdmin ? <span>{track.artist}</span> : <Link to={`/artist/${track.artistId}`}>{track.artist}</Link>}</div>
    </article>
  );
}
