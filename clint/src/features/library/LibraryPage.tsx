import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../app/AppContext';
import { TrackCard } from '../../components/TrackCard';

export function LibraryPage() {
  const { token, savedTrackIds, history, followedIds, uploadedTracks, serverTracks, playTrack, playlists, publicPlaylists, addPlaylist } = useApp();
  const [playlistName, setPlaylistName] = useState('');
  const [makePublic, setMakePublic] = useState(false);
  const [playlistError, setPlaylistError] = useState('');
  const [creating, setCreating] = useState(false);
  const allTracks = [...new Map([...serverTracks, ...uploadedTracks].map((track) => [track.id, track])).values()];
  const liked = allTracks.filter((track) => savedTrackIds.includes(track.id));
  const createPlaylist = async (event: FormEvent) => {
    event.preventDefault();
    if (!playlistName.trim()) return;
    setCreating(true);
    try {
      await addPlaylist(playlistName.trim(), makePublic);
      setPlaylistName('');
      setMakePublic(false);
      setPlaylistError('');
    } catch (error) {
      setPlaylistError(error instanceof Error ? error.message : 'Playlist could not be created.');
    } finally {
      setCreating(false);
    }
  };
  return (
    <div className="library-page">
      <div className="page-intro"><p className="eyebrow">YOUR SPACE, YOUR SOUND</p><h1>Your library.</h1><p>All the songs and people you've kept close.</p></div>
      <div className="library-tabs"><button className="active">Playlists</button><button>Artists</button><button>Albums</button></div>
      <div className="library-feature-grid">
        <button className="liked-feature" onClick={() => liked[0] && playTrack(liked[0])}><span className="liked-art"><i className="ri-heart-fill" /></span><span className="liked-copy"><small>PLAYLIST</small><strong>Liked songs</strong><small>{liked.length} songs</small></span><i className="ri-play-fill feature-play" /></button>
        <Link className="library-feature history-feature" to="/settings"><span className="feature-icon"><i className="ri-time-line" /></span><span><small>YOUR LISTENING HISTORY</small><strong>Back to the good bits</strong><small>{history.length} recently played</small></span></Link>
      </div>
      <section className="content-section"><div className="section-heading"><div><p className="eyebrow">MAKE A PLACE FOR IT</p><h2>Your playlists</h2></div></div><form className="playlist-create" onSubmit={createPlaylist}><input value={playlistName} onChange={(event) => setPlaylistName(event.target.value)} placeholder="Name a playlist..." aria-label="New playlist name" maxLength={80} />{token && <label className="checkbox-field playlist-public-toggle"><input type="checkbox" checked={makePublic} onChange={(event) => setMakePublic(event.target.checked)} /><span>Make public</span></label>}<button className="small-outline-button" type="submit" disabled={creating}><i className={creating ? 'ri-loader-4-line upload-spinner' : 'ri-add-line'} /> {creating ? 'Creating...' : 'Create playlist'}</button></form>{token && <p className="playlist-visibility-hint">Playlists are private by default. Change visibility anytime.</p>}{playlistError && <p className="form-error">{playlistError}</p>}{playlists.length > 0 && <div className="playlist-grid">{playlists.map((playlist) => { const playlistTracks = allTracks.filter((track) => playlist.songIds.includes(track.id)); return <Link className="playlist-card" to={`/playlists/${playlist.id}`} key={playlist.id}><span className="playlist-card-art">{playlistTracks[0]?.cover ? <img src={playlistTracks[0].cover} alt="" /> : <i className="ri-play-list-2-line" />}</span><span><strong>{playlist.name}</strong><small>{playlist.songIds.length} {playlist.songIds.length === 1 ? 'song' : 'songs'}{playlist.isPublic ? ' · Public' : ''}</small></span><i className="ri-arrow-right-line" /></Link>; })}</div>}{!playlists.length && <p className="empty-note">Create a playlist, then add songs from their song menus.</p>}</section>
      {publicPlaylists.length > 0 && <section className="content-section"><div className="section-heading"><div><p className="eyebrow">SHARED WITH EVERYONE</p><h2>Public playlists</h2></div></div><div className="playlist-grid">{publicPlaylists.map((playlist) => { const playlistTracks = allTracks.filter((track) => playlist.songIds.includes(track.id)); return <Link className="playlist-card" to={`/playlists/${playlist.id}`} key={playlist.id}><span className="playlist-card-art">{playlistTracks[0]?.cover ? <img src={playlistTracks[0].cover} alt="" /> : <i className="ri-play-list-2-line" />}</span><span><strong>{playlist.name}</strong><small>By {playlist.ownerName || 'Community'} · {playlist.songIds.length} songs</small></span><i className="ri-arrow-right-line" /></Link>; })}</div></section>}
      <section className="content-section"><div className="section-heading"><div><p className="eyebrow">KEEP CLOSE</p><h2>Liked songs</h2></div></div>{liked.length ? <div className="track-grid">{liked.map((track) => <TrackCard key={track.id} track={track} />)}</div> : <div className="empty-panel"><i className="ri-heart-line" /><strong>A home for your favorites.</strong><span>Tap the heart on any song to keep it here.</span><Link className="text-link" to="/search">Find something to love <i className="ri-arrow-right-line" /></Link></div>}</section>
      <section className="content-section"><div className="section-heading"><div><p className="eyebrow">YOUR EARLIER LISTENS</p><h2>Recently played</h2></div></div>{history.length ? <div className="track-grid">{history.slice(0, 8).map((track) => <TrackCard key={track.id} track={track} />)}</div> : <p className="empty-note">Your listening history will find its way here.</p>}</section>
      <div className="library-footnote"><i className="ri-user-heart-line" /> You’re following {followedIds.length} artists. <Link to="/search?type=artists">Find more people to follow <i className="ri-arrow-right-line" /></Link></div>
    </div>
  );
}
