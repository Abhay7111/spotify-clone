import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { io, type Socket } from 'socket.io-client';
import { toTrack, useApp, type ApiSong, type Artist } from '../../app/AppContext';
import { apiOrigin, apiRequest, assetUrl } from '../../services/api';

type SharedSong = { id: string; href: string; isJam: boolean };
type ChatMessage = { from: 'artist' | 'me'; text: string; time: string; sharedSong?: SharedSong };
type ApiMessage = { sender: string | { _id: string }; recipient: string | { _id: string }; body: string; createdAt: string };
type Contact = { _id: string; username: string; artistName: string; profileImage: string; role: string };

const objectIdPattern = /^[a-f\d]{24}$/i;
const idOf = (value: string | { _id: string }) => typeof value === 'string' ? value : value._id;
const displayTime = (date: string) => new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function sharedSongFromBody(body: string): SharedSong | undefined {
  const command = body.trim().match(/^\/song\s+([a-f\d]{24})$/i);
  let songId = command?.[1];
  let jamId: string | null = null;
  if (!songId) {
    const rawUrl = body.match(/(?:https?:\/\/[^\s]+|\/\?[^\s]+)/)?.[0]?.replace(/[),.!?]+$/, '');
    if (!rawUrl) return undefined;
    try {
      const url = new URL(rawUrl, window.location.origin);
      songId = url.searchParams.get('song') || undefined;
      jamId = url.searchParams.get('jam');
    } catch { return undefined; }
  }
  if (!songId || !objectIdPattern.test(songId)) return undefined;
  const params = new URLSearchParams({ song: songId });
  if (jamId && /^[a-f\d-]{36}$/i.test(jamId)) params.set('jam', jamId);
  return { id: songId, href: `/?${params.toString()}`, isJam: params.has('jam') };
}

function mapMessage(message: ApiMessage, ownUserId?: string): ChatMessage {
  return {
    from: idOf(message.sender) === ownUserId ? 'me' : 'artist',
    text: message.body,
    time: displayTime(message.createdAt),
    sharedSong: sharedSongFromBody(message.body),
  };
}

