import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toArtist, toTrack, useApp, type ApiArtist, type ApiSong, type Artist, type Track } from '../../app/AppContext';
import { ArtistCard } from '../../components/ArtistCard';
import { TrackCard } from '../../components/TrackCard';
import { apiRequest } from '../../services/api';

const genres = [
  { name: 'Indie & alternative', color: '#b67c5c', image: 'photo-1470225620780-dba8ba36b745' },
  { name: 'For a slow morning', color: '#829283', image: 'photo-1470252649378-9c29740c9fa8' },
  { name: 'Electronic', color: '#766b88', image: 'photo-1519608487953-e999c86e7455' },
  { name: 'Jazz & blues', color: '#b28c5e', image: 'photo-1511192336575-5a79af67a629' },
  { name: 'Folk stories', color: '#6f8b92', image: 'photo-1441974231531-c6227db76b6e' },
  { name: 'Fresh finds', color: '#967d8a', image: 'photo-1500530855697-b586d89ba3ee' },
];

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') || '');
  const [type, setType] = useState<'all' | 'songs' | 'artists'>((params.get('type') as 'all' | 'songs' | 'artists') || 'all');
  const { playTrack, token, serverTracks, serverArtists, catalogLoading, catalogError } = useApp();
  const normalized = query.trim().toLowerCase();
  const [remoteReady, setRemoteReady] = useState(false);
  const [remoteSongs, setRemoteSongs] = useState<Track[]>([]);
  const [remoteArtists, setRemoteArtists] = useState<Artist[]>([]);
  const [searchError, setSearchError] = useState('');
  useEffect(() => {
    setRemoteSongs([]);
    setRemoteArtists([]);
    if (!normalized) { setRemoteReady(false); setSearchError(''); return; }
    setRemoteReady(false);
    setSearchError('');
    const timer = window.setTimeout(() => {
      Promise.all([
        apiRequest<{ songs: ApiSong[] }>(`/songs?q=${encodeURIComponent(query.trim())}`, {}, token),
        apiRequest<{ artists: ApiArtist[] }>(`/users/artists?q=${encodeURIComponent(query.trim())}`, {}, token),
      ]).then(([songResult, artistResult]) => {
        setRemoteSongs(songResult.songs.map(toTrack));
        setRemoteArtists(artistResult.artists.map(toArtist));
        setRemoteReady(true);
        setSearchError('');
      }).catch((error: unknown) => setSearchError(error instanceof Error ? error.message : 'Search could not reach the server.'));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [normalized, query, token]);
  const results = useMemo(() => normalized ? (remoteReady ? remoteSongs : []) : serverTracks, [normalized, remoteReady, remoteSongs, serverTracks]);
  const artistResults = normalized ? (remoteReady ? remoteArtists : []) : serverArtists;
  const updateQuery = (value: string) => { setQuery(value); setParams(value ? { q: value, type } : { type }); };
  return (
    <div className="search-page">
      <div className="search-head"><p className="eyebrow">FIND YOUR NEXT FAVORITE</p><h1>Search the good stuff.</h1><label className="search-field"><i className="ri-search-line" /><input value={query} onChange={(event) => updateQuery(event.target.value)} placeholder="Songs, artists, little obsessions..." autoFocus /><kbd>ESC</kbd>{query && <button className="icon-button" aria-label="Clear search" onClick={() => updateQuery('')}><i className="ri-close-line" /></button>}</label></div>
      <div className="filter-tabs"><button className={type === 'all' ? 'active' : ''} onClick={() => { setType('all'); setParams(query ? { q: query, type: 'all' } : { type: 'all' }); }}>Everything</button><button className={type === 'songs' ? 'active' : ''} onClick={() => { setType('songs'); setParams(query ? { q: query, type: 'songs' } : { type: 'songs' }); }}>Songs</button><button className={type === 'artists' ? 'active' : ''} onClick={() => { setType('artists'); setParams(query ? { q: query, type: 'artists' } : { type: 'artists' }); }}>Artists</button></div>
      {catalogError && !normalized && <p className="form-error"><i className="ri-error-warning-line" /> {catalogError}</p>}
      {normalized ? <div className="search-results">{searchError && <p className="form-error"><i className="ri-error-warning-line" /> {searchError}</p>}
        {type !== 'artists' && <section className="content-section"><div className="section-heading"><div><p className="eyebrow">IN THE GROOVE</p><h2>Songs</h2></div><span className="result-count">{results.length} found</span></div>{results.length ? <div className="search-song-list">{results.map((track) => <div className="search-song" key={track.id}>{track.cover ? <img src={track.cover} alt="" /> : <span className="artwork-placeholder"><i className="ri-music-2-line" /></span>}<button className="song-play" aria-label={`Play ${track.title}`} onClick={() => playTrack(track)}><i className="ri-play-fill" /></button><div className="song-copy"><strong>{track.title}</strong>{track.createdByAdmin ? <span>{track.artist}</span> : <Link to={`/artist/${track.artistId}`}>{track.artist}</Link>}</div><span className="song-duration">{track.duration}</span><button className="icon-button" aria-label="More options"><i className="ri-more-fill" /></button></div>)}</div> : <p className="empty-note">{searchError ? 'Search is unavailable until the library server is reachable.' : remoteReady ? 'No songs found. Try a different search.' : 'Searching the library...'}</p>}</section>}
        {type !== 'songs' && <section className="content-section"><div className="section-heading"><div><p className="eyebrow">PEOPLE BEHIND THE MUSIC</p><h2>Artists</h2></div><span className="result-count">{artistResults.length} found</span></div>{artistResults.length ? <div className="artist-grid">{artistResults.map((artist) => <ArtistCard key={artist.id} artist={artist} />)}</div> : <p className="empty-note">No artists found. Try searching a song title instead.</p>}</section>}
      </div> : <><section className="content-section genres-section"><div className="section-heading"><div><p className="eyebrow">TAKE A DIFFERENT PATH</p><h2>Browse by mood</h2></div></div><div className="genre-grid">{genres.map((genre) => <button key={genre.name} style={{ backgroundColor: genre.color }} onClick={() => updateQuery(genre.name.split(' ')[0])}><span>{genre.name}</span><img src={`https://images.unsplash.com/${genre.image}?auto=format&fit=crop&w=250&q=80`} alt="" loading="lazy" /></button>)}</div></section><section className="content-section"><div className="section-heading"><div><p className="eyebrow">FROM THE COMMUNITY</p><h2>Songs and artists</h2></div></div>{catalogError ? <p className="form-error">{catalogError}</p> : serverTracks.length || serverArtists.length ? <><div className="track-grid">{serverTracks.slice(0, 6).map((track) => <TrackCard key={track.id} track={track} />)}</div><div className="artist-grid">{serverArtists.slice(0, 4).map((artist) => <ArtistCard key={artist.id} artist={artist} />)}</div></> : !catalogLoading && <p className="empty-note">No songs or artists have been shared yet.</p>}</section></>}
    </div>
  );
}
