import { createContext, useContext, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { apiRequest, assetUrl, getDeviceId } from '../services/api';
import { formatDuration } from '../services/audioMetadata';

export type Track = {
  id: string;
  title: string;
  artist: string;
  artistId: string;
  createdByAdmin?: boolean;
  cover: string;
  duration: string;
  audioUrl: string;
  tags?: string[];
};

export type Artist = {
  id: string;
  name: string;
  handle: string;
  image: string;
  followers: number;
  posts: number;
  bio: string;
};
export type Playlist = { id: string; name: string; songIds: string[]; isPublic?: boolean; ownerName?: string };

type Theme = 'system' | 'light' | 'dark';
type UserProfile = { id?: string; username: string; email: string; role: string; artistStatus?: 'none' | 'pending' | 'approved' | 'rejected'; artistName?: string; bio?: string; profileImage?: string };
type AppContextValue = {
  user: UserProfile | null;
  token: string | null;
  authenticate: (user: UserProfile, token: string) => void;
  updateUser: (updates: Partial<UserProfile>) => void;
  logout: () => Promise<void>;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  currentTrack: Track | null;
  currentQueue: Track[];
  isPlaying: boolean;
  playTrack: (track: Track, queue?: Track[]) => void;
  setPlayback: (playing: boolean) => void;
  togglePlayback: () => void;
  stopPlayback: () => void;
  repeatEnabled: boolean;
  setRepeatEnabled: (enabled: boolean) => void;
  shuffleEnabled: boolean;
  setShuffleEnabled: (enabled: boolean) => void;
  savedTrackIds: string[];
  toggleSaved: (id: string) => void;
  followedIds: string[];
  toggleFollow: (id: string) => void;
  removeFollow: (id: string) => void;
  history: Track[];
  notificationCount: number;
  setNotificationCount: Dispatch<SetStateAction<number>>;
  uploadedTracks: Track[];
  addUpload: (track: Track) => void;
  updateUpload: (track: Track) => void;
  removeUpload: (trackId: string) => void;
  playlists: Playlist[];
  publicPlaylists: Playlist[];
  addPlaylist: (name: string, isPublic?: boolean) => Promise<void>;
  addTrackToPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  updatePlaylistName: (playlistId: string, name: string) => Promise<void>;
  updatePlaylistVisibility: (playlistId: string, isPublic: boolean) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  serverTracks: Track[];
  serverArtists: Artist[];
  catalogLoading: boolean;
  catalogError: string;
};

const Context = createContext<AppContextValue | null>(null);
const objectIdPattern = /^[a-f\d]{24}$/i;
const isDatabaseId = (id: string) => objectIdPattern.test(id);
const stored = <T,>(key: string, fallback: T): T => {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
};
export type ApiSong = { _id: string; title: string; artistName: string; audioUrl: string; posterUrl: string; duration: number; tags?: string[]; createdByAdmin?: boolean; artist: { _id: string } | string };
export type ApiArtist = { _id: string; username: string; artistName?: string; profileImage?: string; followers?: string[]; followerCount?: number; postCount: number; bio?: string };
export type ApiPlaylist = { _id: string; name: string; isPublic: boolean; songs: ApiSong[]; owner?: { username: string; artistName?: string } | string };
export const toTrack = (song: ApiSong): Track => ({
  id: song._id,
  title: song.title,
  artist: song.createdByAdmin ? 'Spotify' : song.artistName,
  artistId: typeof song.artist === 'string' ? song.artist : song.artist._id,
  createdByAdmin: song.createdByAdmin ?? false,
  cover: song.posterUrl ? assetUrl(song.posterUrl) : '',
  duration: song.duration > 0 ? formatDuration(song.duration) : '—:—',
  audioUrl: assetUrl(song.audioUrl),
  tags: song.tags ?? [],
});
export const toArtist = (artist: ApiArtist): Artist => ({
  id: artist._id,
  name: artist.artistName || artist.username,
  handle: `@${artist.username}`,
  image: artist.profileImage ? assetUrl(artist.profileImage) : '',
  followers: artist.followerCount ?? artist.followers?.length ?? 0,
  posts: artist.postCount,
  bio: artist.bio || '',
});

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppContextValue['user']>(() => stored('sportify-user', null));
  const [token, setToken] = useState<string | null>(() => stored('sportify-token', null));
  const [theme, setTheme] = useState<Theme>(() => stored('sportify-theme', 'dark'));
  const [currentTrack, setCurrentTrack] = useState<Track | null>(() => {
    const track = stored<Track | null>('sportify-track', null);
    return track && isDatabaseId(track.id) ? track : null;
  });
  const [currentQueue, setCurrentQueue] = useState<Track[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [repeatEnabled, setRepeatEnabled] = useState(false);
  const [shuffleEnabled, setShuffleEnabled] = useState(false);
  const [savedTrackIds, setSavedTrackIds] = useState<string[]>(() => stored<string[]>('sportify-saved', []).filter(isDatabaseId));
  const [followedIds, setFollowedIds] = useState<string[]>(() => stored<string[]>('sportify-following', []).filter(isDatabaseId));
  const [history, setHistory] = useState<Track[]>(() => stored<Track[]>('sportify-history', []).filter((track) => track && isDatabaseId(track.id)));
  const [notificationCount, setNotificationCount] = useState(0);
  const [uploadedTracks, setUploadedTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>(() => stored<Playlist[]>('sportify-playlists', []).map((playlist) => ({ ...playlist, songIds: playlist.songIds.filter(isDatabaseId) })));
  const [publicPlaylists, setPublicPlaylists] = useState<Playlist[]>([]);
  const [serverTracks, setServerTracks] = useState<Track[]>([]);
  const [serverArtists, setServerArtists] = useState<Artist[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');

  useEffect(() => { localStorage.setItem('sportify-user', JSON.stringify(user)); }, [user]);
  useEffect(() => { if (token) localStorage.setItem('sportify-token', JSON.stringify(token)); else localStorage.removeItem('sportify-token'); }, [token]);
  useEffect(() => { localStorage.setItem('sportify-theme', JSON.stringify(theme)); document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { localStorage.setItem('sportify-track', JSON.stringify(currentTrack)); }, [currentTrack]);
  useEffect(() => { localStorage.setItem('sportify-saved', JSON.stringify(savedTrackIds)); }, [savedTrackIds]);
  useEffect(() => { localStorage.setItem('sportify-following', JSON.stringify(followedIds)); }, [followedIds]);
  useEffect(() => { localStorage.setItem('sportify-history', JSON.stringify(history)); }, [history]);
  useEffect(() => { localStorage.setItem('sportify-playlists', JSON.stringify(playlists)); }, [playlists]);
  useEffect(() => {
    let active = true;
    setCatalogLoading(true);
    setCatalogError('');
    setServerTracks([]);
    setServerArtists([]);
    Promise.all([
      apiRequest<{ songs: ApiSong[] }>('/songs', {}, token),
      apiRequest<{ artists: ApiArtist[] }>('/users/artists', {}, token),
    ]).then(([songResult, artistResult]) => {
      if (!active) return;
      setServerTracks(songResult.songs.map(toTrack));
      setServerArtists(artistResult.artists.map(toArtist));
    }).catch((error: unknown) => {
      if (!active) return;
      setServerTracks([]);
      setServerArtists([]);
      setCatalogError(error instanceof Error ? error.message : 'The music library could not be loaded.');
    }).finally(() => {
      if (active) setCatalogLoading(false);
    });
    return () => { active = false; };
  }, [token]);
  useEffect(() => {
    if (!token) return;
    apiRequest<{ notifications: { read: boolean }[] }>('/users/notifications', {}, token)
      .then(({ notifications }) => setNotificationCount(notifications.filter((item) => !item.read).length))
      .catch((error: unknown) => console.error('Unable to load notification count:', error));
  }, [token]);
  useEffect(() => {
    if (!token) return;
    apiRequest<{ following: { _id: string }[] }>('/users/following', {}, token)
      .then(({ following }) => setFollowedIds(following.map((artist) => artist._id)))
      .catch((error: unknown) => console.error('Unable to load followed artists:', error));
    apiRequest<{ songs: { _id: string }[] }>('/songs/me/liked', {}, token)
      .then(({ songs }) => setSavedTrackIds(songs.map((song) => song._id)))
      .catch((error: unknown) => console.error('Unable to load liked songs:', error));
    apiRequest<{ playlists: ApiPlaylist[] }>('/playlists', {}, token)
      .then(({ playlists: savedPlaylists }) => setPlaylists(savedPlaylists.map((playlist) => ({ id: playlist._id, name: playlist.name, songIds: playlist.songs.map((song) => song._id), isPublic: playlist.isPublic }))))
      .catch((error: unknown) => console.error('Unable to load playlists:', error));
    apiRequest<{ history: { song: ApiSong; playedAt: string }[] }>('/users/history', {}, token)
      .then(({ history: savedHistory }) => setHistory(savedHistory.map((entry) => toTrack(entry.song))))
      .catch((error: unknown) => console.error('Unable to load listening history:', error));
  }, [token]);
  useEffect(() => {
    let active = true;
    apiRequest<{ playlists: ApiPlaylist[] }>('/playlists/public', {}, token)
      .then(({ playlists: visiblePlaylists }) => {
        if (active) setPublicPlaylists(visiblePlaylists.map((playlist) => ({
          id: playlist._id,
          name: playlist.name,
          songIds: playlist.songs.map((song) => song._id),
          isPublic: playlist.isPublic,
          ownerName: typeof playlist.owner === 'string' ? undefined : playlist.owner?.artistName || playlist.owner?.username,
        })));
      })
      .catch((error: unknown) => {
        if (active) console.error('Unable to load public playlists:', error);
      });
    return () => { active = false; };
  }, [token]);

  const value = useMemo<AppContextValue>(() => ({
    user,
    token,
    authenticate: (nextUser, nextToken) => { setUser(nextUser); setToken(nextToken); },
    updateUser: (updates) => setUser((previous) => previous ? { ...previous, ...updates } : previous),
    logout: async () => {
      if (token) {
        try {
          await apiRequest('/auth/logout', { method: 'POST', body: JSON.stringify({ deviceId: getDeviceId() }) }, token);
        } catch (error) {
          console.error('Unable to end the server session:', error);
        }
      }
      setUser(null);
      setToken(null);
      setCurrentTrack(null);
      setCurrentQueue([]);
      setIsPlaying(false);
      setSavedTrackIds([]);
      setFollowedIds([]);
      setHistory([]);
      setNotificationCount(0);
      setUploadedTracks([]);
      setPlaylists([]);
    },
    theme,
    setTheme,
    currentTrack,
    currentQueue,
    isPlaying,
    repeatEnabled,
    setRepeatEnabled,
    shuffleEnabled,
    setShuffleEnabled,
    setPlayback: setIsPlaying,
    playTrack: (track, queue = []) => {
      setCurrentTrack(track);
      setCurrentQueue(queue);
      setIsPlaying(true);
      setHistory((previous) => [track, ...previous.filter((item) => item.id !== track.id)].slice(0, 20));
      if (token && /^[a-f\d]{24}$/i.test(track.id)) {
        apiRequest(`/songs/${track.id}/play`, { method: 'POST' }, token)
          .catch((error: unknown) => console.error('Unable to record song play:', error));
      }
    },
    togglePlayback: () => setIsPlaying((playing) => !playing),
    stopPlayback: () => { setCurrentTrack(null); setCurrentQueue([]); setIsPlaying(false); },
    savedTrackIds,
    toggleSaved: (id) => {
      if (token && /^[a-f\d]{24}$/i.test(id)) {
        apiRequest<{ liked: boolean }>(`/songs/${id}/like`, { method: 'POST' }, token)
          .then(({ liked }) => setSavedTrackIds((previous) => liked ? [...new Set([...previous, id])] : previous.filter((item) => item !== id)))
          .catch((error: unknown) => console.error('Unable to update liked songs:', error));
        return;
      }
      setSavedTrackIds((previous) => previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]);
    },
    followedIds,
    toggleFollow: (id) => {
      if (token && /^[a-f\d]{24}$/i.test(id)) {
        apiRequest<{ following: boolean }>(`/users/artists/${id}/follow`, { method: 'POST' }, token)
          .then(({ following }) => setFollowedIds((previous) => following ? [...new Set([...previous, id])] : previous.filter((item) => item !== id)))
          .catch((error: unknown) => console.error('Unable to update followed artists:', error));
        return;
      }
      setFollowedIds((previous) => previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]);
    },
    removeFollow: (id) => setFollowedIds((previous) => previous.filter((item) => item !== id)),
    history,
    notificationCount,
    setNotificationCount,
    uploadedTracks,
    addUpload: (track) => {
      setUploadedTracks((previous) => [track, ...previous.filter((item) => item.id !== track.id)]);
      setServerTracks((previous) => [track, ...previous.filter((item) => item.id !== track.id)]);
    },
    updateUpload: (updatedTrack) => {
      setUploadedTracks((previous) => previous.map((track) => track.id === updatedTrack.id ? updatedTrack : track));
      setServerTracks((previous) => previous.map((track) => track.id === updatedTrack.id ? updatedTrack : track));
      setCurrentTrack((track) => track?.id === updatedTrack.id ? updatedTrack : track);
      setCurrentQueue((queue) => queue.map((track) => track.id === updatedTrack.id ? updatedTrack : track));
      setHistory((previous) => previous.map((track) => track.id === updatedTrack.id ? updatedTrack : track));
    },
    removeUpload: (trackId) => {
      setUploadedTracks((previous) => previous.filter((track) => track.id !== trackId));
      setServerTracks((previous) => previous.filter((track) => track.id !== trackId));
    },
    playlists,
    publicPlaylists,
    serverTracks,
    serverArtists,
    catalogLoading,
    catalogError,
    addPlaylist: async (name, isPublic = false) => {
      if (token) {
        const result = await apiRequest<{ playlist: { _id: string; name: string; isPublic: boolean } }>('/playlists', { method: 'POST', body: JSON.stringify({ name, isPublic }) }, token);
        const created = { id: result.playlist._id, name: result.playlist.name, songIds: [], isPublic: result.playlist.isPublic, ownerName: user?.artistName || user?.username };
        setPlaylists((previous) => [created, ...previous]);
        if (created.isPublic) setPublicPlaylists((previous) => [created, ...previous.filter((playlist) => playlist.id !== created.id)]);
      } else {
        setPlaylists((previous) => [{ id: `playlist-${Date.now()}`, name, songIds: [], isPublic: false }, ...previous]);
      }
    },
    addTrackToPlaylist: async (playlistId, trackId) => {
      if (token && /^[a-f\d]{24}$/i.test(playlistId) && /^[a-f\d]{24}$/i.test(trackId)) {
        await apiRequest(`/playlists/${playlistId}/songs`, { method: 'POST', body: JSON.stringify({ songId: trackId }) }, token);
      }
      setPlaylists((previous) => previous.map((playlist) => playlist.id === playlistId && !playlist.songIds.includes(trackId) ? { ...playlist, songIds: [...playlist.songIds, trackId] } : playlist));
      setPublicPlaylists((previous) => previous.map((playlist) => playlist.id === playlistId && !playlist.songIds.includes(trackId) ? { ...playlist, songIds: [...playlist.songIds, trackId] } : playlist));
    },
    removeTrackFromPlaylist: async (playlistId, trackId) => {
      if (token && /^[a-f\d]{24}$/i.test(playlistId) && /^[a-f\d]{24}$/i.test(trackId)) {
        await apiRequest(`/playlists/${playlistId}/songs/${trackId}`, { method: 'DELETE' }, token);
      }
      setPlaylists((previous) => previous.map((playlist) => playlist.id === playlistId ? { ...playlist, songIds: playlist.songIds.filter((id) => id !== trackId) } : playlist));
      setPublicPlaylists((previous) => previous.map((playlist) => playlist.id === playlistId ? { ...playlist, songIds: playlist.songIds.filter((id) => id !== trackId) } : playlist));
    },
    updatePlaylistName: async (playlistId, name) => {
      if (token && /^[a-f\d]{24}$/i.test(playlistId)) {
        await apiRequest(`/playlists/${playlistId}`, { method: 'PATCH', body: JSON.stringify({ name }) }, token);
      }
      setPlaylists((previous) => previous.map((playlist) => playlist.id === playlistId ? { ...playlist, name } : playlist));
      setPublicPlaylists((previous) => previous.map((playlist) => playlist.id === playlistId ? { ...playlist, name } : playlist));
    },
    updatePlaylistVisibility: async (playlistId, isPublic) => {
      const playlist = playlists.find((item) => item.id === playlistId);
      if (!playlist) throw new Error('Playlist not found.');
      if (/^[a-f\d]{24}$/i.test(playlistId)) {
        if (!token) throw new Error('Sign in to update playlist visibility.');
        await apiRequest(`/playlists/${playlistId}`, { method: 'PATCH', body: JSON.stringify({ name: playlist.name, isPublic }) }, token);
      } else if (isPublic) {
        throw new Error('Sign in to publish this playlist.');
      }
      const updated = { ...playlist, isPublic, ownerName: user?.artistName || user?.username };
      setPlaylists((previous) => previous.map((item) => item.id === playlistId ? updated : item));
      setPublicPlaylists((previous) => isPublic
        ? [updated, ...previous.filter((item) => item.id !== playlistId)]
        : previous.filter((item) => item.id !== playlistId));
    },
    deletePlaylist: async (playlistId) => {
      if (/^[a-f\d]{24}$/i.test(playlistId)) {
        if (!token) throw new Error('Sign in to delete this playlist.');
        await apiRequest(`/playlists/${playlistId}`, { method: 'DELETE' }, token);
      }
      setPlaylists((previous) => previous.filter((playlist) => playlist.id !== playlistId));
      setPublicPlaylists((previous) => previous.filter((playlist) => playlist.id !== playlistId));
    },
  }), [user, token, theme, currentTrack, currentQueue, isPlaying, repeatEnabled, shuffleEnabled, savedTrackIds, followedIds, history, notificationCount, uploadedTracks, playlists, publicPlaylists, serverTracks, serverArtists, catalogLoading, catalogError]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useApp() {
  const context = useContext(Context);
  if (!context) throw new Error('useApp must be used inside AppProvider');
  return context;
}
