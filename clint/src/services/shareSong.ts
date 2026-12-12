export function createSongShareUrl(songId: string, roomId?: string) {
  const url = new URL('/', window.location.origin);
  url.searchParams.set('song', songId);
  if (roomId) url.searchParams.set('jam', roomId);
  return url.toString();
}

export async function shareSongLink(title: string, artist: string, url: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (navigator.share) {
    try {
      await navigator.share({ title, text: `Listen to ${title} by ${artist} on Spotify`, url });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      if (!navigator.clipboard?.writeText) throw error;
    }
  }
  if (!navigator.clipboard?.writeText) throw new Error('This browser cannot share or copy song links.');
  await navigator.clipboard.writeText(url);
  return 'copied';
}
