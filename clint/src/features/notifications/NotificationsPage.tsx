import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../app/AppContext';
import { apiRequest } from '../../services/api';

type NotificationItem = { id: string; icon: string; title: string; detail: string; time: string; unread: boolean; tone: string; targetType?: 'song' | 'playlist'; targetId?: string };

export function NotificationsPage() {
  const { token, setNotificationCount } = useApp();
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
          if (item.targetType === 'song' && item.targetId) return <Link className={className} key={item.id} to={`/?song=${encodeURIComponent(item.targetId)}`}>{content}</Link>;
          if (item.targetType === 'playlist' && item.targetId) return <Link className={className} key={item.id} to={`/playlists/${encodeURIComponent(item.targetId)}`}>{content}</Link>;
          return <article className={className} key={item.id}>{content}</article>;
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
