import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../app/AppContext';
import { apiRequest, getDeviceId } from '../../services/api';

export function SettingsPage() {
  const { user, token, updateUser, theme, setTheme, logout, followedIds, toggleFollow, history, serverArtists } = useApp();
  const navigate = useNavigate();
  const [feed, setFeed] = useState(() => localStorage.getItem('sportify-feed') || 'A little bit of everything');
  const [fresh, setFresh] = useState(() => localStorage.getItem('sportify-feed-fresh') !== 'false');
  const [fromFollowing, setFromFollowing] = useState(() => localStorage.getItem('sportify-feed-following') !== 'false');
  const [showDevices, setShowDevices] = useState(false);
  const [profile, setProfile] = useState({ username: user?.username || '', profileImage: user?.profileImage || '', artistName: user?.artistName || '', bio: user?.bio || '' });
  const [devices, setDevices] = useState<{ deviceId: string; label: string; lastActiveAt: string }[]>([]);
  const [profileMessage, setProfileMessage] = useState('');
  const [profileError, setProfileError] = useState(false);
  useEffect(() => { localStorage.setItem('sportify-feed', feed); }, [feed]);
  useEffect(() => { localStorage.setItem('sportify-feed-fresh', String(fresh)); }, [fresh]);
  useEffect(() => { localStorage.setItem('sportify-feed-following', String(fromFollowing)); }, [fromFollowing]);
  useEffect(() => {
    if (!token) return;
    apiRequest<{ devices: typeof devices }>('/auth/devices', {}, token)
      .then((response) => setDevices(response.devices))
      .catch((error: unknown) => console.error('Unable to load signed-in devices:', error));
  }, [token]);
  const deviceLimit = user?.role === 'admin' ? 2 : user?.role === 'artist' ? 4 : 2;
  const followedArtists = serverArtists.filter((artist) => followedIds.includes(artist.id));
  const signOut = () => { logout(); navigate('/'); };
  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setProfileMessage('');
    setProfileError(false);
    try {
      const updates = { username: profile.username.trim(), profileImage: profile.profileImage.trim(), ...(user?.role === 'artist' ? { artistName: profile.artistName.trim(), bio: profile.bio.trim() } : {}) };
      if (token) await apiRequest('/users/me', { method: 'PATCH', body: JSON.stringify(updates) }, token);
      updateUser(updates);
      setProfileMessage('Your profile is up to date.');
    } catch (error) {
      setProfileError(true);
      setProfileMessage(error instanceof Error ? error.message : 'Profile could not be updated.');
    }
  };
  const removeDevice = async (deviceId: string) => {
    try {
      if (deviceId === getDeviceId()) {
        await logout();
        navigate('/');
        return;
      }
      await apiRequest(`/auth/devices/${encodeURIComponent(deviceId)}`, { method: 'DELETE' }, token);
      setDevices((previous) => previous.filter((item) => item.deviceId !== deviceId));
    } catch (error) {
      setProfileError(true);
      setProfileMessage(error instanceof Error ? error.message : 'Device could not be signed out.');
    }
  };
  return <div className="settings-page"><div className="page-intro"><p className="eyebrow">MAKE IT FEEL LIKE YOURS</p><h1>Settings.</h1><p>A few small things to make your corner feel right.</p></div>
    <div className="settings-layout"><nav className="settings-nav"><a className="active" href="#appearance">Appearance</a><a href="#feed">Your feed</a><a href="#devices">Devices</a><a href="#profile">Profile</a><a href="#account">Account</a></nav><div className="settings-content">
      <section id="appearance" className="settings-section"><p className="eyebrow">THE FEEL OF THE PLACE</p><h2>Appearance</h2><p>Choose the backdrop for your next favorite song.</p><div className="theme-options">{(['system', 'light', 'dark'] as const).map((option) => <button key={option} className={`theme-option ${theme === option ? 'selected' : ''}`} onClick={() => setTheme(option)}><span className={`theme-preview ${option}`}><i className={option === 'system' ? 'ri-contrast-2-line' : option === 'light' ? 'ri-sun-line' : 'ri-moon-line'} /></span><span>{option.charAt(0).toUpperCase() + option.slice(1)}{theme === option && <i className="ri-check-line" />}</span></button>)}</div></section>
      <section id="feed" className="settings-section"><p className="eyebrow">A BETTER KIND OF DISCOVERY</p><h2>Your feed</h2><p>Help us find the music you haven’t found yet.</p><label className="form-field settings-select"><span>What would you like to see?</span><select value={feed} onChange={(event) => setFeed(event.target.value)}><option>A little bit of everything</option><option>More independent artists</option><option>More new releases</option><option>More music from artists I follow</option></select><i className="ri-arrow-down-s-line" /></label><label className="switch-row"><span><strong>Keep it fresh</strong><small>Include sounds and artists you haven’t heard before.</small></span><input type="checkbox" checked={fresh} onChange={(event) => setFresh(event.target.checked)} /></label><label className="switch-row"><span><strong>From your people</strong><small>Show new posts from artists you follow.</small></span><input type="checkbox" checked={fromFollowing} onChange={(event) => setFromFollowing(event.target.checked)} /></label></section>
      <section id="devices" className="settings-section"><p className="eyebrow">YOUR LISTENING CORNER</p><h2>Devices</h2><p>Your account is active on {token ? devices.length : 1} of up to {deviceLimit} devices.</p><button className="device-summary" onClick={() => setShowDevices((visible) => !visible)}><span className="device-icon"><i className="ri-macbook-line" /></span><span><strong>{token ? `${devices.length} signed-in ${devices.length === 1 ? 'device' : 'devices'}` : 'This device · Browser preview'}</strong><small>{token ? 'Sessions active on your account' : 'Preview session · Sign in to manage devices'}</small></span><span className="device-status"><i className="ri-checkbox-circle-fill" /> {token ? `${devices.length}/${deviceLimit}` : 'Preview'}</span></button><button className="text-link devices-link" onClick={() => setShowDevices((visible) => !visible)}>{showDevices ? 'Hide device details' : 'See all signed-in devices'} <i className="ri-arrow-right-line" /></button>{showDevices && token && devices.map((device) => <div className="device-extra" key={device.deviceId}><span><i className={device.deviceId === getDeviceId() ? 'ri-macbook-line' : 'ri-device-line'} /><span><strong>{device.label}{device.deviceId === getDeviceId() ? ' · This device' : ''}</strong><small>Last active {new Date(device.lastActiveAt).toLocaleString()}</small></span></span><button onClick={() => removeDevice(device.deviceId)}>{device.deviceId === getDeviceId() ? 'Sign out' : 'Remove device'}</button></div>)}</section>
      <section className="settings-section"><p className="eyebrow">GOOD MUSIC, SAFE ACCOUNT</p><h2>Who you're listening as</h2><div className="account-details"><span className="avatar">{user ? user.username.slice(0, 1).toUpperCase() : 'G'}</span><span><strong>{user?.username || 'Guest listener'}</strong><small>{user?.email || 'Sign in to sync your library'}</small></span><span className="role-tag">{user?.role || 'GUEST'}</span></div>{user && <div className="settings-inline-actions"><a href="#profile">Edit profile <i className="ri-arrow-right-line" /></a><button onClick={() => navigate('/login')}>Change password <i className="ri-arrow-right-line" /></button></div>}</section>
      {user && <section id="profile" className="settings-section"><p className="eyebrow">A LITTLE INTRODUCTION</p><h2>Your profile</h2><p>Tell people a little about who you are and what you make.</p><form className="profile-form" onSubmit={saveProfile}><label className="form-field"><span>Username</span><input required value={profile.username} onChange={(event) => setProfile((previous) => ({ ...previous, username: event.target.value }))} /></label><label className="form-field"><span>Profile image URL</span><input type="url" value={profile.profileImage} onChange={(event) => setProfile((previous) => ({ ...previous, profileImage: event.target.value }))} placeholder="https://..." /></label>{user.role === 'artist' && <><label className="form-field"><span>Artist name</span><input value={profile.artistName} onChange={(event) => setProfile((previous) => ({ ...previous, artistName: event.target.value }))} /></label><label className="form-field"><span>Artist bio</span><textarea rows={3} maxLength={500} value={profile.bio} onChange={(event) => setProfile((previous) => ({ ...previous, bio: event.target.value }))} placeholder="A few words about your sound..." /></label></>}{profileMessage && <p className={`form-success ${profileError ? 'error' : ''}`}><i className={profileError ? 'ri-error-warning-line' : 'ri-checkbox-circle-line'} />{profileMessage}</p>}<button className="small-outline-button" type="submit">Save profile <i className="ri-check-line" /></button></form></section>}
      <section className="settings-section"><p className="eyebrow">KEEP THE GOOD BITS</p><h2>Your listening history</h2><p>We’ve kept {history.length} recent {history.length === 1 ? 'listen' : 'listens'} close by, just for you.</p><button className="text-link" onClick={() => navigate('/library')}>Open your library <i className="ri-arrow-right-line" /></button></section>
      <section className="settings-section followed-section"><p className="eyebrow">THE PEOPLE YOU FOLLOW</p><h2>Your artists</h2>{followedArtists.length ? followedArtists.map((artist) => <div className="followed-row" key={artist.id}><span>{artist.name}</span><button onClick={() => toggleFollow(artist.id)}>Unfollow</button></div>) : <div className="settings-empty">No artists in your circle just yet. <button onClick={() => navigate('/search?type=artists')}>Meet some artists <i className="ri-arrow-right-line" /></button></div>}</section>
      <section id="account" className="settings-section signout-section"><div><p className="eyebrow">THAT'S ALL FOR NOW</p><h2>Need to step away?</h2><p>Your saved songs and follows will be right here when you return.</p></div><button className="signout-button" onClick={signOut}>Log out <i className="ri-logout-box-r-line" /></button></section>
      <div className="settings-disclaimer"><i className="ri-information-line" /><p>Profile and device changes sync with the API when you’re signed in. Theme and feed preferences stay on this browser.</p></div>
    </div></div>
  </div>;
}
