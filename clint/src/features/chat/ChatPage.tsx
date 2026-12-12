import { useEffect, useRef, useState, type FormEvent } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useApp, type Artist } from '../../app/AppContext';
import { apiOrigin, apiRequest, assetUrl } from '../../services/api';

type ChatMessage = { from: 'artist' | 'me'; text: string; time: string };
type ApiMessage = { sender: string | { _id: string }; recipient: string | { _id: string }; body: string; createdAt: string };
type Contact = { _id: string; username: string; artistName: string; profileImage: string; role: string };

const objectIdPattern = /^[a-f\d]{24}$/i;
const idOf = (value: string | { _id: string }) => typeof value === 'string' ? value : value._id;
const displayTime = (date: string) => new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function ChatPage() {
  const { user, token } = useApp();
  const [contacts, setContacts] = useState<Artist[]>([]);
  const [active, setActive] = useState<Artist | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const socketRef = useRef<Socket | null>(null);
  const activeRef = useRef(active);
  useEffect(() => { activeRef.current = active; }, [active]);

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
      setMessages((previous) => [...previous, { from: senderId === user?.id ? 'me' : 'artist', text: message.body, time: displayTime(message.createdAt) }]);
    });
    return () => { socket.disconnect(); socketRef.current = null; };
  }, [token, user?.id]);

  useEffect(() => {
    if (!token || !active || !objectIdPattern.test(active.id)) { setMessages([]); return; }
    let activeRequest = true;
    setMessages([]);
    apiRequest<{ messages: ApiMessage[] }>(`/chat/${active.id}`, {}, token)
      .then(({ messages: savedMessages }) => {
        if (activeRequest) setMessages(savedMessages.map((message) => ({ from: idOf(message.sender) === user?.id ? 'me' : 'artist', text: message.body, time: displayTime(message.createdAt) })));
      })
      .catch((requestError: unknown) => {
        if (activeRequest) setError(requestError instanceof Error ? requestError.message : 'Conversation could not be loaded.');
      });
    return () => { activeRequest = false; };
  }, [token, active?.id, user?.id]);

  const send = (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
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
  };
  return <div className="chat-page"><div className="page-intro"><p className="eyebrow">A LITTLE MORE HUMAN</p><h1>Conversations.</h1><p>Say hello to the people behind the songs.</p></div><div className="chat-window"><aside className="chat-list"><div className="chat-list-heading"><strong>Your messages</strong><button className="icon-button" aria-label="New message" disabled={!token}><i className="ri-edit-2-line" /></button></div>{contacts.map((contact) => <button className={`chat-contact ${active?.id === contact.id ? 'active' : ''}`} key={contact.id} onClick={() => setActive(contact)}>{contact.image ? <img src={contact.image} alt="" /> : <span className="avatar"><i className="ri-user-line" /></span>}<span><strong>{contact.name}</strong><small>{contact.bio}</small></span></button>)}{!contacts.length && <p className="empty-note">{token ? 'No conversations yet.' : 'Sign in to find people and start a conversation.'}</p>}</aside><section className="chat-conversation">{active ? <><div className="conversation-head">{active.image ? <img src={active.image} alt="" /> : <span className="avatar"><i className="ri-user-line" /></span>}<div><strong>{active.name}</strong><span>{active.handle}</span></div><span className="chat-private"><i className="ri-lock-line" /> PRIVATE</span></div>{error && <p className="form-error chat-error"><i className="ri-error-warning-line" /> {error}</p>}<div className="conversation-body">{messages.length ? messages.map((message, index) => <div key={`${message.time}-${index}`} className={`message-row ${message.from === 'me' ? 'outgoing' : ''}`}>{message.from !== 'me' && active.image && <img src={active.image} alt="" />}<div><p>{message.text}</p><small>{message.time}</small></div></div>) : <p className="empty-note">No messages here yet. Start the conversation.</p>}</div><form className="chat-compose" onSubmit={send}><input aria-label="Message" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={`Say something kind to ${active.name}...`} /><button aria-label="Send message" disabled={!token}><i className="ri-arrow-up-line" /></button></form></> : <div className="chat-empty"><i className="ri-chat-3-line" /><p>{token ? 'Choose someone to start a conversation.' : 'Sign in to message listeners and artists.'}</p></div>}</section></div><p className="chat-note"><i className="ri-information-line" /> Messages are private. Please be kind and give artists the space they need.</p>{error && !active && <p className="form-error chat-error"><i className="ri-error-warning-line" /> {error}</p>}</div>;
}
