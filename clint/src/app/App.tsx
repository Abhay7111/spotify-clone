import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { io, type Socket } from 'socket.io-client';
import { toTrack, useApp, type ApiSong, type Track } from './AppContext';
import { AppShell } from '../components/AppShell';
import { HomePage } from '../features/home/HomePage';
import { SearchPage } from '../features/search/SearchPage';
import { LibraryPage } from '../features/library/LibraryPage';
import { PlaylistPage } from '../features/library/PlaylistPage';
import { CollectionPage } from '../features/library/CollectionPage';
import { AddToPlaylistButton } from '../components/AddToPlaylistButton';
import { AboutPage } from '../features/home/AboutPage';
import { ArtistPage } from '../features/artist/ArtistPage';
import { UploadPage } from '../features/upload/UploadPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { AdminPage } from '../features/admin/AdminPage';
import { ChatPage } from '../features/chat/ChatPage';
import { NotificationsPage } from '../features/notifications/NotificationsPage';
import { AuthPage } from '../features/auth/AuthPage';
import { formatDuration } from '../services/audioMetadata';
import { apiOrigin, apiRequest } from '../services/api';
import { createSongShareUrl, shareSongLink } from '../services/shareSong';

type JamPlaybackState = { roomId: string; songId: string; position: number; playing: boolean; updatedAt: number; memberCount: number };
type JamSession = { roomId: string; songId: string; role: 'host' | 'guest'; memberCount: number };
type JamAck<T> = T & { error?: string };

function emitJamRequest<T extends { error?: string }>(socket: Socket, event: string, payload: unknown) {
  return new Promise<T>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error('The listening session did not respond. Try again.')), 10000);
    socket.emit(event, payload, (response: T) => {
      window.clearTimeout(timeout);
      if (response.error) reject(new Error(response.error));
      else resolve(response);
    });
  });
}

