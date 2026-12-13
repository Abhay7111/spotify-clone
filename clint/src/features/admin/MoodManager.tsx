import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../services/api';

type BrowseMood = { _id: string; name: string; query: string; color: string; image: string };
type MoodDraft = Omit<BrowseMood, '_id'>;
const emptyMood: MoodDraft = { name: '', query: '', color: '#829283', image: '' };

export function MoodManager({ token }: { token: string | null }) {
  const [moods, setMoods] = useState<BrowseMood[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<MoodDraft>(emptyMood);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest<{ moods: BrowseMood[] }>('/admin/moods', {}, token)
      .then(({ moods: savedMoods }) => { if (active) setMoods(savedMoods); })
      .catch((requestError: unknown) => { if (active) setError(requestError instanceof Error ? requestError.message : 'Browse moods could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const startEditing = (mood: BrowseMood) => {
    setEditingId(mood._id);
    setDraft({ name: mood.name, query: mood.query, color: mood.color, image: mood.image });
    setError('');
    setSuccess('');
  };

  const cancelEditing = () => {
    setEditingId(null);
    setDraft(emptyMood);
    setError('');
  };

  const saveMood = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      if (editingId) {
        const { mood } = await apiRequest<{ mood: BrowseMood }>(`/admin/moods/${editingId}`, { method: 'PATCH', body: JSON.stringify(draft) }, token);
        setMoods((previous) => previous.map((item) => item._id === editingId ? mood : item));
        setSuccess('Mood updated.');
      } else {
        const { mood } = await apiRequest<{ mood: BrowseMood }>('/admin/moods', { method: 'POST', body: JSON.stringify(draft) }, token);
        setMoods((previous) => [...previous, mood]);
        setSuccess('Mood added.');
      }
      setEditingId(null);
      setDraft(emptyMood);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Mood could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const removeMood = async (mood: BrowseMood) => {
    if (!window.confirm(`Remove "${mood.name}" from Browse by mood?`)) return;
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/admin/moods/${mood._id}`, { method: 'DELETE' }, token);
      setMoods((previous) => previous.filter((item) => item._id !== mood._id));
      if (editingId === mood._id) cancelEditing();
      setSuccess('Mood removed.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Mood could not be removed.');
    }
  };

  return <section className="admin-panel mood-manager">
    <div className="admin-panel-heading"><div><p className="eyebrow">SEARCH & EXPLORE</p><h2>Browse by mood</h2></div><i className="ri-compass-3-line" /></div>
    <p className="mood-manager-help">Manage the categories listeners see in Search, including their search term, color, and image.</p>
    {error && <p className="form-error">{error}</p>}
    {success && <p className="form-success"><i className="ri-checkbox-circle-line" /> {success}</p>}
    {loading ? <p className="empty-note">Loading browse moods...</p> : <div className="admin-mood-list">{moods.map((mood) => <article className="admin-mood-row" key={mood._id}><img src={mood.image} alt="" /><span><strong>{mood.name}</strong><small>Search: {mood.query}</small></span><i className="mood-color-swatch" style={{ backgroundColor: mood.color }} aria-label={`Color ${mood.color}`} /><button className="icon-button" aria-label={`Edit ${mood.name}`} onClick={() => startEditing(mood)}><i className="ri-edit-line" /></button><button className="icon-button danger-action" aria-label={`Remove ${mood.name}`} onClick={() => removeMood(mood)}><i className="ri-delete-bin-line" /></button></article>)}</div>}
    <form className="mood-editor" onSubmit={saveMood}>
      <h3>{editingId ? 'Edit mood' : 'Add a mood'}</h3>
      <div className="mood-editor-fields">
        <label className="form-field"><span>Display name</span><input required maxLength={80} value={draft.name} onChange={(event) => setDraft((previous) => ({ ...previous, name: event.target.value }))} placeholder="Late night listening" /></label>
        <label className="form-field"><span>Search term</span><input required maxLength={100} value={draft.query} onChange={(event) => setDraft((previous) => ({ ...previous, query: event.target.value }))} placeholder="Search songs for this mood" /></label>
        <label className="form-field"><span>Card color</span><input required type="color" value={draft.color} onChange={(event) => setDraft((previous) => ({ ...previous, color: event.target.value }))} /></label>
        <label className="form-field"><span>Image URL (HTTPS)</span><input required type="url" value={draft.image} onChange={(event) => setDraft((previous) => ({ ...previous, image: event.target.value }))} placeholder="https://images.unsplash.com/..." /></label>
      </div>
      <div className="mood-editor-actions"><button className="primary-button" type="submit" disabled={saving} aria-busy={saving}>{saving ? <><i className="ri-loader-4-line upload-spinner" /> Saving...</> : <><i className="ri-check-line" /> {editingId ? 'Save changes' : 'Add mood'}</>}</button>{editingId && <button className="small-outline-button" type="button" onClick={cancelEditing}>Cancel</button>}</div>
    </form>
  </section>;
}