export function ChatPage() {
  const { user, token, serverTracks, playTrack } = useApp();
  const [contacts, setContacts] = useState<Artist[]>([]);
  const [active, setActive] = useState<Artist | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [songPickerOpen, setSongPickerOpen] = useState(false);
  const [songQuery, setSongQuery] = useState('');
  const socketRef = useRef<Socket | null>(null);
  const activeRef = useRef(active);
  const messageEndRef = useRef<HTMLDivElement>(null);
  useEffect(() => { activeRef.current = active; }, [active]);
  useEffect(() => { messageEndRef.current?.scrollIntoView({ block: 'end' }); }, [messages]);

  useEffect(() => {
    setContacts([]);
    setActive(null);
    setMessages([]);
    setError('');
    if (!token) return;
    let activeRequest = true;
    apiRequest<{ contacts: Contact[] }>('/chat/contacts', {}, token)
      .then(({ contacts: savedContacts }) => {
        if (!activeRequest) return;
        const mapped = savedContacts.map((contact) => ({
          id: contact._id,
          name: contact.artistName || contact.username,
          handle: `@${contact.username}`,
          image: contact.profileImage ? assetUrl(contact.profileImage) : '',
          followers: 0,
          posts: 0,
          bio: contact.role,
        }));
        setContacts(mapped);
        if (mapped.length) setActive(mapped[0]);
        setError('');
      })
      .catch((requestError: unknown) => {
        if (activeRequest) setError(requestError instanceof Error ? requestError.message : 'Contacts could not be loaded.');
      });
    return () => { activeRequest = false; };
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const socket = io(apiOrigin, { auth: { token } });
    socketRef.current = socket;
    socket.on('connect_error', (connectError) => setError(`Chat connection failed: ${connectError.message}`));
    socket.on('new_message', (message: ApiMessage) => {
      const current = activeRef.current;
      if (!current) return;
      const senderId = idOf(message.sender);
      const recipientId = idOf(message.recipient);
      if (senderId !== current.id && recipientId !== current.id) return;
      setMessages((previous) => [...previous, mapMessage(message, user?.id)]);
    });
    return () => { socket.disconnect(); socketRef.current = null; };
  }, [token, user?.id]);

  useEffect(() => {
    if (!token || !active || !objectIdPattern.test(active.id)) { setMessages([]); return; }
    let activeRequest = true;
    setMessages([]);
    apiRequest<{ messages: ApiMessage[] }>(`/chat/${active.id}`, {}, token)
      .then(({ messages: savedMessages }) => {
        if (activeRequest) setMessages(savedMessages.map((message) => mapMessage(message, user?.id)));
      })
      .catch((requestError: unknown) => {
        if (activeRequest) setError(requestError instanceof Error ? requestError.message : 'Conversation could not be loaded.');
      });
    return () => { activeRequest = false; };
  }, [token, active?.id, user?.id]);

  const sendBody = (body: string) => {
    if (!body) return;
    if (token && active && objectIdPattern.test(active.id)) {
      if (!socketRef.current?.connected) { setError('Chat is not connected. Please try again in a moment.'); return; }
      socketRef.current.emit('send_message', { recipientId: active.id, body }, (result: { error?: string; message?: ApiMessage }) => {
        if (result.error) { setError(result.error); return; }
        if (!result.message) { setError('Message could not be confirmed.'); return; }
        setError('');
      });
    } else { setError('Sign in and select a conversation to send a message.'); return; }
    setDraft('');
    setSongPickerOpen(false);
    setSongQuery('');
  };

  const send = (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    if (/^\/song$/i.test(body)) {
      setSongPickerOpen(true);
      setSongQuery('');
      return;
    }
    if (/^\/song(?:\s|$)/i.test(body) && !sharedSongFromBody(body)) {
      setError('Use /song to choose a song from the library.');
      return;
    }
    sendBody(body);
  };

  const playSharedSong = async (songId: string) => {
    const availableTrack = serverTracks.find((track) => track.id === songId);
    if (availableTrack) {
      playTrack(availableTrack);
      setError('');
      return;
    }
    try {
      const { song } = await apiRequest<{ song: ApiSong }>(`/songs/${songId}`);
      playTrack(toTrack(song));
      setError('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'The shared song could not be loaded.');
    }
  };

  const songsToShare = serverTracks.filter((track) => {
    const search = songQuery.trim().toLowerCase();
    return !search || `${track.title} ${track.artist}`.toLowerCase().includes(search);
  }).slice(0, 8);
  const latestSharedSong = useMemo(() => [...messages].reverse().find((message) => message.sharedSong)?.sharedSong, [messages]);
  const selectedSong = latestSharedSong && serverTracks.find((track) => track.id === latestSharedSong.id);

  return <div className="chat-page">
    <div className="page-intro"><p className="eyebrow">A LITTLE MORE HUMAN</p><h1>Conversations.</h1><p>Say hello to the people behind the songs.</p></div>
    <div className="chat-window">
      <aside className="chat-list">
        <div className="chat-list-heading"><strong>Your messages</strong><button className="icon-button" aria-label="New message" disabled={!token}><i className="ri-edit-2-line" /></button></div>
        {contacts.map((contact) => <button className={`chat-contact ${active?.id === contact.id ? 'active' : ''}`} key={contact.id} onClick={() => setActive(contact)}>{contact.image ? <img src={contact.image} alt="" /> : <span className="avatar"><i className="ri-user-line" /></span>}<span><strong>{contact.name}</strong><small>{contact.bio}</small></span></button>)}
        {!contacts.length && <p className="empty-note">{token ? 'No conversations yet.' : 'Sign in to find people and start a conversation.'}</p>}
      </aside>
      <section className="chat-conversation">
        {active ? <>
          <div className="conversation-head">
            {active.image ? <img src={active.image} alt="" /> : <span className="avatar"><i className="ri-user-line" /></span>}
            <div><strong>{active.name}</strong><span>{active.handle}</span></div>
            {latestSharedSong && (latestSharedSong.isJam
              ? <Link className="chat-listen-button" to={latestSharedSong.href}><i className="ri-group-line" />Join listening</Link>
              : <button className="chat-listen-button" type="button" onClick={() => playSharedSong(latestSharedSong.id)}><i className="ri-play-fill" />{`Play ${selectedSong?.title || 'shared song'}`}</button>)}
            <span className="chat-private"><i className="ri-lock-line" /> PRIVATE</span>
          </div>
          {error && <p className="form-error chat-error"><i className="ri-error-warning-line" /> {error}</p>}
          <div className="conversation-body" aria-live="polite">
            {messages.length ? messages.map((message, index) => {
              const sharedSong = message.sharedSong;
              const sharedTrack = sharedSong && serverTracks.find((track) => track.id === sharedSong.id);
              return <div key={`${message.time}-${index}`} className={`message-row ${message.from === 'me' ? 'outgoing' : ''}`}>
                {message.from !== 'me' && active.image && <img src={active.image} alt="" />}
                <div>{sharedSong ? (sharedSong.isJam
                  ? <Link className="shared-song-message" to={sharedSong.href}><i className="ri-group-line" /><span><strong>{sharedTrack?.title || 'Shared song'}</strong><small>Open listening party</small></span><i className="ri-arrow-right-line" /></Link>
                  : <button className="shared-song-message" type="button" onClick={() => playSharedSong(sharedSong.id)}><i className="ri-play-fill" /><span><strong>{sharedTrack?.title || 'Shared song'}</strong><small>Play song</small></span><i className="ri-arrow-right-line" /></button>) : <p>{message.text}</p>}<small>{message.time}</small></div>
              </div>;
            }) : <p className="empty-note">No messages here yet. Start the conversation.</p>}
            <div ref={messageEndRef} />
          </div>
          {songPickerOpen && <div className="chat-song-picker">
            <div className="chat-song-picker-heading"><strong>Share a song</strong><button className="icon-button" type="button" aria-label="Close song picker" onClick={() => setSongPickerOpen(false)}><i className="ri-close-line" /></button></div>
            <input aria-label="Search songs to share" value={songQuery} onChange={(event) => setSongQuery(event.target.value)} placeholder="Find a song..." />
            {songsToShare.length ? songsToShare.map((track) => <div className="chat-song-option" key={track.id}>{track.cover ? <img src={track.cover} alt="" /> : <span className="chat-song-placeholder"><i className="ri-music-2-line" /></span>}<button className="chat-song-details" type="button" onClick={() => sendBody(`/song ${track.id}`)}><strong>{track.title}</strong><small>{track.artist}</small></button><button className="chat-song-play" type="button" aria-label={`Play ${track.title}`} title={`Play ${track.title}`} onClick={() => playTrack(track)}><i className="ri-play-fill" /></button><button className="chat-song-send" type="button" aria-label={`Send ${track.title}`} title={`Send ${track.title}`} onClick={() => sendBody(`/song ${track.id}`)}><i className="ri-send-plane-line" /></button></div>) : <p className="empty-note">No songs found to share.</p>}
          </div>}
          <form className="chat-compose" onSubmit={send}>
            <input aria-label="Message" value={draft} onChange={(event) => { setDraft(event.target.value); if (/^\/song\b/i.test(event.target.value.trim())) setSongPickerOpen(true); }} placeholder={`Say something kind to ${active.name}...`} />
            <button type="button" className={`chat-share-song ${songPickerOpen ? 'active' : ''}`} aria-label="Share a song" title="Share a song" onClick={() => { setSongPickerOpen((open) => !open); setSongQuery(''); }}><i className="ri-music-2-line" /><span>Share song</span></button>
            <button type="submit" aria-label="Send message" disabled={!token}><i className="ri-arrow-up-line" /></button>
          </form>
        </> : <div className="chat-empty"><i className="ri-chat-3-line" /><p>{token ? 'Choose someone to start a conversation.' : 'Sign in to message listeners and artists.'}</p></div>}
      </section>
    </div>
    <p className="chat-note"><i className="ri-information-line" /> Messages are private. Please be kind and give artists the space they need.</p>
    {error && !active && <p className="form-error chat-error"><i className="ri-error-warning-line" /> {error}</p>}
  </div>;
}