export function App() {
  const { currentTrack, currentQueue, isPlaying, setPlayback, stopPlayback, playTrack, toggleSaved, savedTrackIds, serverTracks, token, repeatEnabled, setRepeatEnabled, shuffleEnabled, setShuffleEnabled } = useApp();
  const [searchParams] = useSearchParams();
  const sharedSongId = searchParams.get('song');
  const jamRoomId = searchParams.get('jam');
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(() => {
    const savedVolume = localStorage.getItem('sportify-volume');
    const parsedVolume = savedVolume === null ? 0.68 : Number(savedVolume);
    return Number.isFinite(parsedVolume) ? Math.max(0, Math.min(1, parsedVolume)) : 0.68;
  });
  const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const [sleepMinutes, setSleepMinutes] = useState<number | null>(null);
  const [sleepAtTrackEnd, setSleepAtTrackEnd] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const sleepTimeoutRef = useRef<number | null>(null);
  const sleepControlRef = useRef<HTMLDivElement>(null);
  const jamSocketRef = useRef<Socket | null>(null);
  const jamSocketTokenRef = useRef<string | null>(null);
  const jamSessionRef = useRef<JamSession | null>(null);
  const pendingJamStateRef = useRef<JamPlaybackState | null>(null);
  const applyJamStateRef = useRef<(state: JamPlaybackState, force?: boolean) => void>(() => {});
  const playTrackRef = useRef(playTrack);
  const currentTrackRef = useRef(currentTrack);
  const handledShareRef = useRef<string | null>(null);
  const sharedSongLoadedRef = useRef<string | null>(null);
  const lastJamSyncRef = useRef(0);
  const playerMessageTimeoutRef = useRef<number | null>(null);
  const floatingClickTimeoutRef = useRef<number | null>(null);
  const [showPlayer, setShowPlayer] = useState(true);
  const [listeningSession, setListeningSession] = useState<JamSession | null>(null);
  const [playerMessage, setPlayerMessage] = useState('');
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  playTrackRef.current = playTrack;
  currentTrackRef.current = currentTrack;

  const showPlayerMessage = useCallback((message: string) => {
    setPlayerMessage(message);
    if (playerMessageTimeoutRef.current !== null) window.clearTimeout(playerMessageTimeoutRef.current);
    playerMessageTimeoutRef.current = message ? window.setTimeout(() => setPlayerMessage(''), 5000) : null;
  }, []);

  const applyJamState = useCallback((state: JamPlaybackState, force = false) => {
    pendingJamStateRef.current = state;
    if (currentTrackRef.current?.id !== state.songId) return;
    const audio = audioRef.current;
    const position = state.position + (state.playing ? Math.max(0, Date.now() - state.updatedAt) / 1000 : 0);
    if (audio && audio.readyState >= 1 && (force || Math.abs(audio.currentTime - position) > 1.5)) {
      audio.currentTime = position;
      setElapsed(Math.floor(position));
    }
    setPlaybackBlocked(false);
    setPlayback(state.playing);
  }, [setPlayback]);
  applyJamStateRef.current = applyJamState;

  const connectJamSocket = useCallback(async (authToken: string) => {
    if (jamSocketRef.current && jamSocketTokenRef.current !== authToken) {
      jamSocketRef.current.disconnect();
      jamSocketRef.current = null;
    }
    let socket = jamSocketRef.current;
    if (!socket) {
      socket = io(apiOrigin, { auth: { token: authToken }, autoConnect: false });
      jamSocketRef.current = socket;
      jamSocketTokenRef.current = authToken;
      socket.on('connect_error', (error) => showPlayerMessage(`Listening session connection failed: ${error.message}`));
      socket.on('jam:update', (state: JamPlaybackState) => {
        if (jamSessionRef.current?.role === 'guest') applyJamStateRef.current(state);
      });
      socket.on('jam:members', (event: { roomId: string; memberCount: number }) => {
        setListeningSession((previous) => {
          if (!previous || previous.roomId !== event.roomId) return previous;
          const next = { ...previous, memberCount: event.memberCount };
          jamSessionRef.current = next;
          return next;
        });
      });
      socket.on('jam:ended', (event: { roomId: string }) => {
        if (jamSessionRef.current?.roomId !== event.roomId) return;
        jamSessionRef.current = null;
        pendingJamStateRef.current = null;
        setListeningSession(null);
        showPlayerMessage('The synchronized listening session has ended.');
      });
    }
    if (!socket.connected) {
      await new Promise<void>((resolve, reject) => {
        const cleanup = () => {
          window.clearTimeout(timeout);
          socket?.off('connect', onConnect);
          socket?.off('connect_error', onError);
        };
        const onConnect = () => { cleanup(); resolve(); };
        const onError = (error: Error) => { cleanup(); reject(error); };
        const timeout = window.setTimeout(() => { cleanup(); reject(new Error('The listening session connection timed out.')); }, 10000);
        socket?.once('connect', onConnect);
        socket?.once('connect_error', onError);
        socket?.connect();
      });
    }
    return socket;
  }, [showPlayerMessage]);

  const publishJamState = useCallback((playing?: boolean) => {
    const session = jamSessionRef.current;
    const socket = jamSocketRef.current;
    const audio = audioRef.current;
    if (!session || session.role !== 'host' || !socket?.connected || !audio) return;
    socket.emit('jam:update', {
      roomId: session.roomId,
      position: audio.currentTime,
      playing: playing ?? !audio.paused,
    });
  }, []);

  const handlePlaybackError = useCallback((error: unknown) => {
    console.error('Unable to play this track:', error);
    setPlaybackBlocked(true);
    setPlayback(false);
    showPlayerMessage('Your browser could not start playback automatically. Press Play to try again.');
  }, [setPlayback, showPlayerMessage]);

  const togglePlayerPlayback = useCallback(() => {
    if (jamSessionRef.current?.role === 'guest') {
      if (!playbackBlocked || isPlaying) {
        showPlayerMessage('The host controls playback in this listening session.');
        return;
      }
      const audio = audioRef.current;
      if (audio) audio.play().then(() => {
        setPlaybackBlocked(false);
        setPlayback(true);
      }).catch(handlePlaybackError);
      return;
    }
    const audio = audioRef.current;
    if (isPlaying) {
      audio?.pause();
      setPlayback(false);
      return;
    }
    if (!audio) {
      setPlayback(true);
      return;
    }
    audio.play().then(() => {
      setPlaybackBlocked(false);
      setPlayback(true);
    }).catch(handlePlaybackError);
  }, [handlePlaybackError, isPlaying, playbackBlocked, setPlayback, showPlayerMessage]);

  const seekBy = useCallback((seconds: number) => {
    if (jamSessionRef.current?.role === 'guest') {
      showPlayerMessage('The host controls playback in this listening session.');
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    const maxDuration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
    const nextTime = Math.max(0, Math.min(maxDuration, audio.currentTime + seconds));
    audio.currentTime = nextTime;
    setElapsed(Math.floor(nextTime));
  }, [duration, showPlayerMessage]);

  const shareCurrentTrack = useCallback(async () => {
    const track = currentTrackRef.current;
    if (!track) return;
    try {
      const session = jamSessionRef.current;
      const result = await shareSongLink(track.title, track.artist, createSongShareUrl(track.id, session?.roomId));
      if (result === 'copied') showPlayerMessage(session ? 'Listening party invite copied.' : 'Song link copied.');
      else if (result === 'shared') showPlayerMessage(session ? 'Listening party invite shared.' : 'Song link shared.');
    } catch (error) {
      showPlayerMessage(error instanceof Error ? error.message : 'The song link could not be shared.');
    }
  }, [showPlayerMessage]);

  const startListeningParty = useCallback(async () => {
    const track = currentTrackRef.current;
    if (!track) return;
    if (!token) {
      showPlayerMessage('Sign in to start a synchronized listening party.');
      return;
    }
    const currentSession = jamSessionRef.current;
    if (currentSession?.role === 'host') {
      await shareCurrentTrack();
      return;
    }
    if (currentSession?.role === 'guest') {
      showPlayerMessage('Leave the current listening party before starting another.');
      return;
    }
    let roomId: string;
    try {
      const socket = await connectJamSocket(token);
      const audio = audioRef.current;
      const response = await emitJamRequest<JamAck<{ roomId: string; state: JamPlaybackState }>>(socket, 'jam:create', {
        songId: track.id,
        position: audio?.currentTime || 0,
        playing: Boolean(audio && !audio.paused),
      });
      const session: JamSession = { roomId: response.roomId, songId: track.id, role: 'host', memberCount: response.state.memberCount };
      roomId = session.roomId;
      jamSessionRef.current = session;
      setListeningSession(session);
      pendingJamStateRef.current = response.state;
    } catch (error) {
      showPlayerMessage(error instanceof Error ? error.message : 'The listening party could not be started.');
      return;
    }
    try {
      const result = await shareSongLink(track.title, track.artist, createSongShareUrl(track.id, roomId));
      if (result === 'copied') showPlayerMessage('Listening party started. Invite link copied.');
      else if (result === 'shared') showPlayerMessage('Listening party started. Invite link shared.');
      else showPlayerMessage('Listening party started. Use Share song to send the invite.');
    } catch (error) {
      const detail = error instanceof Error ? ` ${error.message}` : '';
      showPlayerMessage(`Listening party started, but its invite could not be shared.${detail}`);
    }
  }, [connectJamSocket, showPlayerMessage, shareCurrentTrack, token]);

  const cancelSleepTimer = () => {
    if (sleepTimeoutRef.current !== null) {
      window.clearTimeout(sleepTimeoutRef.current);
      sleepTimeoutRef.current = null;
    }
    setSleepMinutes(null);
    setSleepAtTrackEnd(false);
    setSleepMenuOpen(false);
  };

  const startSleepTimer = (minutes: number) => {
    if (sleepTimeoutRef.current !== null) window.clearTimeout(sleepTimeoutRef.current);
    setSleepAtTrackEnd(false);
    setSleepMinutes(minutes);
    setSleepMenuOpen(false);
    sleepTimeoutRef.current = window.setTimeout(() => {
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        audio.pause();
        setPlayback(false);
      }
      sleepTimeoutRef.current = null;
      setSleepMinutes(null);
    }, minutes * 60 * 1000);
  };

  const startSleepAtTrackEnd = () => {
    if (sleepTimeoutRef.current !== null) {
      window.clearTimeout(sleepTimeoutRef.current);
      sleepTimeoutRef.current = null;
    }
    setSleepMinutes(null);
    setSleepAtTrackEnd(true);
    setSleepMenuOpen(false);
  };

  const closePlayer = () => {
    if (floatingClickTimeoutRef.current !== null) {
      window.clearTimeout(floatingClickTimeoutRef.current);
      floatingClickTimeoutRef.current = null;
    }
    cancelSleepTimer();
    jamSocketRef.current?.disconnect();
    jamSocketRef.current = null;
    jamSocketTokenRef.current = null;
    jamSessionRef.current = null;
    pendingJamStateRef.current = null;
    sharedSongLoadedRef.current = null;
    setListeningSession(null);
    setPlaybackBlocked(false);
    setShowPlayer(true);
    stopPlayback();
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    audio.volume = volume;
    audio.src = currentTrack.audioUrl;
    setElapsed(0);
    setDuration(0);
  }, [currentTrack]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (isPlaying) audio.play().then(() => setPlaybackBlocked(false)).catch(handlePlaybackError);
    else audio.pause();
  }, [currentTrack, handlePlaybackError, isPlaying]);

  useEffect(() => {
    localStorage.setItem('sportify-volume', String(volume));
  }, [volume]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [currentTrack, volume]);

  useEffect(() => {
    if (!sharedSongId) {
      handledShareRef.current = null;
      return;
    }
    if (handledShareRef.current === sharedSongId) return;
    handledShareRef.current = sharedSongId;
    if (!/^[a-f\d]{24}$/i.test(sharedSongId)) {
      showPlayerMessage('This song link is invalid.');
      return;
    }
    sharedSongLoadedRef.current = null;
    let active = true;
    apiRequest<{ song: ApiSong }>(`/songs/${sharedSongId}`)
      .then(({ song }) => {
        if (!active) return;
        const track: Track = toTrack(song);
        sharedSongLoadedRef.current = track.id;
        playTrackRef.current(track);
        const pending = pendingJamStateRef.current;
        if (pending?.songId === track.id) applyJamStateRef.current(pending, true);
      })
      .catch((error: unknown) => {
        if (active) showPlayerMessage(error instanceof Error ? error.message : 'The shared song could not be loaded.');
      });
    return () => { active = false; };
  }, [sharedSongId, showPlayerMessage]);

  useEffect(() => {
    if (!jamRoomId) return;
    if (!sharedSongId) {
      showPlayerMessage('This listening party link is missing its song.');
      return;
    }
    if (!token) {
      showPlayerMessage('Sign in to sync with this listening party. The song can still play on its own.');
      return;
    }
    let active = true;
    if (jamSessionRef.current && jamSessionRef.current.roomId !== jamRoomId) {
      jamSocketRef.current?.emit(jamSessionRef.current.role === 'host' ? 'jam:end' : 'jam:leave');
      jamSessionRef.current = null;
      pendingJamStateRef.current = null;
      setListeningSession(null);
    }
    connectJamSocket(token)
      .then((socket) => emitJamRequest<JamAck<{ role: 'host' | 'guest'; state: JamPlaybackState }>>(socket, 'jam:join', { roomId: jamRoomId, songId: sharedSongId }))
      .then(({ role, state }) => {
        if (!active) return;
        const session: JamSession = { roomId: jamRoomId, songId: state.songId, role, memberCount: state.memberCount };
        jamSessionRef.current = session;
        setListeningSession(session);
        applyJamStateRef.current({ ...state, position: state.position + (role === 'guest' ? 0.2 : 0) }, true);
      })
      .catch((error: unknown) => {
        if (active) showPlayerMessage(error instanceof Error ? error.message : 'Could not join this listening party.');
      });
    return () => { active = false; };
  }, [connectJamSocket, jamRoomId, sharedSongId, showPlayerMessage, token]);

  useEffect(() => {
    const pending = pendingJamStateRef.current;
    if (currentTrack && pending?.songId === currentTrack.id) applyJamState(pending, true);
  }, [applyJamState, currentTrack]);

  useEffect(() => {
    if (!listeningSession) return;
    if (currentTrack?.id === listeningSession.songId) return;
    const waitingForSharedSong = listeningSession.role === 'guest'
      && sharedSongId === listeningSession.songId
      && sharedSongLoadedRef.current !== sharedSongId;
    if (waitingForSharedSong) return;
    jamSocketRef.current?.emit(listeningSession.role === 'host' ? 'jam:end' : 'jam:leave');
    jamSessionRef.current = null;
    pendingJamStateRef.current = null;
    setListeningSession(null);
    showPlayerMessage('You left the listening party because the song changed.');
  }, [currentTrack, listeningSession, sharedSongId, showPlayerMessage]);

  useEffect(() => {
    if (token) return;
    jamSocketRef.current?.disconnect();
    jamSocketRef.current = null;
    jamSocketTokenRef.current = null;
    jamSessionRef.current = null;
    pendingJamStateRef.current = null;
    setListeningSession(null);
  }, [token]);

  useEffect(() => () => {
    if (sleepTimeoutRef.current !== null) window.clearTimeout(sleepTimeoutRef.current);
    if (playerMessageTimeoutRef.current !== null) window.clearTimeout(playerMessageTimeoutRef.current);
    if (floatingClickTimeoutRef.current !== null) window.clearTimeout(floatingClickTimeoutRef.current);
    jamSocketRef.current?.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!currentTrack || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Escape' && sleepMenuOpen) {
        setSleepMenuOpen(false);
        return;
      }
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, button, a, [role="button"]'))) return;
      if (event.code === 'Space' && !event.repeat) {
        event.preventDefault();
        togglePlayerPlayback();
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        seekBy(event.key === 'ArrowLeft' ? -5 : 5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentTrack, seekBy, sleepMenuOpen, togglePlayerPlayback]);

  useEffect(() => {
    if (!sleepMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !sleepControlRef.current?.contains(event.target)) setSleepMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [sleepMenuOpen]);

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/liked-songs" element={<CollectionPage type="liked" />} />
        <Route path="/history" element={<CollectionPage type="history" />} />
        <Route path="/playlists/:playlistId" element={<PlaylistPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/artist/:artistId" element={<ArtistPage />} />
        <Route path="/upload" element={<UploadPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/chat" element={token ? <ChatPage /> : <Navigate to="/login" replace />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/login" element={<AuthPage />} />
        <Route path="/signup" element={<AuthPage signup />} />
        <Route path="/artist-signup" element={<AuthPage artistSignup />} />
        <Route path="/reset-password" element={<AuthPage resetPassword />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {currentTrack && <audio
        className="persistent-audio"
        ref={audioRef}
        loop={repeatEnabled && !sleepAtTrackEnd}
        onPlay={() => publishJamState(true)}
        onPause={() => publishJamState(false)}
        onSeeked={() => publishJamState()}
        onTimeUpdate={(event) => {
          const audio = event.currentTarget;
          setElapsed(Math.floor(audio.currentTime));
          if (jamSessionRef.current?.role === 'host' && Date.now() - lastJamSyncRef.current >= 2000) {
            lastJamSyncRef.current = Date.now();
            publishJamState(!audio.paused);
          }
        }}
        onLoadedMetadata={(event) => {
          const audio = event.currentTarget;
          const audioDuration = audio.duration;
          setDuration(Number.isFinite(audioDuration) && audioDuration > 0 ? Math.floor(audioDuration) : 0);
          const pending = pendingJamStateRef.current;
          if (pending?.songId === currentTrack.id) applyJamStateRef.current(pending, true);
        }}
        onEnded={() => {
          if (sleepAtTrackEnd) {
            setSleepAtTrackEnd(false);
            setSleepMinutes(null);
            setPlayback(false);
            return;
          }
          if (jamSessionRef.current?.role === 'guest') {
            setPlayback(false);
            return;
          }
          const queue = currentQueue.length ? currentQueue : serverTracks;
          const index = queue.findIndex((track) => track.id === currentTrack.id);
          const shuffleCandidates = shuffleEnabled ? queue.filter((track) => track.id !== currentTrack.id) : [];
          const nextTrack = shuffleCandidates.length
            ? shuffleCandidates[Math.floor(Math.random() * shuffleCandidates.length)]
            : queue.length ? queue[(index + 1 + queue.length) % queue.length] : null;
          if (nextTrack) playTrack(nextTrack, currentQueue);
          else stopPlayback();
        }}
      />}
      {currentTrack && showPlayer && (
        <div className="player" aria-label="Music player">
          <button className="icon-button float-player-button" aria-label="Switch to floating player" title="Switch to floating player" onClick={() => { setSleepMenuOpen(false); setShowPlayer(false); }}><i className="ri-picture-in-picture-2-line" /></button>
          <div className="player-track">
            <img src={currentTrack.cover} alt="" />
            <div className="player-track-copy"><strong>{currentTrack.title}</strong><span>{currentTrack.artist}</span>{listeningSession && <span className="jam-status">{listeningSession.role === 'host' ? 'Live listening party' : 'Synced with host'} · {listeningSession.memberCount} listening</span>}</div>
            <button className="icon-button share-track-button" aria-label="Share song" title="Share song link" onClick={shareCurrentTrack}><i className="ri-share-line" /></button>
            <button className={`icon-button jam-track-button ${listeningSession?.role === 'host' ? 'is-active' : ''}`} aria-label={listeningSession?.role === 'host' ? 'Share listening party invite' : 'Start synchronized listening party'} title={listeningSession?.role === 'host' ? 'Share listening party invite' : 'Start synchronized listening party'} onClick={startListeningParty}><i className="ri-group-line" /></button>
            <button className={`icon-button like-button ${savedTrackIds.includes(currentTrack.id) ? 'is-active' : ''}`} aria-label={savedTrackIds.includes(currentTrack.id) ? 'Remove song from liked songs' : 'Add song to liked songs'} title={savedTrackIds.includes(currentTrack.id) ? 'Liked' : 'Like song'} aria-pressed={savedTrackIds.includes(currentTrack.id)} onClick={() => toggleSaved(currentTrack.id)}><i className={savedTrackIds.includes(currentTrack.id) ? 'ri-heart-fill' : 'ri-heart-line'} /></button>
            <AddToPlaylistButton track={currentTrack} compact />
          </div>
          <div className="player-center" title="Keyboard shortcuts: Space to play or pause; left/right arrows to seek 5 seconds">
            <div className="player-actions">
              <button className={`icon-button shuffle-button ${shuffleEnabled ? 'is-active' : ''}`} aria-label={shuffleEnabled ? 'Turn shuffle off' : 'Turn shuffle on'} aria-pressed={shuffleEnabled} disabled={listeningSession?.role === 'guest'} onClick={() => setShuffleEnabled(!shuffleEnabled)}><i className="ri-shuffle-line" /></button>
              <button className={`icon-button repeat-button ${repeatEnabled ? 'is-active' : ''}`} aria-label={repeatEnabled ? 'Turn song loop off' : 'Loop current song'} aria-pressed={repeatEnabled} disabled={listeningSession?.role === 'guest'} onClick={() => setRepeatEnabled(!repeatEnabled)}><i className="ri-repeat-line" /></button>
              <button className="icon-button rewind-button" aria-label="Rewind 5 seconds" disabled={listeningSession?.role === 'guest'} onClick={() => seekBy(-5)}><i className="ri-replay-5-line" /></button>
              <button className="play-button player-play" aria-label={isPlaying ? 'Pause' : 'Play'} onClick={togglePlayerPlayback}><i className={isPlaying ? 'ri-pause-fill' : 'ri-play-fill'} /></button>
              <button className="icon-button forward-button" aria-label="Forward 5 seconds" disabled={listeningSession?.role === 'guest'} onClick={() => seekBy(5)}><i className="ri-forward-5-line" /></button>
              <div className="sleep-timer-control" ref={sleepControlRef}>
                <button className={`icon-button sleep-timer-button ${sleepMinutes !== null || sleepAtTrackEnd ? 'is-active' : ''}`} aria-label={sleepAtTrackEnd ? 'Sleep timer set for end of song' : sleepMinutes !== null ? `Sleep timer set for ${sleepMinutes} minutes` : 'Sleep timer'} title={sleepAtTrackEnd ? 'Sleep timer: end of song' : sleepMinutes !== null ? `Sleep timer: ${sleepMinutes} minutes` : 'Sleep timer'} aria-expanded={sleepMenuOpen} aria-controls={sleepMenuOpen ? 'sleep-timer-menu' : undefined} disabled={listeningSession?.role === 'guest'} onClick={() => setSleepMenuOpen((open) => !open)}><i className={sleepMinutes !== null || sleepAtTrackEnd ? 'ri-moon-fill' : 'ri-moon-line'} /></button>
                {sleepMenuOpen && <div className="sleep-timer-menu" id="sleep-timer-menu" role="menu" aria-label="Sleep timer options">
                  <strong>Stop playback</strong>
                  {[5, 10, 15, 30, 45, 60].map((minutes) => <button type="button" role="menuitem" className={sleepMinutes === minutes ? 'selected' : ''} key={minutes} onClick={() => startSleepTimer(minutes)}>{minutes} minutes</button>)}
                  <button type="button" role="menuitem" className={`sleep-timer-end ${sleepAtTrackEnd ? 'selected' : ''}`} onClick={startSleepAtTrackEnd}>At the end of this song</button>
                  {(sleepMinutes !== null || sleepAtTrackEnd) && <button type="button" role="menuitem" className="sleep-timer-cancel" onClick={cancelSleepTimer}>Cancel timer</button>}
                </div>}
              </div>
              <button className="icon-button mobile-close-player-button" aria-label="Close player" onClick={closePlayer}><i className="ri-close-line" /></button>
            </div>
            <div className="timeline"><span>{formatDuration(elapsed)}</span><input aria-label="Song timeline" type="range" min="0" max={duration} value={Math.min(elapsed, duration)} disabled={!duration || listeningSession?.role === 'guest'} onChange={(event) => { const next = Number(event.target.value); setElapsed(next); if (audioRef.current) audioRef.current.currentTime = next; }} /><span>{duration > 0 ? formatDuration(duration) : currentTrack.duration}</span></div>
          </div>
          <div className="player-volume">
            <i className={volume === 0 ? 'ri-volume-mute-line' : 'ri-volume-up-line'} />
            <input aria-label="Volume" type="range" min="0" max="100" value={Math.round(volume * 100)} onChange={(event) => setVolume(Number(event.target.value) / 100)} />
            <button className="icon-button" aria-label="Close player" onClick={closePlayer}><i className="ri-close-line" /></button>
          </div>
        </div>
      )}
      {currentTrack && !showPlayer && (
        <div className={`floating-player ${isPlaying ? 'is-playing' : ''}`} aria-label="Floating music controls">
          <button className="floating-poster-button" aria-label="Open player. Double-click to toggle playback." title={`${currentTrack.title} · click to open, double-click to toggle playback`} onClick={() => {
            if (floatingClickTimeoutRef.current !== null) {
              window.clearTimeout(floatingClickTimeoutRef.current);
              floatingClickTimeoutRef.current = null;
              togglePlayerPlayback();
              return;
            }
            floatingClickTimeoutRef.current = window.setTimeout(() => {
              floatingClickTimeoutRef.current = null;
              setShowPlayer(true);
            }, 500);
          }}>
            {currentTrack.cover ? <img src={currentTrack.cover} alt="" /> : <span className="floating-poster-placeholder"><i className="ri-music-2-line" /></span>}
          </button>
        </div>
      )}
      {playerMessage && <div className="player-message" role="status"><i className="ri-information-line" /><span>{playerMessage}</span><button aria-label="Dismiss message" onClick={() => showPlayerMessage('')}><i className="ri-close-line" /></button></div>}
    </AppShell>
  );
}

export default App;
