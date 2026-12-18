import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useApp } from '../app/AppContext';
import { apiRequest } from '../services/api';

const navigation = [
  { to: '/', label: 'Home', icon: 'ri-home-5-line' },
  { to: '/search', label: 'Search', icon: 'ri-search-line' },
  { to: '/library', label: 'Your library', icon: 'ri-album-line' },
];
type RoleBackgrounds = { listenerBackground: string; artistBackground: string };

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout, notificationCount, playlists } = useApp();
  const [accountOpen, setAccountOpen] = useState(false);
  const [roleBackgrounds, setRoleBackgrounds] = useState<RoleBackgrounds>({ listenerBackground: '#10110f', artistBackground: '#10110f' });
  const location = useLocation();
  useEffect(() => {
    let active = true;
    apiRequest<{ backgrounds: RoleBackgrounds }>('/users/community-settings')
      .then(({ backgrounds }) => { if (active) setRoleBackgrounds(backgrounds); })
      .catch((error: unknown) => console.error('Unable to load community appearance settings:', error));
    return () => { active = false; };
  }, []);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  const roleBackground = user?.role === 'artist'
    ? roleBackgrounds.artistBackground
    : user?.role === 'listener' ? roleBackgrounds.listenerBackground : undefined;

  return (
    <div className="app-frame">
      <aside className="sidebar">
        <Link className="brand" to="/" aria-label="Spotify home"><span className="brand-mark"><i className="ri-disc-line" /></span><span>spotify</span></Link>
        <nav className="primary-nav" aria-label="Main navigation">
          {navigation.map((item) => <NavLink key={item.to} end={item.to === '/'} to={item.to} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><i className={item.icon} /><span>{item.label}</span></NavLink>)}
        </nav>
        <div className="sidebar-section-heading"><span>YOUR SPACE</span>{(user?.role === 'admin' || user?.role === 'artist') && <Link className="icon-button" to="/upload" aria-label="Upload music" title="Upload music"><i className="ri-add-line" /></Link>}</div>
        <nav className="secondary-nav" aria-label="Your space">
          <Link className="nav-link" to="/liked-songs"><span className="nav-tile tile-liked"><i className="ri-heart-fill" /></span><span>Liked songs</span></Link>
          <Link className="nav-link" to="/history"><span className="nav-tile tile-history"><i className="ri-time-line" /></span><span>Recently played</span></Link>
          {user && <Link className="nav-link" to="/chat"><i className="ri-message-3-line" /><span>Messages</span></Link>}
          {(user?.role === 'admin' || user?.role === 'artist') && <Link className="nav-link" to="/upload"><i className="ri-upload-cloud-2-line" /><span>Upload music</span></Link>}
        </nav>
        {playlists.length > 0 && <nav className="sidebar-playlists" aria-label="Your playlists">
          {playlists.slice(0, 6).map((playlist) => <Link className="sidebar-playlist-link" to={`/playlists/${playlist.id}`} key={playlist.id}><i className="ri-play-list-2-line" /><span>{playlist.name}</span></Link>)}
          {playlists.length > 6 && <Link className="sidebar-playlist-link sidebar-all-playlists" to="/library">See all playlists <i className="ri-arrow-right-line" /></Link>}
        </nav>}
        <div className="sidebar-bottom">
          <div className="sidebar-note"><i className="ri-sparkling-2-line" /><span>Good music grows<br />when we share it.</span></div>
          <Link className="sidebar-profile" to={user ? '/settings' : '/login'}>
            <span className="avatar avatar-small">{user ? user.username.slice(0, 1).toUpperCase() : 'G'}</span>
            <span><strong>{user?.username || 'Guest listener'}</strong><small>{user?.role || 'Discover together'}</small></span><i className="ri-more-fill" />
          </Link>
        </div>
      </aside>
      <main className="main-column">
        <header className="topbar">
          <div className="history-buttons"><button className="round-button" aria-label="Go back" onClick={() => window.history.back()}><i className="ri-arrow-left-s-line" /></button><button className="round-button" aria-label="Go forward" onClick={() => window.history.forward()}><i className="ri-arrow-right-s-line" /></button></div>
          {location.pathname !== '/search' && <Link className="top-search" to="/search"><i className="ri-search-line" /><span>What do you want to listen to?</span><kbd>⌘ K</kbd></Link>}
          <div className="top-actions">
            <Link to="/notifications" className="round-button notification-button" aria-label="Notifications"><i className="ri-notification-3-line" />{notificationCount > 0 && <span className="notification-count">{notificationCount > 9 ? '9+' : notificationCount}</span>}</Link>
            <button className={`account-menu ${accountOpen ? 'selected' : ''}`} onClick={() => setAccountOpen((open) => !open)} aria-expanded={accountOpen}>
              <span className="avatar avatar-small">{user ? user.username.slice(0, 1).toUpperCase() : 'G'}</span><span className="account-name">{user?.username || 'Listen in'}</span><i className="ri-arrow-down-s-line" />
            </button>
            {accountOpen && <div className="account-popover">
              <Link to="/settings" onClick={() => setAccountOpen(false)}>Settings <i className="ri-settings-3-line" /></Link>
              <Link to="/about" onClick={() => setAccountOpen(false)}>About this application <i className="ri-information-line" /></Link>
              {user?.role !== 'artist' && user?.role !== 'admin' && <Link to="/artist-signup" onClick={() => setAccountOpen(false)}>Join as an artist <i className="ri-mic-line" /></Link>}
              {user?.role === 'admin' && <Link to="/admin" onClick={() => setAccountOpen(false)}>Admin dashboard <i className="ri-shield-user-line" /></Link>}
              {user ? <button onClick={() => { logout(); setAccountOpen(false); }}>Log out <i className="ri-logout-box-r-line" /></button> : <Link to="/login" onClick={() => setAccountOpen(false)}>Log in <i className="ri-login-box-line" /></Link>}
            </div>}
          </div>
        </header>
        <div className="page-scroll" style={roleBackground ? { '--role-background': roleBackground } as CSSProperties : undefined}><div className="page-content">{children}</div></div>
      </main>
      <div className="mobile-nav">
        {navigation.map((item) => <NavLink key={item.to} end={item.to === '/'} to={item.to}><i className={item.icon} /><span>{item.label}</span></NavLink>)}
        <NavLink to="/settings"><i className="ri-user-line" /><span>You</span></NavLink>
      </div>
    </div>
  );
}
