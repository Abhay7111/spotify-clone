import { Link } from 'react-router-dom';

export function AboutPage() {
  return <div className="about-page">
    <div className="page-intro"><p className="eyebrow">A HOME FOR MUSIC PEOPLE</p><h1>About Spotify.</h1><p>A community-powered place to discover music and support the people who make it.</p></div>
    <section className="about-card">
      <h2>What you can do here</h2>
      <ul>
        <li><i className="ri-music-2-line" /><span><strong>Discover and play music</strong><small>Explore songs and artists, and keep listening while you move around the app.</small></span></li>
        <li><i className="ri-heart-line" /><span><strong>Build your own library</strong><small>Save favorites, follow artists, and create playlists for any mood.</small></span></li>
        <li><i className="ri-upload-cloud-2-line" /><span><strong>Share your releases</strong><small>Approved artists can publish songs and public playlists for the community.</small></span></li>
        <li><i className="ri-notification-3-line" /><span><strong>Stay in the loop</strong><small>Open announcements to find a featured song or playlist in one click.</small></span></li>
        <li><i className="ri-group-line" /><span><strong>Listen together</strong><small>Share songs and start synchronized listening sessions with friends.</small></span></li>
      </ul>
      <Link className="primary-button" to="/search">Explore music <i className="ri-arrow-right-line" /></Link>
    </section>
  </div>;
}
