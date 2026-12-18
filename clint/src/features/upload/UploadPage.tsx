import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { toTrack, useApp, type ApiSong, type Track } from '../../app/AppContext';
import { apiRequest, apiUploadRequest, type UploadProgress } from '../../services/api';
import { readAudioDuration, readAudioMetadata } from '../../services/audioMetadata';

const maxAudioBytes = 26 * 1024 * 1024;
const formatFileSize = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
const audioFileName = (url: string) => {
  try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || 'Current audio file'); }
  catch { return 'Current audio file'; }
};

export function UploadPage() {
  const { user, token, currentTrack, isPlaying, togglePlayback, playTrack, uploadedTracks, addUpload, updateUpload, removeUpload } = useApp();
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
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
  const [formSuccess, setFormSuccess] = useState('');
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const [myTracks, setMyTracks] = useState<Track[]>(uploadedTracks);
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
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
    setFormSuccess('');
    setUploadProgress(null);
    setAudioFile(file);
    setAudioDuration(0);
    if (!editingTrack) {
      setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]/g, ' '));
      setArtistName(user?.username || '');
      setCoverFile(null);
      setCoverPreview('');
    }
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
      if (!editingTrack && metadata.title) setTitle(metadata.title);
      if (!editingTrack && metadata.artist) setArtistName(metadata.artist);
      if (!editingTrack && metadata.cover) {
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
  const beginEditing = (track: Track) => {
    selectionVersion.current += 1;
    setEditingTrack(track);
    setAudioFile(null);
    setAudioDuration(0);
    durationRead.current = null;
    setTitle(track.title);
    setArtistName(track.artist);
    setTags(track.tags?.join(', ') || '');
    setCoverFile(null);
    setCoverPreview(track.cover);
    setError('');
    setFormSuccess('');
    setUploadProgress(null);
    window.requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };
  const cancelEditing = () => {
    selectionVersion.current += 1;
    setEditingTrack(null);
    setAudioFile(null);
    setAudioDuration(0);
    durationRead.current = null;
    setTitle('');
    setArtistName(user?.username || '');
    setTags('');
    setCoverFile(null);
    setCoverPreview('');
    setError('');
    setFormSuccess('');
    setUploadProgress(null);
    if (fileInput.current) fileInput.current.value = '';
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if ((!audioFile && !editingTrack) || !title.trim() || !artistName.trim()) { setError('Add an audio file, title, and artist name to publish.'); return; }
    if (audioFile && audioFile.size > maxAudioBytes) { setError(`This file is ${formatFileSize(audioFile.size)}. Audio files must be 26 MB or smaller.`); return; }
    if (!token || (user?.role !== 'artist' && user?.role !== 'admin')) { setError('Sign in with an approved artist or admin account to publish music.'); return; }
    setError('');
    setFormSuccess('');
    const requestFileSize = audioFile?.size || coverFile?.size || 0;
    setUploadProgress(requestFileSize ? { loaded: 0, total: requestFileSize, remaining: requestFileSize, percent: 0 } : null);
    setUploading(true);
    try {
      const formData = new FormData();
      if (audioFile) formData.set('audio', audioFile);
      formData.set('title', title.trim());
      formData.set('artistName', artistName.trim());
      formData.set('tags', tags);
      if (audioFile) {
        const duration = audioDuration || await durationRead.current || 0;
        formData.set('duration', String(duration));
      }
      if (coverFile) formData.set('poster', coverFile);
      const result = editingTrack
        ? await apiUploadRequest<{ song: ApiSong }>(`/songs/${editingTrack.id}`, 'PATCH', formData, token, setUploadProgress)
        : await apiUploadRequest<{ song: ApiSong }>('/songs', 'POST', formData, token, setUploadProgress);
      const track: Track = toTrack(result.song);
      setUploadProgress((previous) => previous ? { ...previous, loaded: previous.total, remaining: 0, percent: 100 } : null);
      if (editingTrack) {
        updateUpload(track);
        setMyTracks((previous) => previous.map((item) => item.id === track.id ? track : item));
        setFormSuccess(`“${track.title}” was updated.`);
        setEditingTrack(null);
      } else {
        addUpload(track);
        setMyTracks((previous) => [track, ...previous.filter((item) => item.id !== track.id)]);
        setFormSuccess(`“${track.title}” is now in your releases.`);
      }
      setAudioFile(null);
      setAudioDuration(0);
      durationRead.current = null;
      setTitle('');
      setArtistName(user?.username || '');
      setTags('');
      setCoverFile(null);
      setCoverPreview('');
      if (fileInput.current) fileInput.current.value = '';
    } catch (submitError) {
      setUploadProgress(null);
      setError(submitError instanceof Error ? submitError.message : 'Your track could not be uploaded.');
    } finally {
      setUploading(false);
    }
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
  return <div className="upload-page">
    <div className="page-intro"><p className="eyebrow">YOUR SPACE, YOUR SOUND</p><h1>{editingTrack ? 'Update your release.' : 'Put it out there.'}</h1><p>{editingTrack ? 'Update the details or replace the audio for this release.' : 'Good music deserves to find its people. Share your latest with the community.'}</p></div>
    <div className="upload-layout"><form className="upload-form" ref={formRef} onSubmit={submit}>
      <label className="field-label">Your audio file</label>
      <button type="button" className={`drop-zone ${audioFile ? 'has-file' : ''}`} onClick={() => fileInput.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); chooseAudio(event.dataTransfer.files[0]); }}>
        <span className="drop-icon"><i className={audioFile || editingTrack ? 'ri-music-2-line' : 'ri-upload-cloud-2-line'} /></span><strong>{audioFile ? audioFile.name : editingTrack ? 'Keep current audio file' : 'Drop your track here'}</strong><span>{audioFile ? `${formatFileSize(audioFile.size)} · ${audioFile.size > maxAudioBytes ? 'Maximum 26 MB' : 'Ready to upload'}` : editingTrack ? 'Choose a replacement audio file if needed' : 'MP3, WAV, FLAC · Up to 26 MB'}</span><span className="browse-button">{audioFile ? 'Choose another file' : editingTrack ? 'Replace audio file' : 'Browse files'}</span>
      </button><input ref={fileInput} hidden type="file" accept="audio/*" onChange={(event) => chooseAudio(event.target.files?.[0])} />
      {editingTrack && !audioFile && <div className="current-audio-file"><i className="ri-file-music-line" /><span><strong>Current file</strong><small>{audioFileName(editingTrack.audioUrl)}</small></span><a href={editingTrack.audioUrl} target="_blank" rel="noreferrer">Preview audio <i className="ri-external-link-line" /></a></div>}
      {(audioFile || editingTrack) && <div className="track-details-form"><div className="field-row"><label className="form-field"><span>Track title <b>*</b></span><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Give it a name" required /></label><label className="form-field"><span>Artist name <b>*</b></span><input value={artistName} onChange={(event) => setArtistName(event.target.value)} placeholder="The name people know you by" required /></label></div>
      <label className="form-field upload-tags-field"><span>Tags <small>OPTIONAL · UP TO 10</small></span><input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="indie, ambient, acoustic" aria-describedby="upload-tags-help" /><small id="upload-tags-help">Separate tags with commas to help listeners discover your track.</small></label>
      <label className="field-label">Cover art <span className="optional-label">OPTIONAL · SQUARE IMAGE LOOKS BEST</span></label>
      <div className="cover-upload-row"><button type="button" className="cover-preview" onClick={() => document.getElementById('cover-file')?.click()}>{coverPreview ? <img src={coverPreview} alt="Selected cover art" /> : <i className="ri-image-add-line" />}</button><div><strong>{coverFile?.name || 'Give your track a face.'}</strong><p>JPG, PNG or WebP. We’ll show a placeholder if you skip this.</p><button className="small-outline-button" type="button" onClick={() => document.getElementById('cover-file')?.click()}>{coverFile ? 'Change image' : 'Add cover art'}</button><input id="cover-file" hidden type="file" accept="image/*" onChange={(event) => chooseCover(event.target.files?.[0])} /></div></div>
      {editingTrack && <label className="checkbox-field"><input type="checkbox" checked disabled /><span>Let listeners save and share this track.</span></label>}
      <div className="upload-actions"><span><i className="ri-lock-line" /> You keep the rights to your music.</span><div>{editingTrack && <button className="small-outline-button" type="button" onClick={cancelEditing}>Cancel</button>}<button className="primary-button" type="submit" disabled={uploading || (audioFile !== null && audioFile.size > maxAudioBytes)} aria-busy={uploading}>{uploading ? <><i className="ri-loader-4-line upload-spinner" aria-hidden="true" /> Saving...</> : editingTrack ? <>Save changes <i className="ri-check-line" /></> : <>Share your song <i className="ri-arrow-right-up-line" /></>}</button></div></div></div>}
      {uploadProgress && <div className="upload-progress" role="status" aria-live="polite"><div className="upload-progress-heading"><strong>{uploading ? uploadProgress.percent >= 100 ? 'Finishing on the server…' : 'Uploading your song…' : 'Upload complete'}</strong><span>{uploadProgress.percent}%</span></div><div className="upload-progress-track" role="progressbar" aria-label="Song upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress.percent}><span style={{ width: `${uploadProgress.percent}%` }} /></div><div className="upload-progress-details"><span>{formatFileSize(uploadProgress.loaded)} uploaded</span><span>{formatFileSize(uploadProgress.remaining)} remaining</span></div></div>}
      {formSuccess && <p className="form-success"><i className="ri-checkbox-circle-line" /> {formSuccess}</p>}
      {error && <p className="form-error"><i className="ri-error-warning-line" /> {error}</p>}
    </form>
    <aside className="upload-sidebar"><div className="upload-tip"><span className="tip-icon"><i className="ri-lightbulb-line" /></span><p className="eyebrow">A LITTLE HEADS-UP</p><h3>Keep it yours.</h3><p>Only share music you created or have permission to publish. A simple cover image helps your track stand out.</p></div><div className="upload-checklist"><p className="eyebrow">A GOOD UPLOAD HAS</p><span><i className={audioFile || editingTrack ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'} /> Audio file</span><span><i className={title ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'} /> Track title</span><span><i className={artistName ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'} /> Artist name</span><span><i className={coverFile || editingTrack?.cover ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'} /> Cover art <small>nice to have</small></span></div></aside></div>
    {(user?.role === 'artist' || user?.role === 'admin' || myTracks.length > 0) && <section className="content-section upload-releases" id="releases"><div className="section-heading"><div><p className="eyebrow">YOUR MUSIC, YOUR CALL</p><h2>Your releases</h2></div><span className="result-count">{myTracks.length} tracks</span></div>{manageError && <p className="form-error">{manageError}</p>}{myTracks.length ? myTracks.map((track) => { const isCurrentTrack = currentTrack?.id === track.id; const isCurrentPlaying = isCurrentTrack && isPlaying; return <div className="release-row" key={track.id}>{track.cover ? <img src={track.cover} alt="" /> : <span className="artwork-placeholder"><i className="ri-music-2-line" /></span>}<span><strong>{track.title}</strong><small>{track.artist} · {track.duration}</small></span><button className={`icon-button ${isCurrentPlaying ? 'is-active' : ''}`} type="button" aria-label={`${isCurrentPlaying ? 'Pause' : 'Play'} ${track.title}`} onClick={() => isCurrentTrack ? togglePlayback() : playTrack(track, myTracks)}><i className={isCurrentPlaying ? 'ri-pause-fill' : 'ri-play-fill'} /></button><button className="icon-button" type="button" aria-label={`Edit ${track.title}`} onClick={() => beginEditing(track)}><i className="ri-edit-line" /></button><button className="icon-button danger-action" type="button" aria-label={`Delete ${track.title}`} onClick={() => deleteTrack(track)}><i className="ri-delete-bin-line" /></button></div>; }) : <p className="empty-note">Your releases will show up here once they’re out in the world.</p>}</section>}
  </div>;
}
