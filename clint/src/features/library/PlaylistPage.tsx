import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toTrack, useApp, type ApiPlaylist, type Track } from '../../app/AppContext';
import { TrackCard } from '../../components/TrackCard';
import { apiRequest } from '../../services/api';

type PlaylistDetails = { name: string; isPublic: boolean; owner?: { username: string; artistName?: string } | string; tracks: Track[] };

export function PlaylistPage() {
  const { playlistId = '' } = useParams();
  const navigate = useNavigate();
  const { token, playlists, publicPlaylists, serverTracks, uploadedTracks, playTrack, repeatEnabled, setRepeatEnabled, shuffleEnabled, setShuffleEnabled, removeTrackFromPlaylist, updatePlaylistName, updatePlaylistVisibility, deletePlaylist } = useApp();
  const [details, setDetails] = useState<PlaylistDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const ownsPlaylist = playlists.some((playlist) => playlist.id === playlistId);
  const allTracks = [...new Map([...serverTracks, ...uploadedTracks].map((track) => [track.id, track])).values()];

  useEffect(() => {
    const saved = [...playlists, ...publicPlaylists].find((playlist) => playlist.id === playlistId);
    if (!/^[a-f\d]{24}$/i.test(playlistId)) {
      setDetails(saved ? {
        name: saved.name,
        isPublic: saved.isPublic ?? false,
        tracks: allTracks.filter((track) => saved.songIds.includes(track.id)),
      } : null);
      setError(saved ? '' : 'This playlist could not be found.');
      return;
    }

    let active = true;
    setLoading(true);
    setDetails(null);
    setError('');
    const loadPlaylist = async () => {
      try {
        let playlist: ApiPlaylist | undefined;
        if (token) {
          const { playlists: owned } = await apiRequest<{ playlists: ApiPlaylist[] }>('/playlists', {}, token);
          playlist = owned.find((item) => item._id === playlistId);
        }
        if (!playlist) {
          const { playlists: visible } = await apiRequest<{ playlists: ApiPlaylist[] }>('/playlists/public', {}, token);
          playlist = visible.find((item) => item._id === playlistId);
        }
        if (!playlist) throw new Error('Playlist not found.');
        if (active) setDetails({
          name: playlist.name,
          isPublic: playlist.isPublic,
          owner: playlist.owner,
          tracks: playlist.songs.map(toTrack),
        });
      } catch (requestError) {
        if (active) {
          setDetails(null);
          setError(requestError instanceof Error ? requestError.message : 'Playlist could not be loaded.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadPlaylist();
    return () => { active = false; };
  }, [playlistId, token, playlists, publicPlaylists, serverTracks, uploadedTracks]);

  useEffect(() => {
    if (details) setDraftName(details.name);
  }, [details?.name]);

  const ownerName = details?.owner && typeof details.owner !== 'string'
    ? details.owner.artistName || details.owner.username
    : undefined;

  const saveTitle = async (event: FormEvent) => {
    event.preventDefault();
    const name = draftName.trim();
    if (!name || !details) return;
    setSavingTitle(true);
    setError('');
    try {
      await updatePlaylistName(playlistId, name);
      setDetails((previous) => previous ? { ...previous, name } : previous);
      setEditingTitle(false);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Playlist name could not be updated.');
    } finally {
      setSavingTitle(false);
    }
  };

  const removeSong = async (track: Track) => {
    if (!details) return;
    setError('');
    try {
      await removeTrackFromPlaylist(playlistId, track.id);
      setDetails((previous) => previous ? { ...previous, tracks: previous.tracks.filter((item) => item.id !== track.id) } : previous);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Song could not be removed from the playlist.');
    }
  };

  const toggleVisibility = async () => {
    if (!details) return;
    const isPublic = !details.isPublic;
    setSavingVisibility(true);
    setError('');
    try {
      await updatePlaylistVisibility(playlistId, isPublic);
      setDetails((previous) => previous ? { ...previous, isPublic } : previous);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Playlist visibility could not be updated.');
    } finally {
      setSavingVisibility(false);
    }
  };

  const removePlaylist = async () => {
    if (!details || !window.confirm(`Delete "${details.name}"? This cannot be undone.`)) return;
    setDeleting(true);
    setError('');
    try {
      await deletePlaylist(playlistId);
      navigate('/library');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Playlist could not be deleted.');
      setDeleting(false);
    }
  };

  const toggleShuffle = () => {
    if (!details?.tracks.length) return;
    const enabled = !shuffleEnabled;
    setShuffleEnabled(enabled);
    const first = enabled ? details.tracks[Math.floor(Math.random() * details.tracks.length)] : details.tracks[0];
    playTrack(first, details.tracks);
  };

  return <div className="playlist-page">
    <Link className="text-link" to="/library"><i className="ri-arrow-left-line" /> Your library</Link>
    {error && <p className="form-error">{error}</p>}
    {loading && <p className="empty-note">Loading playlist...</p>}
    {details && <>
      <section className="playlist-detail-hero">
        <span className="playlist-detail-art"><i className="ri-play-list-2-line" /></span>
        <div className="playlist-detail-copy">
          <p className="eyebrow">{details.isPublic ? 'PUBLIC PLAYLIST' : 'YOUR PLAYLIST'}</p>
          {editingTitle && ownsPlaylist
            ? <form className="playlist-title-editor" onSubmit={saveTitle}><input aria-label="Playlist title" required maxLength={80} value={draftName} onChange={(event) => setDraftName(event.target.value)} /><button className="icon-button" aria-label="Save playlist title" disabled={savingTitle}><i className={savingTitle ? 'ri-loader-4-line upload-spinner' : 'ri-check-line'} /></button><button className="icon-button" type="button" aria-label="Cancel title edit" onClick={() => { setEditingTitle(false); setDraftName(details.name); }}><i className="ri-close-line" /></button></form>
            : <h1>{details.name}{ownsPlaylist && <button className="icon-button playlist-rename-button" aria-label="Rename playlist" onClick={() => setEditingTitle(true)}><i className="ri-edit-line" /></button>}</h1>}
          <p>{ownerName ? `By ${ownerName} · ` : ''}{details.tracks.length} {details.tracks.length === 1 ? 'song' : 'songs'}</p>
          {details.tracks.length > 0 && <div className="playlist-controls">
            <button className="play-button" aria-label="Play playlist" title="Play playlist" onClick={() => playTrack(details.tracks[0], details.tracks)}><i className="ri-play-fill" /></button>
            <button className={`small-outline-button ${shuffleEnabled ? 'is-active' : ''}`} aria-pressed={shuffleEnabled} onClick={toggleShuffle}><i className="ri-shuffle-line" /> Shuffle</button>
            <button className={`small-outline-button ${repeatEnabled ? 'is-active' : ''}`} aria-pressed={repeatEnabled} onClick={() => setRepeatEnabled(!repeatEnabled)}><i className="ri-repeat-line" /> Loop song</button>
          </div>}
          {ownsPlaylist && <div className="playlist-owner-actions">
            {token && <button className="small-outline-button" type="button" disabled={savingVisibility || deleting} onClick={toggleVisibility}><i className={savingVisibility ? 'ri-loader-4-line upload-spinner' : details.isPublic ? 'ri-eye-off-line' : 'ri-earth-line'} />{savingVisibility ? 'Saving...' : details.isPublic ? 'Make private' : 'Publish playlist'}</button>}
            <button className="small-outline-button danger-action" type="button" disabled={deleting || savingVisibility} onClick={removePlaylist}><i className={deleting ? 'ri-loader-4-line upload-spinner' : 'ri-delete-bin-line'} />{deleting ? 'Deleting...' : 'Delete playlist'}</button>
          </div>}
        </div>
      </section>
      {details.tracks.length ? <section className="content-section"><div className="section-heading"><div><p className="eyebrow">IN THIS PLAYLIST</p><h2>Pick a song</h2></div></div><div className="track-grid">{details.tracks.map((track) => <div className="playlist-track-item" key={track.id}><TrackCard track={track} queue={details.tracks} />{ownsPlaylist && <button className="playlist-track-remove" aria-label={`Remove ${track.title} from playlist`} title="Remove from playlist" onClick={() => removeSong(track)}><i className="ri-close-line" /></button>}</div>)}</div></section> : <div className="empty-panel"><i className="ri-music-2-line" /><strong>This playlist is waiting for its first song.</strong><span>Add songs from the options menu on any track.</span><Link className="text-link" to="/search">Explore music <i className="ri-arrow-right-line" /></Link></div>}
    </>}
  </div>;
}
