export function createSongShareUrl(songId: string, roomId?: string) {
  const url = new URL('/', window.location.origin);
  url.searchParams.set('song', songId);
  if (roomId) url.searchParams.set('jam', roomId);
  return url.toString();
}

export async function shareLink(title: string, text: string, url: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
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

export function shareSongLink(title: string, artist: string, url: string) {
  return shareLink(title, `Listen to ${title} by ${artist} on Spotify`, url);
}

export function shareArtistProfile(name: string, url: string) {
  return shareLink(`${name} on Spotify`, `Check out ${name}'s artist profile on Spotify`, url);
}
