import type { PhotoRecord } from '../types/photo';
import { loadOriginalBlobForPhoto, resolvePhotoThumbnailUrl } from './vaultStorage';

async function blobOrUrlToDataUrl(urlOrBlob: string | Blob): Promise<string> {
  if (typeof urlOrBlob === 'string') {
    if (!urlOrBlob || urlOrBlob.startsWith('data:')) return urlOrBlob;
    try {
      const res = await fetch(urlOrBlob);
      if (!res.ok) return urlOrBlob;
      const blob = await res.blob();
      return await blobOrUrlToDataUrl(blob);
    } catch {
      return urlOrBlob;
    }
  }

  return await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => resolve('');
    reader.readAsDataURL(urlOrBlob);
  });
}

export async function exportFixedStandaloneHtml(
  photos: PhotoRecord[],
  cryptoKey: CryptoKey | null = null
): Promise<void> {
  const inlinedPhotos = await Promise.all(
    photos.map(async (photo) => {
      let thumbData = '';
      let fullData = '';

      if (photo.isSeed) {
        thumbData = await blobOrUrlToDataUrl(photo.thumbnailUrl);
        fullData =
          photo.fullUrl === photo.thumbnailUrl
            ? thumbData
            : await blobOrUrlToDataUrl(photo.fullUrl);
      } else {
        const thumbUrl = await resolvePhotoThumbnailUrl(photo, cryptoKey);
        thumbData = thumbUrl ? await blobOrUrlToDataUrl(thumbUrl) : '';
        const origBlob = await loadOriginalBlobForPhoto(photo, cryptoKey);
        fullData = origBlob ? await blobOrUrlToDataUrl(origBlob) : thumbData;
      }

      return {
        ...photo,
        thumbnailUrl: thumbData,
        fullUrl: fullData || thumbData,
      };
    })
  );

  const safeJson = JSON.stringify(inlinedPhotos).replace(/<\/script>/gi, '<\\/script>');

  const html = `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Gallery — Independent Offline Archive</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    :root {
      --bg: #ffffff;
      --sidebar: #f5f5f7;
      --card: #f2f2f7;
      --border: #e5e5ea;
      --text: #1d1d1f;
      --muted: #6e6e73;
      --accent: #007aff;
    }
    html.dark {
      --bg: #000000;
      --sidebar: #141416;
      --card: #1c1c1e;
      --border: #2c2c2e;
      --text: #f5f5f7;
      --muted: #98989d;
      --accent: #0a84ff;
    }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      background: var(--bg);
      color: var(--text);
      font-family: system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 30;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 18px;
      border-bottom: 1px solid var(--border);
      background: var(--sidebar);
    }
    .brand { display: flex; align-items: baseline; gap: 8px; }
    .brand h1 { margin: 0; font-size: 18px; font-weight: 600; }
    .brand span { font-size: 11px; color: var(--muted); }
    .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    input[type="text"] {
      height: 36px;
      width: 210px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      padding: 0 10px;
      font-size: 13px;
      outline: none;
    }
    input[type="text"]:focus { border-color: var(--accent); }
    .btn {
      height: 36px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 0 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--text);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }
    .btn-primary {
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
    }
    .tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      padding: 8px 18px;
      border-bottom: 1px solid var(--border);
      background: var(--bg);
    }
    .tab-btn {
      border: none;
      background: none;
      color: var(--muted);
      font-size: 12px;
      font-weight: 500;
      padding: 6px 0;
      cursor: pointer;
      border-bottom: 2px solid transparent;
    }
    .tab-btn.active {
      color: var(--text);
      border-bottom-color: var(--accent);
    }
    main {
      flex: 1;
      padding: 12px;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 6px;
      align-content: start;
    }
    .card {
      position: relative;
      aspect-ratio: 1 / 1;
      background: var(--card);
      overflow: hidden;
      border-radius: 3px;
      cursor: pointer;
    }
    .card img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .del-btn {
      position: absolute;
      right: 6px;
      top: 6px;
      width: 28px;
      height: 28px;
      border-radius: 999px;
      border: none;
      background: rgba(0, 0, 0, 0.55);
      color: #ffffff;
      font-size: 13px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .fav-btn {
      position: absolute;
      right: 6px;
      bottom: 6px;
      width: 28px;
      height: 28px;
      border-radius: 999px;
      border: none;
      background: rgba(0, 0, 0, 0.45);
      color: #ffffff;
      font-size: 14px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .fav-btn.is-fav { color: #ff3b30; background: rgba(255, 255, 255, 0.9); }
    .btn-danger {
      background: #ff3b30;
      border-color: #ff3b30;
      color: #ffffff;
    }
    .lightbox {
      position: fixed;
      inset: 0;
      z-index: 50;
      background: var(--bg);
      display: none;
      flex-direction: column;
    }
    .lightbox.open { display: flex; }
    .lb-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 16px;
      border-bottom: 1px solid var(--border);
      background: var(--sidebar);
    }
    .lb-stage {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      overflow: hidden;
    }
    .lb-stage img {
      max-width: 100%;
      max-height: 78vh;
      object-fit: contain;
    }
    .lb-meta {
      padding: 10px 16px;
      border-top: 1px solid var(--border);
      background: var(--sidebar);
      text-align: center;
      font-size: 12px;
      color: var(--muted);
    }
    .hidden { display: none; }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <h1>Gallery</h1>
      <span>100% Local Offline File</span>
    </div>
    <div class="controls">
      <input id="searchInput" type="text" placeholder="Search photos, tags..." />
      <button id="themeBtn" type="button" class="btn">Light / Dark</button>
    </div>
  </header>
  <div class="tabs">
    <button data-filter="all" class="tab-btn active">All Photos (<span id="countAll">0</span>)</button>
    <button data-filter="no-people" class="tab-btn">No People (<span id="countNoPeople">0</span>)</button>
    <button data-filter="favorites" class="tab-btn">Favorites (<span id="countFav">0</span>)</button>
  </div>
  <main id="gallery"></main>
  <div id="lightbox" class="lightbox">
    <div class="lb-bar">
      <button id="lbClose" class="btn">← Library</button>
      <span id="lbTitle" style="font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></span>
      <div class="controls">
        <button id="lbToggleFav" class="btn"></button>
        <button id="lbTogglePeople" class="btn"></button>
        <button id="lbDownload" class="btn">Download</button>
        <button id="lbDelete" class="btn btn-danger">Delete</button>
      </div>
    </div>
    <div class="lb-stage" id="lbStage"><img id="lbImg" alt="" /></div>
    <div id="lbMeta" class="lb-meta"></div>
  </div>
  <script>
    let photos = ${safeJson};
    let activeFilter = 'all';
    let query = '';
    let activeId = null;

    const gallery = document.getElementById('gallery');
    const searchInput = document.getElementById('searchInput');
    const lightbox = document.getElementById('lightbox');

    document.getElementById('themeBtn').onclick = () => {
      document.documentElement.classList.toggle('dark');
    };

    function deletePhotoById(id) {
      photos = photos.filter(p => p.id !== id);
      if (activeId === id) closeLightbox();
      render();
    }

    function render() {
      document.getElementById('countAll').textContent = photos.length;
      document.getElementById('countNoPeople').textContent = photos.filter(p => !p.hasPeople).length;
      document.getElementById('countFav').textContent = photos.filter(p => p.favorite).length;

      const filtered = photos.filter(p => {
        if (activeFilter === 'no-people' && p.hasPeople) return false;
        if (activeFilter === 'favorites' && !p.favorite) return false;
        if (query) {
          const hay = [p.filename, p.location, p.camera, p.album, ...(p.tags || []), ...(p.peopleLabels || [])].join(' ').toLowerCase();
          if (!hay.includes(query.toLowerCase())) return false;
        }
        return true;
      });

      gallery.replaceChildren();
      for (const p of filtered) {
        const card = document.createElement('div');
        card.className = 'card';
        card.onclick = () => openLightbox(p.id);

        const img = document.createElement('img');
        img.src = p.thumbnailUrl || p.fullUrl;
        img.alt = p.filename;

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.textContent = '✕';
        delBtn.className = 'del-btn';
        delBtn.onclick = (e) => { e.stopPropagation(); deletePhotoById(p.id); };

        const favBtn = document.createElement('button');
        favBtn.type = 'button';
        favBtn.textContent = p.favorite ? '♥' : '♡';
        favBtn.className = 'fav-btn' + (p.favorite ? ' is-fav' : '');
        favBtn.onclick = (e) => { e.stopPropagation(); p.favorite = !p.favorite; render(); };

        card.append(img, delBtn, favBtn);
        gallery.appendChild(card);
      }
    }

    function openLightbox(id) {
      const p = photos.find(x => x.id === id);
      if (!p) return;
      activeId = id;
      document.getElementById('lbTitle').textContent = p.location || p.filename;
      document.getElementById('lbImg').src = p.fullUrl || p.thumbnailUrl;
      document.getElementById('lbMeta').textContent = [p.filename, p.camera, p.iso, p.width + '×' + p.height, 'dHash: ' + p.dHash].filter(Boolean).join(' · ');
      document.getElementById('lbToggleFav').textContent = p.favorite ? '♥ Favorited' : '♡ Favorite';
      document.getElementById('lbTogglePeople').textContent = p.hasPeople ? 'People (Switch)' : 'No People (Switch)';
      lightbox.classList.add('open');
    }

    function closeLightbox() {
      lightbox.classList.remove('open');
      activeId = null;
    }

    document.getElementById('lbClose').onclick = closeLightbox;
    document.getElementById('lbStage').onclick = (e) => { if (e.target === e.currentTarget) closeLightbox(); };
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLightbox(); });
    document.getElementById('lbToggleFav').onclick = () => {
      photos = photos.map(p => p.id === activeId ? { ...p, favorite: !p.favorite } : p);
      openLightbox(activeId);
      render();
    };
    document.getElementById('lbTogglePeople').onclick = () => {
      photos = photos.map(p => p.id === activeId ? { ...p, hasPeople: !p.hasPeople } : p);
      openLightbox(activeId);
      render();
    };
    document.getElementById('lbDownload').onclick = () => {
      const p = photos.find(x => x.id === activeId);
      if (!p) return;
      const a = document.createElement('a');
      a.href = p.fullUrl || p.thumbnailUrl;
      a.download = p.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };
    document.getElementById('lbDelete').onclick = () => { if (activeId) deletePhotoById(activeId); };

    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.onclick = () => {
        activeFilter = btn.dataset.filter;
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.filter === activeFilter));
        render();
      };
    });
    searchInput.oninput = (e) => { query = e.target.value; render(); };
    render();
  </script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Gallery-Offline-App.html';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
