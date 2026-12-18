import { Link } from 'react-router-dom';
import { useApp } from '../../app/AppContext';
import { ArtistCard } from '../../components/ArtistCard';
import { TrackCard } from '../../components/TrackCard';

export function HomePage() {
  const { user, history, playTrack, serverTracks, serverArtists, catalogLoading, catalogError } = useApp();
  const greeting = new Intl.DateTimeFormat('en', { hour: 'numeric' }).format(new Date()).includes('AM') ? 'Good morning' : 'A good day for music';
  return (
    <div className="home-page">
      <section className="welcome-row">
        <div><p className="eyebrow"><span className="live-dot" /> A little more you, in every note</p><h1>{user ? `Welcome back, ${user.username}.` : greeting}<span className="heading-period">.</span></h1><p className="welcome-copy">Find your next favorite. And the people who made it.</p></div>
        <Link className="welcome-link" to="/search">Explore music <i className="ri-arrow-right-up-line" /></Link>
      </section>
      {catalogError && <p className="form-error"><i className="ri-error-warning-line" /> {catalogError}</p>}
      {serverTracks.length > 0 && <section className="quick-mix" aria-label="Songs from the library">
        {serverTracks.slice(0, 6).map((track) => <button className="mix-tile" key={track.id} onClick={() => playTrack(track)}>{track.cover ? <img src={track.cover} alt="" /> : <span className="artwork-placeholder"><i className="ri-music-2-line" /></span>}<span>{track.title}</span><i className="ri-play-fill" /></button>)}
      </section>}
      {history.length > 0 && <section className="content-section"><div className="section-heading"><div><p className="eyebrow">PICK UP WHERE YOU LEFT OFF</p><h2>Recently played</h2></div><Link to="/library">See all <i className="ri-arrow-right-line" /></Link></div><div className="track-grid">{history.slice(0, 4).map((track) => <TrackCard key={track.id} track={track} />)}</div></section>}
      <section className="content-section"><div className="section-heading"><div><p className="eyebrow">MADE BY PEOPLE, NOT ALGORITHMS</p><h2>Artists to know</h2></div><Link to="/search?type=artists">Discover artists <i className="ri-arrow-right-line" /></Link></div>{serverArtists.length ? <div className="artist-grid">{serverArtists.slice(0, 8).map((artist) => <ArtistCard key={artist.id} artist={artist} />)}</div> : !catalogLoading && <p className="empty-note">Artists shared by the community will appear here.</p>}</section>
      <section className="content-section"><div className="section-heading"><div><p className="eyebrow">JUST RELEASED</p><h2>Notes from the community</h2></div><Link to="/search">More music <i className="ri-arrow-right-line" /></Link></div>{serverTracks.length ? <div className="track-grid">{serverTracks.slice(0, 12).map((track) => <TrackCard key={track.id} track={track} />)}</div> : !catalogLoading && <p className="empty-note">Songs shared by the community will appear here.</p>}</section>
      <footer className="page-footer"><span>Make room for good music.</span>{user?.role !== 'artist' && user?.role !== 'admin' && <Link to="/artist-signup">Are you an artist? <i className="ri-arrow-right-up-line" /></Link>}<span>SPOTIFY · MUSIC FOR THE CURIOUS</span></footer>
    </div>
  );
}
