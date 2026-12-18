import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, type ApiPlaylist } from '../../app/AppContext';
import { apiRequest, assetUrl } from '../../services/api';
import { MoodManager } from './MoodManager';

type AdminTrack = { id: string; title: string; artist: string; status: string };
type RoleBackgrounds = { listenerBackground: string; artistBackground: string };
type BackgroundRole = 'listener' | 'artist';
type ArtistReportView = {
  _id: string;
  category: string;
  details: string;
  status: 'open' | 'resolved';
  createdAt: string;
  artist: { _id: string; username: string; artistName: string; profileImage?: string; platformBlocked: boolean } | null;
  reporter: { username: string } | string | null;
};
type BlockedArtistView = { _id: string; username: string; artistName: string; profileImage?: string };
export function AdminPage() {
  const { user, token } = useApp();
  const [posts, setPosts] = useState<AdminTrack[]>([]);
  const [applications, setApplications] = useState<{ id: string; name: string; handle: string; image: string; followers: number; posts: number; bio: string }[]>([]);
  const [artistReports, setArtistReports] = useState<ArtistReportView[]>([]);
  const [blockedArtists, setBlockedArtists] = useState<BlockedArtistView[]>([]);
  const [audience, setAudience] = useState('Everyone');
  const [notification, setNotification] = useState('');
  const [notificationTitle, setNotificationTitle] = useState('');
  const [recipientId, setRecipientId] = useState('');
  const [notificationTarget, setNotificationTarget] = useState('');
  const [publicPlaylists, setPublicPlaylists] = useState<ApiPlaylist[]>([]);
  const [sent, setSent] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [metrics, setMetrics] = useState<{ songs: number; artists: number; listeners: number; pendingArtists: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [backgroundEditorOpen, setBackgroundEditorOpen] = useState(false);
  const [backgroundRole, setBackgroundRole] = useState<BackgroundRole>('listener');
  const [roleBackgrounds, setRoleBackgrounds] = useState<RoleBackgrounds>({ listenerBackground: '#10110f', artistBackground: '#10110f' });
  const [savingBackgrounds, setSavingBackgrounds] = useState(false);
  const [postsPageSize, setPostsPageSize] = useState(5);
  const [postsPage, setPostsPage] = useState(1);
  useEffect(() => {
    if (!token || user?.role !== 'admin') return;
    setLoading(true);
    Promise.all([
      apiRequest<{ songs: { _id: string; title: string; artistName: string; createdByAdmin?: boolean; published: boolean }[] }>('/admin/songs', {}, token),
      apiRequest<{ playlists: ApiPlaylist[] }>('/playlists/public', {}, token),
      apiRequest<{ applications: { _id: string; username: string; artistName: string; profileImage: string; followers: string[]; bio: string }[] }>('/users/admin/artist-applications', {}, token),
      apiRequest<{ songs: number; artists: number; listeners: number; pendingArtists: number }>('/admin/overview', {}, token),
      apiRequest<{ reports: ArtistReportView[]; blockedArtists: BlockedArtistView[] }>('/admin/artist-reports', {}, token),
      apiRequest<{ backgrounds: RoleBackgrounds }>('/admin/community-settings', {}, token),
    ]).then(([songResult, playlistResult, applicationResult, overview, moderationResult, communitySettings]) => {
      setPosts(songResult.songs.map((song) => ({ id: song._id, title: song.title, artist: song.createdByAdmin ? 'Spotify' : song.artistName, status: song.published ? 'Published' : 'Review' })));
      setPublicPlaylists(playlistResult.playlists);
      setApplications(applicationResult.applications.map((artist) => ({ id: artist._id, name: artist.artistName || artist.username, handle: `@${artist.username}`, image: artist.profileImage ? assetUrl(artist.profileImage) : '', followers: artist.followers.length, posts: 0, bio: artist.bio })));
      setMetrics(overview);
      setArtistReports(moderationResult.reports);
      setBlockedArtists(moderationResult.blockedArtists);
      setRoleBackgrounds(communitySettings.backgrounds);
      setAdminError('');
    }).catch((error: unknown) => setAdminError(error instanceof Error ? error.message : 'Admin data could not be loaded.')).finally(() => setLoading(false));
  }, [token, user?.role]);

  if (!user || user.role !== 'admin') return <div className="admin-locked"><span><i className="ri-shield-keyhole-line" /></span><p className="eyebrow">A PRIVATE CORNER</p><h1>For the people keeping the music kind.</h1><p>Sign in with an administrator account to review artists, manage posts, and reach the community.</p><Link className="primary-button" to="/login">Log in as an admin <i className="ri-arrow-right-line" /></Link></div>;

  const approveArtist = async (id: string) => {
    try {
      if (token) await apiRequest(`/users/admin/artist-applications/${id}/approve`, { method: 'POST' }, token);
      setApplications((previous) => previous.filter((item) => item.id !== id));
      setAdminError('');
    } catch (error) { setAdminError(error instanceof Error ? error.message : 'Artist approval failed.'); }
  };
  const rejectArtist = async (id: string) => {
    try {
      if (token) await apiRequest(`/users/admin/artist-applications/${id}/reject`, { method: 'POST' }, token);
      setApplications((previous) => previous.filter((item) => item.id !== id));
      setAdminError('');
    } catch (error) { setAdminError(error instanceof Error ? error.message : 'Artist rejection failed.'); }
  };
  const setArtistBlocked = async (artist: BlockedArtistView, blocked: boolean) => {
    try {
      if (!token) throw new Error('Sign in as an admin to manage artist blocks.');
      await apiRequest(`/admin/artists/${artist._id}/${blocked ? 'block' : 'unblock'}`, { method: 'POST' }, token);
      setBlockedArtists((previous) => blocked
        ? [artist, ...previous.filter((item) => item._id !== artist._id)]
        : previous.filter((item) => item._id !== artist._id));
      setArtistReports((previous) => previous.map((report) => report.artist?._id === artist._id
        ? { ...report, artist: { ...report.artist, platformBlocked: blocked } }
        : report));
      setAdminError('');
    } catch (error) { setAdminError(error instanceof Error ? error.message : 'Artist block could not be updated.'); }
  };
  const resolveArtistReport = async (reportId: string) => {
    try {
      if (!token) throw new Error('Sign in as an admin to review artist reports.');
      await apiRequest(`/admin/artist-reports/${reportId}`, { method: 'PATCH', body: JSON.stringify({ status: 'resolved' }) }, token);
      setArtistReports((previous) => previous.map((report) => report._id === reportId ? { ...report, status: 'resolved' } : report));
      setAdminError('');
    } catch (error) { setAdminError(error instanceof Error ? error.message : 'Artist report could not be updated.'); }
  };
  const saveRoleBackground = async () => {
    try {
      if (!token) throw new Error('Sign in as an admin to customize community backgrounds.');
      setSavingBackgrounds(true);
      const { backgrounds } = await apiRequest<{ backgrounds: RoleBackgrounds }>('/admin/community-settings', {
        method: 'PATCH',
        body: JSON.stringify(roleBackgrounds),
      }, token);
      setRoleBackgrounds(backgrounds);
      setBackgroundEditorOpen(false);
      setAdminError('');
    } catch (error) {
      setAdminError(error instanceof Error ? error.message : 'Community backgrounds could not be saved.');
    } finally {
      setSavingBackgrounds(false);
    }
  };
  const updatePost = async (post: AdminTrack, title: string) => {
    try {
      if (token) await apiRequest(`/songs/${post.id}`, { method: 'PATCH', body: JSON.stringify({ title }) }, token);
      setPosts((previous) => previous.map((item) => item.id === post.id ? { ...item, title } : item));
    } catch (error) { setAdminError(error instanceof Error ? error.message : 'Post could not be updated.'); }
  };
  const deletePost = async (post: AdminTrack) => {
    try {
      if (token) await apiRequest(`/songs/${post.id}`, { method: 'DELETE' }, token);
      setPosts((previous) => previous.filter((item) => item.id !== post.id));
    } catch (error) { setAdminError(error instanceof Error ? error.message : 'Post could not be deleted.'); }
  };
  const sendAnnouncement = async () => {
    const audiences: Record<string, string> = { Everyone: 'all-users', 'All artists': 'all-artists', 'Specific artist': 'artist', 'Specific user': 'user' };
    if (!notificationTitle.trim() || !notification.trim()) return setAdminError('Add a notification title and message.');
    try {
      const [targetType, targetId] = notificationTarget ? notificationTarget.split(':') : ['', ''];
      if (token) await apiRequest('/admin/notifications', { method: 'POST', body: JSON.stringify({ audience: audiences[audience], recipientId: recipientId.trim(), title: notificationTitle.trim(), body: notification.trim(), targetType: targetType || undefined, targetId: targetId || undefined }) }, token);
      setSent(true);
      setAdminError('');
      setNotificationTitle('');
      setNotification('');
      setRecipientId('');
      setNotificationTarget('');
    } catch (error) { setAdminError(error instanceof Error ? error.message : 'Announcement could not be sent.'); }
  };
  const postsPageCount = Math.max(1, Math.ceil(posts.length / postsPageSize));
  const currentPostsPage = Math.min(postsPage, postsPageCount);
  const visiblePosts = posts.slice((currentPostsPage - 1) * postsPageSize, currentPostsPage * postsPageSize);
  const postsRangeStart = posts.length ? (currentPostsPage - 1) * postsPageSize + 1 : 0;
  const postsRangeEnd = Math.min(currentPostsPage * postsPageSize, posts.length);
  return <div className="admin-page"><div className="admin-welcome"><div><p className="eyebrow"><i className="ri-shield-star-line" /> THE PEOPLE'S SIDE OF MUSIC</p><h1>Good morning, admin.</h1><p>Care for the community. Keep the music moving.</p></div><div className="admin-welcome-actions"><button className="small-outline-button" type="button" onClick={() => setBackgroundEditorOpen((open) => !open)}><i className="ri-palette-line" /> Customize backgrounds</button><span className="admin-status"><i /> {loading ? 'LOADING COMMUNITY DATA' : 'COMMUNITY OVERVIEW'}</span></div></div>
    {backgroundEditorOpen && <section className="admin-panel background-customizer" aria-labelledby="background-customizer-title"><div><p className="eyebrow">PERSONALIZE THE COMMUNITY</p><h2 id="background-customizer-title">Role background color</h2><p>Choose a subtle page background tint for listeners or artists.</p></div><label className="form-field"><span>Community role</span><select value={backgroundRole} onChange={(event) => setBackgroundRole(event.target.value === 'artist' ? 'artist' : 'listener')}><option value="listener">Listeners</option><option value="artist">Artists</option></select></label><label className="form-field background-color-field"><span>{backgroundRole === 'listener' ? 'Listener' : 'Artist'} background</span><span><input type="color" value={roleBackgrounds[backgroundRole === 'listener' ? 'listenerBackground' : 'artistBackground']} onChange={(event) => setRoleBackgrounds((previous) => ({ ...previous, [backgroundRole === 'listener' ? 'listenerBackground' : 'artistBackground']: event.target.value }))} /><code>{roleBackgrounds[backgroundRole === 'listener' ? 'listenerBackground' : 'artistBackground']}</code></span></label><div className="background-customizer-actions"><button className="small-outline-button" type="button" onClick={() => setBackgroundEditorOpen(false)}>Cancel</button><button className="primary-button" type="button" onClick={saveRoleBackground} disabled={savingBackgrounds}>{savingBackgrounds ? 'Saving...' : 'Save background'}</button></div></section>}
    <div className="admin-metrics"><article><span>SONGS SHARED</span><strong>{metrics?.songs ?? '—'}</strong><small>Community total</small></article><article><span>ARTISTS IN THE ROOM</span><strong>{metrics?.artists ?? '—'}</strong><small>Approved artists</small></article><article><span>LISTENERS</span><strong>{metrics?.listeners.toLocaleString() ?? '—'}</strong><small>Community total</small></article><article><span>NEEDS A LOOK</span><strong>{metrics?.pendingArtists ?? '—'}</strong><small>Artist approvals & reviews</small></article></div>
    {adminError && <p className="form-error"><i className="ri-error-warning-line" /> {adminError}</p>}
    <div className="admin-grid"><section className="admin-panel approvals-panel"><div className="admin-panel-heading"><div><p className="eyebrow">NEW VOICES</p><h2>Artist applications</h2></div><span>{applications.length} TO REVIEW</span></div>{applications.map((artist) => <div className="approval-row" key={artist.id}>{artist.image ? <img src={artist.image} alt="" /> : <span className="artist-avatar-placeholder"><i className="ri-user-line" /></span>}<div><strong>{artist.name}</strong><small>{artist.handle}</small>{artist.bio && <small>{artist.bio}</small>}</div><button className="approve-button" onClick={() => approveArtist(artist.id)}><i className="ri-check-line" /> Approve</button><button className="icon-button" aria-label={`Reject ${artist.name}`} onClick={() => rejectArtist(artist.id)}><i className="ri-close-line" /></button></div>)}{applications.length === 0 && <p className="empty-note">{loading ? 'Loading applications...' : adminError ? 'Applications could not be loaded.' : 'No pending artist applications.'}</p>}</section>
    <section className="admin-panel announce-panel"><div className="admin-panel-heading"><div><p className="eyebrow">A NOTE FROM THE TEAM</p><h2>Send a notification</h2></div><i className="ri-notification-3-line" /></div><label className="form-field"><span>Who should hear from you?</span><select value={audience} onChange={(event) => { setAudience(event.target.value); setRecipientId(''); }}><option>Everyone</option><option>All artists</option><option>Specific artist</option><option>Specific user</option></select></label>{(audience === 'Specific artist' || audience === 'Specific user') && <label className="form-field"><span>{audience === 'Specific artist' ? 'Artist username' : 'User email, username, or ID'}</span><input value={recipientId} onChange={(event) => setRecipientId(event.target.value)} placeholder={audience === 'Specific artist' ? '@artistname' : 'name@example.com'} /></label>}<label className="form-field"><span>Notification title</span><input value={notificationTitle} onChange={(event) => setNotificationTitle(event.target.value)} placeholder="A short headline" /></label><label className="form-field"><span>Your message</span><textarea rows={3} value={notification} onChange={(event) => setNotification(event.target.value)} placeholder="Write something worth opening..." /></label><label className="form-field"><span>Link to a song or public playlist (optional)</span><select value={notificationTarget} onChange={(event) => setNotificationTarget(event.target.value)}><option value="">No link</option><optgroup label="Published songs">{posts.filter((post) => post.status === 'Published').map((post) => <option key={post.id} value={`song:${post.id}`}>{post.title} — {post.artist}</option>)}</optgroup><optgroup label="Public playlists">{publicPlaylists.map((playlist) => <option key={playlist._id} value={`playlist:${playlist._id}`}>{playlist.name}</option>)}</optgroup></select></label>{sent && <p className="form-success"><i className="ri-checkbox-circle-line" /> Announcement sent to {audience.toLowerCase()}.</p>}<button className="primary-button" onClick={sendAnnouncement}>Send announcement <i className="ri-send-plane-line" /></button></section>
    </div>
    <section className="admin-panel moderation-panel">
      <div className="admin-panel-heading"><div><p className="eyebrow">COMMUNITY SAFETY</p><h2>Artist reports</h2></div><span>{artistReports.filter((report) => report.status === 'open').length} OPEN</span></div>
      {artistReports.length ? <div className="artist-report-list">{artistReports.map((report) => {
        const artist = report.artist;
        const reporterName = typeof report.reporter === 'string' ? 'Listener' : report.reporter?.username || 'Listener';
        const artistForAction = artist ? { _id: artist._id, username: artist.username, artistName: artist.artistName, profileImage: artist.profileImage } : null;
        const platformBlocked = artist?.platformBlocked === true;
        return <article className={`admin-report-row ${report.status === 'resolved' ? 'resolved' : ''}`} key={report._id}>
          <div className="admin-report-artist">{artist?.profileImage ? <img src={assetUrl(artist.profileImage)} alt="" /> : <span className="artist-avatar-placeholder"><i className="ri-user-line" /></span>}<span><strong>{artist?.artistName || artist?.username || 'Artist unavailable'}</strong><small>{artist ? `@${artist.username}` : 'Profile no longer available'}</small></span></div>
          <div className="admin-report-copy"><div><strong>{report.category}</strong><small>Reported by {reporterName} · {new Date(report.createdAt).toLocaleDateString()}</small></div><p>{report.details}</p></div>
          <span className={`report-status ${report.status}`}>{report.status === 'open' ? 'Open' : 'Reviewed'}</span>
          <div className="admin-report-actions">
            {artistForAction && <button className={`small-outline-button ${platformBlocked ? '' : 'danger-action'}`} type="button" onClick={() => setArtistBlocked(artistForAction, !platformBlocked)}><i className={platformBlocked ? 'ri-lock-unlock-line' : 'ri-forbid-line'} />{platformBlocked ? 'Unblock artist' : 'Block artist'}</button>}
            {report.status === 'open' && <button className="small-outline-button" type="button" onClick={() => resolveArtistReport(report._id)}><i className="ri-check-line" /> Mark reviewed</button>}
          </div>
        </article>;
      })}</div> : <p className="empty-note">{loading ? 'Loading reports...' : 'No artist reports have been submitted.'}</p>}
      <div className="blocked-artists-list"><div><strong>Blocked artists</strong><small>{blockedArtists.length} accounts hidden from the community</small></div>
        {blockedArtists.length ? blockedArtists.map((artist) => <div className="blocked-artist-row" key={artist._id}>{artist.profileImage ? <img src={assetUrl(artist.profileImage)} alt="" /> : <span className="artist-avatar-placeholder"><i className="ri-user-line" /></span>}<span><strong>{artist.artistName || artist.username}</strong><small>@{artist.username}</small></span><button className="small-outline-button" type="button" onClick={() => setArtistBlocked(artist, false)}><i className="ri-lock-unlock-line" /> Unblock</button></div>) : <p className="empty-note">No artists are currently blocked.</p>}
      </div>
    </section>
    <MoodManager token={token} />
    <section className="admin-panel posts-panel"><div className="admin-panel-heading"><div><p className="eyebrow">KEEP THE LIBRARY LOVELY</p><h2>Community posts</h2></div><div className="post-table-actions"><Link className="small-outline-button" to="/upload"><i className="ri-add-line" /> Upload song</Link></div></div><div className="post-table"><div className="post-table-head"><span>SONG / POST</span><span>ARTIST</span><span>STATUS</span><span>ACTIONS</span></div>{visiblePosts.map((post) => <div className="post-table-row" key={post.id}><span><i className="ri-music-2-line" /><strong>{post.title}</strong></span><span>{post.artist}</span><span><b className={`status-pill ${post.status === 'Review' ? 'review' : ''}`}><i />{post.status}</b></span><span><button className="icon-button" aria-label="Edit post" onClick={() => { const name = window.prompt('Edit song title', post.title); if (name?.trim()) updatePost(post, name.trim()); }}><i className="ri-edit-line" /></button><button className="icon-button danger-action" aria-label="Delete post" onClick={() => deletePost(post)}><i className="ri-delete-bin-line" /></button></span></div>)}{!posts.length && <p className="empty-note">{loading ? 'Loading songs...' : adminError ? 'Songs could not be loaded.' : 'No songs in the community library yet.'}</p>}</div>{posts.length > 0 && <div className="post-pagination"><label><span>Rows</span><select aria-label="Community posts per page" value={postsPageSize} onChange={(event) => { setPostsPageSize(Number(event.target.value)); setPostsPage(1); }}><option value={5}>5</option><option value={10}>10</option><option value={15}>15</option></select></label><span>{postsRangeStart}–{postsRangeEnd} of {posts.length}</span><div><button className="small-outline-button" type="button" disabled={currentPostsPage <= 1} onClick={() => setPostsPage(currentPostsPage - 1)}>Previous</button><span>Page {currentPostsPage} of {postsPageCount}</span><button className="small-outline-button" type="button" disabled={currentPostsPage >= postsPageCount} onClick={() => setPostsPage(currentPostsPage + 1)}>Next</button></div></div>}</section>
    <div className="admin-footer"><i className="ri-lock-line" /> Admin tools are available to approved administrators only. Actions are logged for community safety.</div>
  </div>;
}
