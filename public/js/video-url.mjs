const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
]);
const VIMEO_HOSTS = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com']);

export function resolveVideoSource(value, base = globalThis.location?.href || 'http://localhost/') {
  if (typeof value !== 'string' || !value.trim()) return null;

  const input = value.trim();
  if (!/^(?:https?:\/\/|\/\/|\/|\.\/|\.\.\/)/i.test(input)) return null;

  let url;
  try {
    url = new URL(input, base);
  } catch {
    return null;
  }

  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();

  if (YOUTUBE_HOSTS.has(host)) {
    const segments = url.pathname.split('/').filter(Boolean);
    const videoId =
      host.endsWith('youtu.be')
        ? segments[0]
        : url.searchParams.get('v') ||
          (['embed', 'shorts', 'live', 'v'].includes(segments[0]) ? segments[1] : null);
    if (!videoId || !/^[\w-]{11}$/.test(videoId)) return null;
    return {
      kind: 'iframe',
      src: `https://www.youtube-nocookie.com/embed/${videoId}`,
      originalUrl: url.href,
    };
  }

  if (VIMEO_HOSTS.has(host)) {
    const videoId = url.pathname.split('/').filter(Boolean).find((segment) => /^\d+$/.test(segment));
    if (!videoId) return null;
    const embedUrl = new URL(`https://player.vimeo.com/video/${videoId}`);
    const privacyHash = url.searchParams.get('h');
    if (privacyHash) embedUrl.searchParams.set('h', privacyHash);
    return { kind: 'iframe', src: embedUrl.href, originalUrl: url.href };
  }

  return {
    kind: url.pathname.toLowerCase().endsWith('.m3u8') ? 'hls' : 'video',
    src: url.href,
    originalUrl: url.href,
  };
}
