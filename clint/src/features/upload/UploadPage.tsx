import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { toTrack, useApp, type ApiSong, type Track } from '../../app/AppContext';
import { apiRequest } from '../../services/api';
import { readAudioDuration, readAudioMetadata } from '../../services/audioMetadata';

const maxAudioBytes = 26 * 1024 * 1024;
const formatFileSize = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

export function UploadPage() {
  const { user, token, uploadedTracks, addUpload, updateUpload, removeUpload } = useApp();
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const selectionVersion = useRef(0);
  const durationRead = useRef<Promise<number | undefined> | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioDuration, setAudioDuration] = useState(0);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [artistName, setArtistName] = useState(user?.username || '');
  const [tags, setTags] = useState('');
  const [coverPreview, setCoverPreview] = useState('');
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [publishedTitle, setPublishedTitle] = useState('');
  const [myTracks, setMyTracks] = useState<Track[]>(uploadedTracks);
  const [editingId, setEditingId] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [manageError, setManageError] = useState('');
  useEffect(() => {
    if (!token || (user?.role !== 'artist' && user?.role !== 'admin')) return;
    apiRequest<{ songs: ApiSong[] }>('/songs/me/posts', {}, token)
      .then(({ songs }) => setMyTracks(songs.map(toTrack)))
      .catch((requestError: unknown) => setManageError(requestError instanceof Error ? requestError.message : 'Your tracks could not be loaded.'));
  }, [token, user?.role]);
  useEffect(() => () => {
    if (coverPreview.startsWith('blob:')) URL.revokeObjectURL(coverPreview);
  }, [coverPreview]);

  const chooseAudio = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('audio/')) { setError('Choose an audio file to continue.'); return; }
    const version = ++selectionVersion.current;
    setError('');
    setAudioFile(file);
    setAudioDuration(0);
    setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]/g, ' '));
    setArtistName(user?.username || '');
    setCoverFile(null);
    setCoverPreview('');
    durationRead.current = null;
    if (file.size > maxAudioBytes) {
      setError(`This file is ${formatFileSize(file.size)}. Audio files must be 26 MB or smaller.`);
      return;
    }
    durationRead.current = readAudioDuration(file);
    void durationRead.current.then((duration) => {
      if (version === selectionVersion.current && duration) setAudioDuration(duration);
    }).catch((durationError: unknown) => console.error('Unable to read audio duration:', durationError));
    try {
      const metadata = await readAudioMetadata(file);
      if (version !== selectionVersion.current) return;
      if (metadata.title) setTitle(metadata.title);
      if (metadata.artist) setArtistName(metadata.artist);
      if (metadata.cover) {
        setCoverFile(metadata.cover);
        setCoverPreview(URL.createObjectURL(metadata.cover));
      }
    } catch (metadataError) {
      console.error('Unable to read embedded MP3 metadata:', metadataError);
      if (version === selectionVersion.current) setError('Embedded tags could not be read. Review the title and artist fields before publishing.');
    }
  };
  const chooseCover = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('The cover image needs to be an image file.'); return; }
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!audioFile || !title.trim() || !artistName.trim()) { setError('Add an audio file, title, and artist name to publish.'); return; }
    if (audioFile.size > maxAudioBytes) { setError(`This file is ${formatFileSize(audioFile.size)}. Audio files must be 26 MB or smaller.`); return; }
    if (!token || (user?.role !== 'artist' && user?.role !== 'admin')) { setError('Sign in with an approved artist or admin account to publish music.'); return; }
    setError('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.set('audio', audioFile);
      formData.set('title', title.trim());
      formData.set('artistName', artistName.trim());
      formData.set('tags', tags);
      const duration = audioDuration || await durationRead.current || 0;
      formData.set('duration', String(duration));
      if (coverFile) formData.set('poster', coverFile);
      const result = await apiRequest<{ song: ApiSong }>('/songs', { method: 'POST', body: formData }, token);
      const track: Track = toTrack(result.song);
      addUpload(track);
      setMyTracks((previous) => [track, ...previous.filter((item) => item.id !== track.id)]);
      setPublishedTitle(track.title);
      setAudioFile(null);
      setTags('');
      setAudioDuration(0);
      durationRead.current = null;
      setCoverFile(null);
      setCoverPreview('');
      if (fileInput.current) fileInput.current.value = '';
      setSuccess(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Your track could not be uploaded.');
    } finally {
      setUploading(false);
    }
  };
  const saveTrackTitle = async (track: Track) => {
    if (!editTitle.trim()) return;
    try {
      if (!token || !/^[a-f\d]{24}$/i.test(track.id)) throw new Error('Only database releases can be edited.');
      await apiRequest(`/songs/${track.id}`, { method: 'PATCH', body: JSON.stringify({ title: editTitle.trim() }) }, token);
      updateUpload(track.id, editTitle.trim());
      setMyTracks((previous) => previous.map((item) => item.id === track.id ? { ...item, title: editTitle.trim() } : item));
      setEditingId('');
      setManageError('');
    } catch (requestError) { setManageError(requestError instanceof Error ? requestError.message : 'Track details could not be saved.'); }
  };
  const deleteTrack = async (track: Track) => {
    try {
      if (token && /^[a-f\d]{24}$/i.test(track.id)) await apiRequest(`/songs/${track.id}`, { method: 'DELETE' }, token);
      else throw new Error('Only database releases can be deleted.');
      removeUpload(track.id);
      setMyTracks((previous) => previous.filter((item) => item.id !== track.id));
      setManageError('');
    } catch (requestError) { setManageError(requestError instanceof Error ? requestError.message : 'Track could not be removed.'); }
  };
  if (!user || (user.role !== 'artist' && user.role !== 'admin')) return <div className="upload-page"><div className="upload-gate"><i className="ri-upload-cloud-2-line" /><p className="eyebrow">YOUR SPACE, YOUR SOUND</p><h1>{user?.artistStatus === 'pending' ? 'Your application is in review.' : 'Share music with the community.'}</h1><p>{user?.artistStatus === 'pending' ? 'An admin needs to approve your artist application before you can upload music.' : 'Sign in with an approved artist account to upload releases to the library.'}</p>{user?.artistStatus === 'pending' ? <button className="primary-button" disabled>Awaiting admin approval</button> : <button className="primary-button" onClick={() => navigate(user ? '/artist-signup' : '/login')}>{user ? 'Apply as an artist' : 'Sign in'} <i className="ri-arrow-right-line" /></button>}</div></div>;
  if (success) return <div className="upload-page"><div className="upload-success"><span><i className="ri-check-line" /></span><p className="eyebrow">IT’S OUT IN THE WORLD</p><h1>Your music found a home.</h1><p>“{publishedTitle}” is now in your collection. Update or remove it from your releases below.</p><button className="primary-button" onClick={() => setSuccess(false)}>Manage your releases <i className="ri-arrow-down-line" /></button><button className="text-link" onClick={() => navigate('/')}>Back to discovering <i className="ri-arrow-right-line" /></button></div></div>;
  return <div className="upload-page">
    <div className="page-intro"><p className="eyebrow">YOUR SPACE, YOUR SOUND</p><h1>Put it out there.</h1><p>Good music deserves to find its people. Share your latest with the community.</p></div>
    <div className="upload-layout"><form className="upload-form" onSubmit={submit}>
      <label className="field-label">Your audio file</label>
      <button type="button" className={`drop-zone ${audioFile ? 'has-file' : ''}`} onClick={() => fileInput.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); chooseAudio(event.dataTransfer.files[0]); }}>
        <span className="drop-icon"><i className={audioFile ? 'ri-music-2-line' : 'ri-upload-cloud-2-line'} /></span><strong>{audioFile ? audioFile.name : 'Drop your track here'}</strong><span>{audioFile ? `${formatFileSize(audioFile.size)} · ${audioFile.size > maxAudioBytes ? 'Maximum 26 MB' : 'Ready to upload'}` : 'MP3, WAV, FLAC · Up to 26 MB'}</span><span className="browse-button">{audioFile ? 'Choose another file' : 'Browse files'}</span>
      </button><input ref={fileInput} hidden type="file" accept="audio/*" onChange={(event) => chooseAudio(event.target.files?.[0])} />
      {audioFile && <div className="track-details-form"><div className="field-row"><label className="form-field"><span>Track title <b>*</b></span><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Give it a name" required /></label><label className="form-field"><span>Artist name <b>*</b></span><input value={artistName} onChange={(event) => setArtistName(event.target.value)} placeholder="The name people know you by" required /></label></div>
      <label className="form-field upload-tags-field"><span>Tags <small>OPTIONAL · UP TO 10</small></span><input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="indie, ambient, acoustic" aria-describedby="upload-tags-help" /><small id="upload-tags-help">Separate tags with commas to help listeners discover your track.</small></label>
      <label className="field-label">Cover art <span className="optional-label">OPTIONAL · SQUARE IMAGE LOOKS BEST</span></label>
      <div className="cover-upload-row"><button type="button" className="cover-preview" onClick={() => document.getElementById('cover-file')?.click()}>{coverPreview ? <img src={coverPreview} alt="Selected cover art" /> : <i className="ri-image-add-line" />}</button><div><strong>{coverFile?.name || 'Give your track a face.'}</strong><p>JPG, PNG or WebP. We’ll show a placeholder if you skip this.</p><button className="small-outline-button" type="button" onClick={() => document.getElementById('cover-file')?.click()}>{coverFile ? 'Change image' : 'Add cover art'}</button><input id="cover-file" hidden type="file" accept="image/*" onChange={(event) => chooseCover(event.target.files?.[0])} /></div></div>
      <label className="checkbox-field"><input type="checkbox" defaultChecked /><span>Let listeners save and share this track.</span></label><div className="upload-actions"><span><i className="ri-lock-line" /> You keep the rights to your music.</span><button className="primary-button" type="submit" disabled={uploading || (audioFile !== null && audioFile.size > maxAudioBytes)} aria-busy={uploading}>{uploading ? <><i className="ri-loader-4-line upload-spinner" aria-hidden="true" /> Uploading...</> : <>Share your song <i className="ri-arrow-right-up-line" /></>}</button></div></div>}
      {error && <p className="form-error"><i className="ri-error-warning-line" /> {error}</p>}
    </form>
    <aside className="upload-sidebar"><div className="upload-tip"><span className="tip-icon"><i className="ri-lightbulb-line" /></span><p className="eyebrow">A LITTLE HEADS-UP</p><h3>Keep it yours.</h3><p>Only share music you created or have permission to publish. A simple cover image helps your track stand out.</p></div><div className="upload-checklist"><p className="eyebrow">A GOOD UPLOAD HAS</p><span><i className={audioFile ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'} /> Audio file</span><span><i className={title ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'} /> Track title</span><span><i className={artistName ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'} /> Artist name</span><span><i className={coverFile ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'} /> Cover art <small>nice to have</small></span></div></aside></div>
    {(user?.role === 'artist' || user?.role === 'admin' || myTracks.length > 0) && <section className="content-section upload-releases" id="releases"><div className="section-heading"><div><p className="eyebrow">YOUR MUSIC, YOUR CALL</p><h2>Your releases</h2></div><span className="result-count">{myTracks.length} tracks</span></div>{manageError && <p className="form-error">{manageError}</p>}{myTracks.length ? myTracks.map((track) => <div className="release-row" key={track.id}>{track.cover ? <img src={track.cover} alt="" /> : <span className="artwork-placeholder"><i className="ri-music-2-line" /></span>}<span><strong>{track.title}</strong><small>{track.artist} · {track.duration}</small></span>{editingId === track.id ? <form onSubmit={(event) => { event.preventDefault(); saveTrackTitle(track); }}><input aria-label="New track title" value={editTitle} onChange={(event) => setEditTitle(event.target.value)} /><button className="icon-button" aria-label="Save track title"><i className="ri-check-line" /></button></form> : <><button className="icon-button" aria-label={`Edit ${track.title}`} onClick={() => { setEditingId(track.id); setEditTitle(track.title); }}><i className="ri-edit-line" /></button><button className="icon-button danger-action" aria-label={`Delete ${track.title}`} onClick={() => deleteTrack(track)}><i className="ri-delete-bin-line" /></button></>}</div>) : <p className="empty-note">Your releases will show up here once they’re out in the world.</p>}</section>}
  </div>;
}
