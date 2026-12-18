import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, type Track } from '../app/AppContext';

export function AddToPlaylistButton({ track, compact = false }: { track: Track; compact?: boolean }) {
  const { playlists, addTrackToPlaylist } = useApp();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  const addToPlaylist = async (playlistId: string) => {
    try {
      await addTrackToPlaylist(playlistId, track.id);
      setOpen(false);
      setError('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Track could not be saved to this playlist.');
    }
  };

  return (
    <div className="playlist-picker">
      <button
        className={compact ? 'icon-button playlist-picker-trigger' : 'small-outline-button playlist-picker-trigger'}
        type="button"
        aria-label={`Add ${track.title} to a playlist`}
        title="Add to playlist"
        aria-expanded={open}
        onClick={() => { setOpen((previous) => !previous); setError(''); }}
      >
        <i className="ri-play-list-add-line" />{!compact && 'Add to playlist'}
      </button>
      {open && <div className="playlist-picker-menu" role="menu" aria-label="Choose a playlist">
        <strong>Add to playlist</strong>
        {playlists.length ? playlists.map((playlist) => {
          const alreadyAdded = playlist.songIds.includes(track.id);
          return <button
            type="button"
            role="menuitem"
            key={playlist.id}
            disabled={alreadyAdded}
            onClick={() => addToPlaylist(playlist.id)}
          >
            <span>{playlist.name}</span>
            <i className={alreadyAdded ? 'ri-check-line' : 'ri-add-line'} />
          </button>;
        }) : <span className="playlist-picker-empty">Create a playlist to keep this song.</span>}
        {!playlists.length && <Link to="/library" onClick={() => setOpen(false)}>Create playlist <i className="ri-arrow-right-line" /></Link>}
        {error && <span className="playlist-picker-error" role="alert">{error}</span>}
      </div>}
    </div>
  );
}
