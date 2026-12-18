import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toArtist, toTrack, useApp, type ApiArtist, type ApiSong, type Artist } from '../../app/AppContext';
import { AddToPlaylistButton } from '../../components/AddToPlaylistButton';
import { apiRequest, assetUrl } from '../../services/api';
import { shareArtistProfile } from '../../services/shareSong';

const objectIdPattern = /^[a-f\d]{24}$/i;
const reportCategories = ['Spam or misleading', 'Harassment or hate', 'Impersonation', 'Copyright or ownership', 'Inappropriate content', 'Other'];
type ArtistComment = { _id: string; author: { username: string; profileImage?: string; role?: string } | string; body: string; createdAt: string };
type ArtistPost = ApiSong & { comments: ArtistComment[]; likes: string[]; createdAt: string };

export function ArtistPage() {
  const { artistId = '' } = useParams();
  const { user, followedIds, toggleFollow, removeFollow, playTrack, token, savedTrackIds, toggleSaved } = useApp();
  const [profile, setProfile] = useState<Artist | null>(null);
  const [artistPosts, setArtistPosts] = useState<ArtistPost[]>([]);
  const [profileError, setProfileError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [comment, setComment] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [profileNotice, setProfileNotice] = useState('');

  useEffect(() => {
    if (!objectIdPattern.test(artistId)) {
      setProfile(null);
      setArtistPosts([]);
      setProfileError('This artist is not in the library.');
      return;
    }
    setProfile(null);
    setArtistPosts([]);
    setProfileError('');
    let active = true;
    apiRequest<{ artist: ApiArtist; posts: ArtistPost[] }>(`/users/artists/${artistId}`)
      .then(({ artist: savedArtist, posts }) => {
        if (!active) return;
        setProfile(toArtist(savedArtist));
        setArtistPosts(posts);
        setProfileError('');
      })
      .catch((error: unknown) => {
        if (active) setProfileError(error instanceof Error ? error.message : 'Artist profile could not be loaded.');
      });
    return () => { active = false; };
  }, [artistId]);

  useEffect(() => {
    setIsBlocked(false);
    if (!token || !objectIdPattern.test(artistId)) return;
    apiRequest<{ user: { blockedArtists: string[]; following: string[] } }>('/users/me', {}, token)
      .then(({ user }) => {
        setIsBlocked(user.blockedArtists.some((id) => id === artistId));
      })
      .catch((error: unknown) => console.error('Unable to load artist relationship:', error));
  }, [token, artistId]);

  const artist = profile;
  const related = artistPosts.map(toTrack);
  const following = artist ? followedIds.includes(artist.id) : false;

  const toggleArtistFollow = async () => {
    if (!artist) return;
    try {
      await toggleFollow(artist.id);
      setProfileError('');
    } catch (error) { setProfileError(error instanceof Error ? error.message : 'Follow preference could not be updated.'); }
  };
  const toggleArtistBlock = async () => {
    try {
      if (!token || !artist) {
        setProfileError('Sign in to manage blocked artists.');
        return;
      }
      if (objectIdPattern.test(artist.id)) {
        const result = await apiRequest<{ blocked: boolean }>(`/users/artists/${artist.id}/block`, { method: 'POST' }, token);
        setIsBlocked(result.blocked);
        if (result.blocked) removeFollow(artist.id);
      }
      setMenuOpen(false);
      setProfileError('');
    } catch (error) { setProfileError(error instanceof Error ? error.message : 'Block preference could not be updated.'); }
  };
  const shareProfile = async () => {
    if (!artist) return;
    setMenuOpen(false);
    setProfileError('');
    setProfileNotice('');
    try {
      const profileUrl = new URL(`/artist/${artist.id}`, window.location.origin).toString();
      const result = await shareArtistProfile(artist.name, profileUrl);
      if (result === 'copied') setProfileNotice('Profile link copied to clipboard.');
      else if (result === 'shared') setProfileNotice('Profile shared.');
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'The artist profile could not be shared.');
    }
  };
  const submitReport = async (event: FormEvent) => {
    event.preventDefault();
    if (!artist) return;
    if (!token) {
      setProfileError('Sign in to report an artist.');
      return;
    }
    const details = reportDetails.trim();
    if (!reportCategory || !details) {
      setProfileError('Choose a reason and describe the issue.');
      return;
    }
    setReportSubmitting(true);
    setProfileError('');
    try {
      await apiRequest(`/users/artists/${artist.id}/reports`, {
        method: 'POST',
        body: JSON.stringify({ category: reportCategory, details }),
      }, token);
      setReportSubmitted(true);
      setReportDetails('');
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'Your report could not be submitted.');
    } finally {
      setReportSubmitting(false);
    }
  };
  const addComment = async (event: FormEvent, postId: string) => {
    event.preventDefault();
    const body = comment.trim();
    if (!body) return;
    if (!token) { setProfileError('Sign in to comment on a release.'); return; }
    try {
      const { comment: savedComment } = await apiRequest<{ comment: ArtistComment }>(`/songs/${postId}/comments`, { method: 'POST', body: JSON.stringify({ body }) }, token);
      setArtistPosts((previous) => previous.map((post) => post._id === postId ? { ...post, comments: [...post.comments, savedComment] } : post));
      setComment('');
      setProfileError('');
    } catch (error) { setProfileError(error instanceof Error ? error.message : 'Your comment could not be added.'); }
  };

  if (!artist) return <div className="artist-not-found"><i className="ri-user-search-line" /><h1>{profileError ? 'Artist unavailable' : 'Loading artist...'}</h1>{profileError && <><p>{profileError}</p><Link className="text-link" to="/search?type=artists">Browse artists <i className="ri-arrow-right-line" /></Link></>}</div>;
  return <div className="artist-page">
    <section className="artist-hero">
      {artist.image && <img className="artist-hero-image" src={artist.image} alt="" />}
      <div className="artist-hero-shade" />
      <div className="artist-hero-content">
        <span className="verified-label"><i className="ri-checkbox-circle-fill" /> INDEPENDENT ARTIST</span>
        <h1>{artist.name}</h1>
        <p>{artist.followers.toLocaleString()} listeners · {artist.posts} releases</p>
        <div className="artist-hero-actions">
          <button className="play-button large-play" aria-label={`Play ${artist.name}`} disabled={!related.length} onClick={() => related[0] && playTrack(related[0], related)}><i className="ri-play-fill" /></button>
          <button className={`follow-button hero-follow ${following ? 'following' : ''}`} onClick={toggleArtistFollow}>{following ? 'Following' : 'Follow'}{following && <i className="ri-check-line" />}</button>
          <button className="icon-button hero-more" aria-label="Artist options" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}><i className="ri-more-line" /></button>
        </div>
        {menuOpen && <div className="artist-popover"><button onClick={shareProfile}>Share profile <i className="ri-share-line" /></button><button onClick={() => { setMenuOpen(false); setProfileError(''); setReportSubmitted(false); setReportOpen(true); }}>Report artist <i className="ri-flag-line" /></button><button className="danger-action" onClick={toggleArtistBlock}>{isBlocked ? 'Unblock artist' : 'Block artist'} <i className="ri-forbid-line" /></button></div>}
      </div>
    </section>
    {profileNotice && <p className="form-success artist-notice"><i className="ri-checkbox-circle-line" /> {profileNotice}</p>}
    {profileError && !reportOpen && <p className="form-error artist-error"><i className="ri-error-warning-line" /> {profileError}</p>}
    <section className="artist-about"><div><p className="eyebrow">A NOTE FROM {artist.name.toUpperCase()}</p><p>{artist.bio || 'This artist has not added a bio yet.'}</p></div><div className="artist-stat"><strong>{artist.followers.toLocaleString()}</strong><span>listeners</span><strong>{artist.posts}</strong><span>releases</span></div></section>
    {isBlocked ? <div className="blocked-notice"><i className="ri-forbid-line" /><span>You’ve blocked {artist.name}. Their posts and songs are hidden from your view.</span><button className="text-link" onClick={toggleArtistBlock}>Unblock artist</button></div> : <>
      <section className="content-section artist-songs">
        <div className="section-heading"><div><p className="eyebrow">LATEST RELEASES</p><h2>Music by {artist.name}</h2></div><button className="text-link" onClick={() => related[0] && playTrack(related[0], related)}>Play all <i className="ri-play-fill" /></button></div>
        <div className="artist-song-list">{related.map((track, index) => <div className="artist-song-row" key={track.id}><span className="song-index">{String(index + 1).padStart(2, '0')}</span>{track.cover ? <img src={track.cover} alt="" /> : <span className="artwork-placeholder"><i className="ri-music-2-line" /></span>}<button className="song-play" onClick={() => playTrack(track, related)} aria-label={`Play ${track.title}`}><i className="ri-play-fill" /></button><div className="song-copy"><strong>{track.title}</strong><span>{artist.name}</span></div><AddToPlaylistButton track={track} compact /><button className={`icon-button ${savedTrackIds.includes(track.id) ? 'is-liked' : ''}`} aria-label={savedTrackIds.includes(track.id) ? 'Unlike song' : 'Like song'} onClick={() => toggleSaved(track.id)}><i className={savedTrackIds.includes(track.id) ? 'ri-heart-fill' : 'ri-heart-line'} /></button><span className="song-duration">{track.duration}</span></div>)}{related.length === 0 && <p className="empty-note">This artist has not shared any releases yet.</p>}</div>
      </section>
      {artistPosts.length > 0 && <section className="content-section post-section">
        <div className="section-heading"><div><p className="eyebrow">MUSIC FROM THE COMMUNITY</p><h2>Releases & notes</h2></div></div>
        {artistPosts.map((post) => <article className="artist-post" key={post._id}>
          <div className="post-image-wrap">
            {post.posterUrl ? <img src={assetUrl(post.posterUrl)} alt={`${post.title} cover`} /> : <span className="artwork-placeholder"><i className="ri-music-2-line" /></span>}
            <span className="post-image-caption"><i className="ri-calendar-line" /> Released {new Date(post.createdAt).toLocaleDateString()}</span>
          </div>
          <div className="post-content">
            <div className="post-author">
              <span className="avatar avatar-tiny"><i className="ri-user-line" /></span>
              <div><strong>{artist.name}</strong><span>{artist.handle}</span></div>
              <button className={`icon-button ${savedTrackIds.includes(post._id) ? 'is-liked' : ''}`} aria-label={savedTrackIds.includes(post._id) ? 'Unlike release' : 'Like release'} onClick={() => toggleSaved(post._id)}>
                <i className={savedTrackIds.includes(post._id) ? 'ri-heart-fill' : 'ri-heart-line'} /><span>{post.likes.length}</span>
              </button>
            </div>
            <div className="post-release-info"><span className="post-release-label"><i className="ri-music-2-line" /> Community release</span><h3>{post.title}</h3><div className="post-release-actions"><button className="small-outline-button" type="button" onClick={() => playTrack(toTrack(post), related)}><i className="ri-play-fill" /> Play song</button><AddToPlaylistButton track={toTrack(post)} /></div></div>
            <div className="post-comments">
              <div className="post-comments-heading"><strong>Notes</strong><span>{post.comments.length} {post.comments.length === 1 ? 'comment' : 'comments'}</span></div>
              {post.comments.length ? <div className="post-comment-list">{post.comments.map((item) => {
                const author = typeof item.author === 'string' ? null : item.author;
                const authorName = author?.role === 'admin' ? 'Spotify' : author?.username || 'Listener';
                return <div key={item._id}><span className="avatar avatar-tiny">{author?.profileImage ? <img src={assetUrl(author.profileImage)} alt="" /> : authorName.slice(0, 1).toUpperCase()}</span><p><strong>{authorName}</strong> {item.body}</p></div>;
              })}</div> : <p className="post-empty-comments">No notes yet. Be the first to share one.</p>}
              <form onSubmit={(event) => addComment(event, post._id)}>
                <input value={comment} onChange={(event) => setComment(event.target.value)} placeholder={token ? 'Leave a kind note...' : 'Sign in to leave a note'} aria-label={`Comment on ${post.title}`} disabled={!token} />
                <button aria-label={`Send comment on ${post.title}`} disabled={!token}><i className="ri-arrow-up-line" /></button>
              </form>
            </div>
          </div>
        </article>)}
      </section>}
    </>}
    <div className="artist-footer"><span>THE HUMAN BEHIND THE SOUND</span>{user?.role === 'artist' || user?.role === 'admin' ? <Link to="/upload">Manage releases <i className="ri-arrow-right-up-line" /></Link> : <Link to="/artist-signup">Share your own music <i className="ri-arrow-right-up-line" /></Link>}</div>
    {reportOpen && <div className="artist-report-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setReportOpen(false); }}>
      <section className="artist-report-dialog" role="dialog" aria-modal="true" aria-labelledby="artist-report-title">
        <button className="icon-button artist-report-close" type="button" aria-label="Close report form" onClick={() => setReportOpen(false)}><i className="ri-close-line" /></button>
        {reportSubmitted
          ? <div className="artist-report-success"><span><i className="ri-checkbox-circle-line" /></span><p className="eyebrow">REPORT RECEIVED</p><h2>Thanks for speaking up.</h2><p>Our moderation team will review your report.</p><button className="primary-button" type="button" onClick={() => setReportOpen(false)}>Done</button></div>
          : <><p className="eyebrow">HELP KEEP THE COMMUNITY SAFE</p><h2 id="artist-report-title">Report {artist.name}</h2><p className="artist-report-help">Tell us what’s wrong with this artist profile. Reports are private and reviewed by our team.</p>
            {!token ? <div className="artist-report-signin"><p>Sign in before submitting a report.</p><Link className="primary-button" to="/login">Sign in <i className="ri-arrow-right-line" /></Link></div>
              : <form className="artist-report-form" onSubmit={submitReport}>
                <label className="form-field"><span>What is the issue?</span><select value={reportCategory} onChange={(event) => setReportCategory(event.target.value)} required><option value="">Choose a reason</option>{reportCategories.map((category) => <option key={category}>{category}</option>)}</select></label>
                <label className="form-field"><span>Tell us more</span><textarea value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} placeholder="Describe what happened or where we should look..." maxLength={1000} rows={5} required /></label>
                <small className="artist-report-count">{reportDetails.length}/1000</small>
                {profileError && <p className="form-error"><i className="ri-error-warning-line" /> {profileError}</p>}
                <div className="artist-report-actions"><button className="small-outline-button" type="button" onClick={() => setReportOpen(false)}>Cancel</button><button className="primary-button" type="submit" disabled={reportSubmitting}>{reportSubmitting ? 'Sending...' : 'Submit report'} <i className={reportSubmitting ? 'ri-loader-4-line upload-spinner' : 'ri-send-plane-line'} /></button></div>
              </form>}
          </>}
      </section>
    </div>}
  </div>;
}
