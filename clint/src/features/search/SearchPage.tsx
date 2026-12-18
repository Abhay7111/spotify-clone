import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toArtist, toTrack, useApp, type ApiArtist, type ApiPlaylist, type ApiSong, type Artist, type Playlist, type Track } from '../../app/AppContext';
import { ArtistCard } from '../../components/ArtistCard';
import { TrackCard } from '../../components/TrackCard';
import { AddToPlaylistButton } from '../../components/AddToPlaylistButton';
import { apiRequest } from '../../services/api';

type BrowseMood = { _id: string; name: string; query: string; color: string; image: string };
type SearchType = 'all' | 'songs' | 'artists' | 'playlists';
const searchTypeFromParam = (value: string | null): SearchType => value === 'songs' || value === 'artists' || value === 'playlists' ? value : 'all';
const toPlaylist = (playlist: ApiPlaylist): Playlist => ({
  id: playlist._id,
  name: playlist.name,
  songIds: playlist.songs.map((song) => song._id),
  isPublic: playlist.isPublic,
  ownerName: typeof playlist.owner === 'string' ? undefined : playlist.owner?.artistName || playlist.owner?.username,
});

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') || '');
  const [type, setType] = useState<SearchType>(searchTypeFromParam(params.get('type')));
  const { playTrack, token, serverTracks, serverArtists, publicPlaylists, catalogLoading, catalogError } = useApp();
  const normalized = query.trim().toLowerCase();
  const [remoteReady, setRemoteReady] = useState(false);
  const [remoteSongs, setRemoteSongs] = useState<Track[]>([]);
  const [remoteArtists, setRemoteArtists] = useState<Artist[]>([]);
  const [remotePlaylists, setRemotePlaylists] = useState<Playlist[]>([]);
  const [searchError, setSearchError] = useState('');
  const [moods, setMoods] = useState<BrowseMood[]>([]);
  const [moodError, setMoodError] = useState('');
  const [moodsLoading, setMoodsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiRequest<{ moods: BrowseMood[] }>('/moods')
      .then(({ moods: browseMoods }) => { if (active) setMoods(browseMoods); })
      .catch((error: unknown) => { if (active) setMoodError(error instanceof Error ? error.message : 'Browse moods could not be loaded.'); })
      .finally(() => { if (active) setMoodsLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setRemoteSongs([]);
    setRemoteArtists([]);
    setRemotePlaylists([]);
    if (!normalized) {
      setRemoteReady(false);
      setSearchError('');
      return () => { active = false; };
    }

    setRemoteReady(false);
    setSearchError('');
    const encodedQuery = encodeURIComponent(query.trim());
    const timer = window.setTimeout(() => {
      const songsRequest = type === 'all' || type === 'songs'
        ? apiRequest<{ songs: ApiSong[] }>(`/songs?q=${encodedQuery}`, {}, token)
        : Promise.resolve({ songs: [] });
      const artistsRequest = type === 'all' || type === 'artists'
        ? apiRequest<{ artists: ApiArtist[] }>(`/users/artists?q=${encodedQuery}`, {}, token)
        : Promise.resolve({ artists: [] });
      const playlistsRequest = type === 'all' || type === 'playlists'
        ? apiRequest<{ playlists: ApiPlaylist[] }>(`/playlists/public?q=${encodedQuery}`, {}, token)
        : Promise.resolve({ playlists: [] });

      Promise.all([songsRequest, artistsRequest, playlistsRequest])
        .then(([songResult, artistResult, playlistResult]) => {
          if (!active) return;
          setRemoteSongs(songResult.songs.map(toTrack));
          setRemoteArtists(artistResult.artists.map(toArtist));
          setRemotePlaylists(playlistResult.playlists.map(toPlaylist));
          setRemoteReady(true);
          setSearchError('');
        })
        .catch((error: unknown) => {
          if (active) setSearchError(error instanceof Error ? error.message : 'Search could not reach the server.');
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [normalized, query, token, type]);

  const results = useMemo(() => normalized ? (remoteReady ? remoteSongs : []) : serverTracks, [normalized, remoteReady, remoteSongs, serverTracks]);
  const artistResults = normalized ? (remoteReady ? remoteArtists : []) : serverArtists;
  const playlistResults = normalized ? (remoteReady ? remotePlaylists : []) : publicPlaylists;
  const updateQuery = (value: string) => {
    setQuery(value);
    setParams(value ? { q: value, type } : { type });
  };
  const selectType = (nextType: SearchType) => {
    setType(nextType);
    setParams(query ? { q: query, type: nextType } : { type: nextType });
  };

  return (
    <div className="search-page">
      <div className="search-head">
        <p className="eyebrow">FIND YOUR NEXT FAVORITE</p>
        <h1>Search the good stuff.</h1>
        <label className="search-field">
          <i className="ri-search-line" />
          <input value={query} onChange={(event) => updateQuery(event.target.value)} placeholder="Songs, artists, playlists..." autoFocus maxLength={100} />
          <kbd>ESC</kbd>
          {query && <button className="icon-button" aria-label="Clear search" onClick={() => updateQuery('')}><i className="ri-close-line" /></button>}
        </label>
      </div>
      <div className="filter-tabs">
        <button className={type === 'all' ? 'active' : ''} onClick={() => selectType('all')}>Everything</button>
        <button className={type === 'songs' ? 'active' : ''} onClick={() => selectType('songs')}>Songs</button>
        <button className={type === 'artists' ? 'active' : ''} onClick={() => selectType('artists')}>Artists</button>
        <button className={type === 'playlists' ? 'active' : ''} onClick={() => selectType('playlists')}>Playlists</button>
      </div>
      {catalogError && !normalized && type !== 'playlists' && <p className="form-error"><i className="ri-error-warning-line" /> {catalogError}</p>}

      {normalized ? (
        <div className="search-results">
          {searchError && <p className="form-error"><i className="ri-error-warning-line" /> {searchError}</p>}
          {(type === 'all' || type === 'songs') && <section className="content-section">
            <div className="section-heading"><div><p className="eyebrow">IN THE GROOVE</p><h2>Songs</h2></div><span className="result-count">{results.length} found</span></div>
            {results.length ? <div className="search-song-list">{results.map((track) => <div className="search-song" key={track.id}>
              {track.cover ? <img src={track.cover} alt="" /> : <span className="artwork-placeholder"><i className="ri-music-2-line" /></span>}
              <button className="song-play" aria-label={`Play ${track.title}`} onClick={() => playTrack(track)}><i className="ri-play-fill" /></button>
              <div className="song-copy"><strong>{track.title}</strong>{track.createdByAdmin ? <span>{track.artist}</span> : <Link to={`/artist/${track.artistId}`}>{track.artist}</Link>}</div>
              <span className="song-duration">{track.duration}</span>
              <AddToPlaylistButton track={track} compact />
            </div>)}</div> : <p className="empty-note">{searchError ? 'Search is unavailable until the library server is reachable.' : remoteReady ? 'No songs found. Try a different search.' : 'Searching the library...'}</p>}
          </section>}
          {(type === 'all' || type === 'artists') && <section className="content-section">
            <div className="section-heading"><div><p className="eyebrow">PEOPLE BEHIND THE MUSIC</p><h2>Artists</h2></div><span className="result-count">{artistResults.length} found</span></div>
            {artistResults.length ? <div className="artist-grid">{artistResults.map((artist) => <ArtistCard key={artist.id} artist={artist} />)}</div> : <p className="empty-note">No artists found. Try searching a song title instead.</p>}
          </section>}
          {(type === 'all' || type === 'playlists') && <section className="content-section">
            <div className="section-heading"><div><p className="eyebrow">MADE TO BE SHARED</p><h2>Public playlists</h2></div><span className="result-count">{playlistResults.length} found</span></div>
            {playlistResults.length ? <div className="playlist-grid">{playlistResults.map((playlist) => <Link className="playlist-card" to={`/playlists/${playlist.id}`} key={playlist.id}>
              <span className="playlist-card-art"><i className="ri-play-list-2-line" /></span>
              <span><strong>{playlist.name}</strong><small>By {playlist.ownerName || 'Community'} · {playlist.songIds.length} songs</small></span>
              <i className="ri-arrow-right-line" />
            </Link>)}</div> : <p className="empty-note">{searchError ? 'Playlist search is unavailable until the library server is reachable.' : remoteReady ? 'No public playlists found. Try a different search.' : 'Searching public playlists...'}</p>}
          </section>}
        </div>
      ) : (
        <>
          {type === 'all' && <section className="content-section genres-section">
            <div className="section-heading"><div><p className="eyebrow">TAKE A DIFFERENT PATH</p><h2>Browse by mood</h2></div></div>
            {moodError && <p className="form-error">{moodError}</p>}
            {moods.length ? <div className="genre-grid">{moods.map((mood) => <button className="mood-card" key={mood._id} style={{ backgroundColor: mood.color }} onClick={() => updateQuery(mood.query)} aria-label={`Browse ${mood.name} music`}>
              <span>{mood.name}</span><img src={mood.image} alt="" loading="lazy" /><i className="ri-arrow-right-up-line" aria-hidden="true" />
            </button>)}</div> : !moodsLoading && !moodError && <p className="empty-note">Browse moods will appear here.</p>}
          </section>}
          {(type === 'all' || type === 'songs') && <section className="content-section">
            <div className="section-heading"><div><p className="eyebrow">FROM THE COMMUNITY</p><h2>Songs</h2></div></div>
            {catalogError ? <p className="form-error">{catalogError}</p> : serverTracks.length ? <div className="track-grid">{serverTracks.slice(0, 6).map((track) => <TrackCard key={track.id} track={track} />)}</div> : !catalogLoading && <p className="empty-note">No songs have been shared yet.</p>}
          </section>}
          {(type === 'all' || type === 'artists') && <section className="content-section">
            <div className="section-heading"><div><p className="eyebrow">PEOPLE BEHIND THE MUSIC</p><h2>Artists</h2></div></div>
            {catalogError ? <p className="form-error">{catalogError}</p> : serverArtists.length ? <div className="artist-grid">{serverArtists.slice(0, 4).map((artist) => <ArtistCard key={artist.id} artist={artist} />)}</div> : !catalogLoading && <p className="empty-note">No artists have been shared yet.</p>}
          </section>}
          {(type === 'all' || type === 'playlists') && <section className="content-section">
            <div className="section-heading"><div><p className="eyebrow">MADE TO BE SHARED</p><h2>Public playlists</h2></div></div>
            {playlistResults.length ? <div className="playlist-grid">{playlistResults.map((playlist) => <Link className="playlist-card" to={`/playlists/${playlist.id}`} key={playlist.id}>
              <span className="playlist-card-art"><i className="ri-play-list-2-line" /></span>
              <span><strong>{playlist.name}</strong><small>By {playlist.ownerName || 'Community'} · {playlist.songIds.length} songs</small></span>
              <i className="ri-arrow-right-line" />
            </Link>)}</div> : <p className="empty-note">No public playlists have been shared yet.</p>}
          </section>}
        </>
      )}
    </div>
  );
}
