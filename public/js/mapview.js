// A small OpenStreetMap view with one pin, for event locations. In `pick` mode the map moves under the pin.
const TILE = 256;
const project = (lat, lon, z) => {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  const size = TILE * 2 ** z;
  return { x: ((lon + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size };
};
const unproject = (x, y, z) => {
  const size = TILE * 2 ** z;
  const n = Math.PI - (2 * Math.PI * y) / size;
  return { lat: (180 / Math.PI) * Math.atan(Math.sinh(n)), lon: ((((x / size) * 360) % 360) + 360) % 360 - 180 };
};

export const directionsUrl = (lat, lon) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;

/** Draws the map into `host`. Returns { set(lat, lon, zoom) } to move it. */
export function mapView(host, { lat, lon, zoom = 15, pick = false, onChange } = {}) {
  host.classList.add('ev-map');
  host.innerHTML = `<div class="ev-tiles"></div><span class="ev-pin" aria-hidden="true">📍</span>
    <div class="ev-zoom"><button type="button" data-z="1" aria-label="Zoom in">＋</button><button type="button" data-z="-1" aria-label="Zoom out">－</button></div>
    <a class="ev-osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>`;
  const layer = host.querySelector('.ev-tiles');
  let at = { lat, lon };
  let z = zoom;

  function draw() {
    const w = host.clientWidth || 320;
    const h = host.clientHeight || 220;
    const c = project(at.lat, at.lon, z);
    const left = c.x - w / 2;
    const top = c.y - h / 2;
    const max = 2 ** z;
    let html = '';
    for (let x = Math.floor(left / TILE); x * TILE < left + w; x++) {
      for (let y = Math.floor(top / TILE); y * TILE < top + h; y++) {
        if (y < 0 || y >= max) continue;
        html += `<img alt="" draggable="false" referrerpolicy="strict-origin-when-cross-origin" style="left:${Math.round(x * TILE - left)}px;top:${Math.round(y * TILE - top)}px" src="https://tile.openstreetmap.org/${z}/${((x % max) + max) % max}/${y}.png">`;
      }
    }
    layer.style.transform = '';
    layer.innerHTML = html;
  }

  host.querySelectorAll('[data-z]').forEach((b) => (b.onclick = () => { z = Math.max(3, Math.min(19, z + Number(b.dataset.z))); draw(); }));

  if (pick) {
    host.classList.add('pick');
    let start = null;
    layer.parentElement.onpointerdown = (e) => {
      if (e.target.closest('button, a')) return;
      start = { x: e.clientX, y: e.clientY };
      host.setPointerCapture(e.pointerId);
    };
    host.onpointermove = (e) => { if (start) layer.style.transform = `translate(${e.clientX - start.x}px, ${e.clientY - start.y}px)`; };
    host.onpointerup = host.onpointercancel = (e) => {
      if (!start) return;
      const c = project(at.lat, at.lon, z);
      at = unproject(c.x - (e.clientX - start.x), c.y - (e.clientY - start.y), z);
      start = null;
      draw();
      onChange?.(at.lat, at.lon);
    };
  }

  draw();
  return { set(nextLat, nextLon, nextZoom = z) { at = { lat: nextLat, lon: nextLon }; z = nextZoom; draw(); } };
}
