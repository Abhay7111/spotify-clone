import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../app/AppContext';
import { apiRequest, getDeviceId } from '../../services/api';

type Props = { signup?: boolean; artistSignup?: boolean; resetPassword?: boolean };
type AuthResponse = { token: string; user: { username: string; email: string; role: string; artistStatus?: 'none' | 'pending' | 'approved' | 'rejected'; artistName?: string; bio?: string } };
export function AuthPage({ signup = false, artistSignup = false, resetPassword = false }: Props) {
  const { authenticate, updateUser, user, token } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState(user?.artistName || user?.username || '');
  const [bio, setBio] = useState('');
  const [showForgot, setShowForgot] = useState(false);
  const [message, setMessage] = useState('');
  const [messageIsError, setMessageIsError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const heading = artistSignup ? 'Let the right people find you.' : signup ? 'Find your people.' : 'Good to have you back.';
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage('');
    setMessageIsError(false);
    setSubmitting(true);
    try {
      if (resetPassword) {
        await apiRequest('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token: searchParams.get('token'), password }) });
        setMessage('Your password has been updated. You can log in now.');
        return;
      }
      if (showForgot) {
        const response = await apiRequest<{ message: string }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
        setMessage(response.message);
        return;
      }
      if (artistSignup && token) {
        await apiRequest('/users/artist/apply', { method: 'POST', body: JSON.stringify({ artistName: username.trim(), bio: bio.trim() }) }, token);
        updateUser({ artistStatus: 'pending', artistName: username.trim(), bio: bio.trim() });
        setMessage('Application received. We’ll review your artist profile soon.');
        window.setTimeout(() => navigate('/'), 850);
        return;
      }
      let auth: AuthResponse;
      if (signup || artistSignup) {
        await apiRequest('/auth/signup', { method: 'POST', body: JSON.stringify({ username: username.trim(), email, password }) });
        auth = await apiRequest<AuthResponse>('/auth/login', { method: 'POST', body: JSON.stringify({ identity: email, password, deviceId: getDeviceId(), deviceLabel: navigator.platform || 'This device' }) });
        if (artistSignup) {
          await apiRequest('/users/artist/apply', { method: 'POST', body: JSON.stringify({ artistName: username.trim(), bio: bio.trim() }) }, auth.token);
          auth.user.artistStatus = 'pending';
          auth.user.artistName = username.trim();
          auth.user.bio = bio.trim();
        }
      } else {
        auth = await apiRequest<AuthResponse>('/auth/login', { method: 'POST', body: JSON.stringify({ identity: email, password, deviceId: getDeviceId(), deviceLabel: navigator.platform || 'This device' }) });
      }
      authenticate(auth.user, auth.token);
      setMessage(artistSignup ? 'Application received. We’ll review your artist profile soon.' : signup ? 'Welcome in. Your listening corner is ready.' : 'Welcome back. Your music is waiting.');
      window.setTimeout(() => navigate(!signup && !artistSignup && auth.user.role === 'admin' ? '/admin' : '/'), 850);
    } catch (error) {
      setMessageIsError(true);
      setMessage(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };
  return <div className="auth-page"><div className="auth-story"><Link className="brand auth-brand" to="/"><span className="brand-mark"><i className="ri-disc-line" /></span><span>spotify</span></Link><div><p className="eyebrow">MUSIC SOUNDS BETTER TOGETHER</p><h1>{heading}</h1><p>A thoughtful place for the music you love, and the independent artists behind it.</p><div className="auth-story-art"><img src="https://images.unsplash.com/photo-1516280440614-37939bbacd81?auto=format&fit=crop&w=900&q=85" alt="Artist playing music on stage" /><span>INDEPENDENT SOUNDS. REAL CONNECTIONS.</span></div></div><span className="auth-copyright">© SPOTIFY · A HOME FOR MUSIC PEOPLE</span></div>
    <div className="auth-form-side"><div className="auth-form-wrap"><p className="eyebrow">{resetPassword ? 'SECURE ACCOUNT RECOVERY' : artistSignup ? 'ARTIST COMMUNITY' : signup ? 'START YOUR LISTENING STORY' : 'YOUR MUSIC IS WAITING'}</p><h2>{resetPassword ? 'Choose a new password' : showForgot ? 'A fresh start.' : artistSignup ? 'Join as an artist' : signup ? 'Create your account' : 'Log in'}</h2><p className="auth-subtitle">{resetPassword ? 'Choose a new password to sign back in.' : showForgot ? 'We’ll send a reset link to your email.' : artistSignup ? 'Tell us a little about yourself to get started.' : signup ? 'A little corner of the internet that sounds like you.' : 'Your saved songs and favorite artists are right where you left them.'}</p>
      <form className="auth-form" onSubmit={submit}>
        {!showForgot && (signup || artistSignup) && <label className="form-field"><span>{artistSignup ? 'Artist name' : 'Your name'}</span><input required value={username} onChange={(event) => setUsername(event.target.value)} placeholder={artistSignup ? 'What should listeners call you?' : 'What should we call you?'} /></label>}
        {artistSignup && <label className="form-field"><span>A note about your sound</span><textarea rows={3} maxLength={500} value={bio} onChange={(event) => setBio(event.target.value)} placeholder="What should listeners know about your music?" /></label>}
        {!resetPassword && !(artistSignup && user) && <label className="form-field"><span>Email {!(signup || artistSignup) && 'or username'}</span><input required type={signup || artistSignup || showForgot ? 'email' : 'text'} value={email} onChange={(event) => setEmail(event.target.value)} placeholder={signup || artistSignup || showForgot ? 'you@example.com' : 'Your email or username'} /></label>}
        {!showForgot && !resetPassword && !(artistSignup && user) && <label className="form-field"><span>Password</span><input required type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /></label>}
        {!signup && !artistSignup && !showForgot && <button className="forgot-link" type="button" onClick={() => setShowForgot(true)}>Forgot your password?</button>}
        {message && <p className={`form-success ${messageIsError ? 'error' : ''}`}><i className={messageIsError ? 'ri-error-warning-line' : 'ri-checkbox-circle-line'} />{message}</p>}
        <button className="primary-button auth-submit" type="submit" disabled={submitting} aria-busy={submitting}>{submitting ? <><i className="ri-loader-4-line upload-spinner" aria-hidden="true" /> {artistSignup && user ? 'Submitting application...' : signup || artistSignup ? 'Creating account...' : resetPassword ? 'Saving...' : showForgot ? 'Sending...' : 'Logging in...'}</> : <>{resetPassword ? 'Save new password' : showForgot ? 'Send reset link' : artistSignup ? 'Start your artist profile' : signup ? 'Create account' : 'Log in'} <i className="ri-arrow-right-line" /></>}</button>
      </form>
      {(showForgot || resetPassword) && <button className="text-link back-login" onClick={() => { setShowForgot(false); navigate('/login'); }}><i className="ri-arrow-left-line" /> Back to log in</button>}
      {!showForgot && !resetPassword && <div className="auth-switch">{artistSignup ? <>Already listening here? <Link to="/login">Log in</Link></> : signup ? <>Already have an account? <Link to="/login">Log in</Link></> : <>New around here? <Link to="/signup">Create an account</Link></>}</div>}
      {!signup && !artistSignup && !resetPassword && user?.role !== 'artist' && user?.role !== 'admin' && <Link className="artist-signup-link" to="/artist-signup"><i className="ri-mic-line" /> Are you an independent artist? <span>Join the community <i className="ri-arrow-right-line" /></span></Link>}
      <p className="demo-notice">SIGN IN REQUIRES THE SPOTIFY API AND DATABASE TO BE RUNNING.</p>
    </div></div>
  </div>;
}
