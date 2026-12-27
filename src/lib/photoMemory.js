// Photos are not stored on the server: the conversation keeps only the text ("[صورة]" for a photo sent alone).
// A small copy of each sent photo stays in this browser, so a conversation reopened on this device shows the
// photo again. Other devices, or a browser whose data was cleared, show the photo chip instead.
const KEY = 'eco_chat_photos';
const MAX_PHOTOS = 40; // about 1 MB of thumbnails at most
const MATCH_MS = 5 * 60_000; // the server saves the message within the same request

function browserStorage() {
  try { return window.localStorage; } catch { return null; }
}

function read(store) {
  try {
    const list = JSON.parse(store?.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// Remembers the photo sent with `text` (empty for a photo alone) in a conversation. When the browser's storage
// is full, the oldest photos make room; if nothing fits, the photo is simply not kept.
export function rememberPhoto({ conversationId, text = '', thumb, at = Date.now() }, store = browserStorage()) {
  if (!store || !conversationId || !thumb) return;
  let list = [...read(store), { c: conversationId, x: text, t: at, d: thumb }].slice(-MAX_PHOTOS);
  while (list.length) {
    try {
      store.setItem(KEY, JSON.stringify(list));
      return;
    } catch {
      list = list.slice(1);
    }
  }
}

// Gives each remembered photo of a conversation back to its message: the user message with the same text
// (or the photo placeholder) saved closest in time, within a few minutes. Each photo is used once.
export function attachPhotos(conversationId, messages, store = browserStorage()) {
  const photos = read(store).filter((p) => p.c === conversationId);
  if (!photos.length) return messages;
  const used = new Set();
  return messages.map((m) => {
    if (m.role !== 'user' || !m.createdAt) return m;
    const at = Date.parse(m.createdAt);
    const text = m.photo ? '' : m.text;
    let best = -1;
    let gap = Infinity;
    photos.forEach((p, i) => {
      const d = Math.abs(p.t - at);
      if (!used.has(i) && p.x === text && d <= MATCH_MS && d < gap) { best = i; gap = d; }
    });
    if (best < 0) return m;
    used.add(best);
    return { ...m, image: photos[best].d };
  });
}
