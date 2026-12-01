// Client for the FormPulse API (server/app.py).
//
// The phone talks to your own server. On a real device "localhost" is the phone
// itself, so set the server address in Settings (e.g. http://192.168.1.20:8000)
// or start Expo with EXPO_PUBLIC_API_URL=http://<your-computer-ip>:8000.
export const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000';

export function makeApi(baseUrl) {
  const base = (baseUrl || DEFAULT_API_URL).replace(/\/+$/, '');

  async function request(path, options) {
    let res;
    try {
      res = await fetch(base + path, options);
    } catch (e) {
      throw new Error(`Can't reach the server at ${base}. Check the address in Settings.`);
    }
    if (res.status === 204) return null;
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.detail || `Request failed (${res.status})`);
    return body;
  }

  return {
    base,
    url: (path) => (path ? base + path : null),
    health: () => request('/api/health'),
    stats: () => request('/api/stats'),
    analyses: () => request('/api/analyses'),
    analysis: (id) => request(`/api/analyses/${id}`),
    samples: () => request('/api/samples'),
    remove: (id) => request(`/api/analyses/${id}`, { method: 'DELETE' }),
    // asset: an expo-image-picker asset ({ uri, fileName, mimeType }).
    upload(asset, exercise) {
      const name = asset.fileName || `workout-${Date.now()}.mp4`;
      const form = new FormData();
      form.append('file', { uri: asset.uri, name, type: asset.mimeType || 'video/mp4' });
      form.append('exercise', exercise);
      return request('/api/analyses', { method: 'POST', body: form });
    },
  };
}
