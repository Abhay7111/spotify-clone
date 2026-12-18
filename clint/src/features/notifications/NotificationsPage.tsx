import { useEffect, useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../../app/AppContext';
import { apiRequest } from '../../services/api';

type NotificationItem = { id: string; icon: string; title: string; detail: string; time: string; unread: boolean; tone: string; targetType?: 'song' | 'playlist'; targetId?: string };

export function NotificationsPage() {
  const { token, setNotificationCount } = useApp();
  const navigate = useNavigate();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    setItems([]);
    setError('');
    if (!token) return;
    let active = true;
    apiRequest<{ notifications: { _id: string; title: string; body: string; createdAt: string; read: boolean; targetType?: 'song' | 'playlist'; targetId?: string }[] }>('/users/notifications', {}, token)
      .then(({ notifications }) => {
        if (active) setItems(notifications.map((item) => ({
          id: item._id,
          icon: 'ri-notification-3-line',
          title: item.title,
          detail: item.body,
          time: new Date(item.createdAt).toLocaleString(),
          unread: !item.read,
          tone: 'sage',
          targetType: item.targetType,
          targetId: item.targetId,
        })));
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Notifications could not be loaded.');
      });
    return () => { active = false; };
  }, [token]);

  const markAll = async () => {
    setError('');
    try {
      if (token) await Promise.all(items.filter((item) => item.unread).map((item) => apiRequest(`/users/notifications/${item.id}/read`, { method: 'PATCH' }, token)));
      setItems((previous) => previous.map((item) => ({ ...item, unread: false })));
      setNotificationCount(0);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Notifications could not be updated.');
    }
  };

  const markRead = async (item: NotificationItem) => {
    if (!item.unread) return true;
    if (!token) return false;
    setError('');
    try {
      await apiRequest(`/users/notifications/${item.id}/read`, { method: 'PATCH' }, token);
      setItems((previous) => previous.map((entry) => entry.id === item.id ? { ...entry, unread: false } : entry));
      setNotificationCount((count) => Math.max(0, count - 1));
      return true;
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Notification could not be marked as read.');
      return false;
    }
  };

  const openNotification = async (event: MouseEvent<HTMLAnchorElement>, item: NotificationItem, destination: string) => {
    if (!item.unread) return;
    event.preventDefault();
    if (await markRead(item)) navigate(destination);
  };

  const summary = !token ? 'Sign in to see notifications from your community.' : items.length ? 'You’re all caught up.' : 'No notifications yet.';

  return (
    <div className="notifications-page">
      <div className="page-intro notification-intro">
        <div><p className="eyebrow">THE GOOD THINGS, IN ONE PLACE</p><h1>Your notifications.</h1><p>New music, kind notes, and the people finding each other.</p></div>
        {token && <button className="text-link" onClick={markAll}>Mark all as read <i className="ri-check-double-line" /></button>}
      </div>
      {error && <p className="form-error"><i className="ri-error-warning-line" /> {error}</p>}
      {token && <div className="notification-filters"><button className="active">All activity</button><button>Music</button><button>People</button><button>Comments</button></div>}
      <div className="notification-list">
        {items.map((item) => {
          const content = <><span className={`notification-icon ${item.tone}`}><i className={item.icon} /></span><div className="notification-copy"><strong>{item.title}</strong><p>{item.detail}</p><small>{item.time}</small></div>{item.unread && <span className="unread-indicator">NEW</span>}{item.targetType && <i className="ri-arrow-right-line notification-open-icon" aria-hidden="true" />}</>;
          const className = `notification-item ${item.unread ? 'unread' : ''} ${item.targetType ? 'has-target' : ''}`;
          if (item.targetType === 'song' && item.targetId) {
            const destination = `/?song=${encodeURIComponent(item.targetId)}`;
            return <Link className={className} key={item.id} to={destination} onClick={(event) => { void openNotification(event, item, destination); }}>{content}</Link>;
          }
          if (item.targetType === 'playlist' && item.targetId) {
            const destination = `/playlists/${encodeURIComponent(item.targetId)}`;
            return <Link className={className} key={item.id} to={destination} onClick={(event) => { void openNotification(event, item, destination); }}>{content}</Link>;
          }
          return <article className={className} key={item.id}>{content}{item.unread && <button className="notification-mark-read" type="button" onClick={() => { void markRead(item); }}>Mark as read</button>}</article>;
        })}
      </div>
      <div className="notification-end">
        <i className="ri-sparkling-line" /><p>{summary}</p>
        {!token && <Link to="/login">Sign in <i className="ri-arrow-right-line" /></Link>}
        {token && <Link to="/search">Discover music <i className="ri-arrow-right-line" /></Link>}
      </div>
    </div>
  );
}
