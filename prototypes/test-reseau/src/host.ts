// Écran principal : crée le salon, affiche le code + QR, renvoie les pings
// et dessine en direct le doigt de chaque téléphone.
import Peer, { type DataConnection } from 'peerjs';
import QRCode from 'qrcode';
import { type Msg, randomCode, peerIdFor } from './shared';

const COLORS = ['#ff2bd6', '#22e4ff', '#ffe14d', '#3dff8c', '#a970ff', '#ff7a3d', '#ff1f4b', '#e9e6ff'];

type Player = {
  conn: DataConnection;
  name: string;
  color: string;
  x: number;
  y: number;
  down: boolean;
  trail: { x: number; y: number; t: number }[];
  stats?: { avg: number; p95: number; min: number; lost: number };
};

const players = new Map<string, Player>();
const $ = (id: string) => document.getElementById(id)!;
const status = (s: string) => ($('status').textContent = s);

function start(attempt = 0): void {
  const code = randomCode();
  const peer = new Peer(peerIdFor(code), { debug: 1 });

  peer.on('open', async () => {
    $('code').textContent = code;
    const url = new URL(`manette.html?c=${code}`, location.href).toString();
    $('url').textContent = url;
    await QRCode.toCanvas($('qr') as HTMLCanvasElement, url, { width: 180, margin: 1 });
    const local = ['localhost', '127.0.0.1', '::1'].includes(location.hostname);
    status(local
      ? "Attention : ouvre cette page avec l'adresse réseau (Network) affichée par le terminal, sinon le QR ne marchera pas sur le téléphone."
      : 'Prêt. Scanne le QR avec ton téléphone (même wifi).');
  });

  peer.on('error', (err) => {
    if (err.type === 'unavailable-id' && attempt < 5) {
      peer.destroy();
      start(attempt + 1);
      return;
    }
    status(`Erreur réseau : ${err.type}`);
  });

  peer.on('disconnected', () => peer.reconnect());

  peer.on('connection', (conn) => {
    conn.on('data', (raw) => {
      const m = raw as Msg;
      switch (m.t) {
        case 'ping':
          conn.send({ t: 'pong', s: m.s } satisfies Msg);
          break;
        case 'hello':
          players.set(conn.peer, {
            conn, name: m.name.slice(0, 14) || 'Anonyme', color: COLORS[players.size % COLORS.length],
            x: 0.5, y: 0.5, down: false, trail: [],
          });
          renderTable();
          break;
        case 'in': {
          const p = players.get(conn.peer);
          if (!p) break;
          p.x = m.x; p.y = m.y; p.down = m.down;
          if (m.down) p.trail.push({ x: m.x, y: m.y, t: performance.now() });
          break;
        }
        case 'stats': {
          const p = players.get(conn.peer);
          if (p) { p.stats = m; renderTable(); }
          break;
        }
      }
    });
    conn.on('close', () => { players.delete(conn.peer); renderTable(); });
  });
}

function renderTable(): void {
  const rows = [...players.values()].map((p) => {
    const s = p.stats;
    const f = (v?: number) => (v === undefined ? '—' : `${v.toFixed(0)} ms`);
    return `<tr><td style="color:${p.color};font-weight:700">${escapeHtml(p.name)}</td><td>${f(s?.avg)}</td><td>${f(s?.p95)}</td><td>${f(s?.min)}</td><td>${s ? s.lost : '—'}</td></tr>`;
  });
  $('rows').innerHTML = rows.join('') || '<tr><td colspan="5" style="color:#c9b8f0">Aucun téléphone connecté</td></tr>';
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// --- rendu 60 fps
const cv = $('stage') as HTMLCanvasElement;
const ctx = cv.getContext('2d')!;
function resize(): void {
  cv.width = innerWidth * devicePixelRatio;
  cv.height = innerHeight * devicePixelRatio;
}
addEventListener('resize', resize);
resize();

function frame(): void {
  const now = performance.now();
  const w = cv.width, h = cv.height;
  ctx.clearRect(0, 0, w, h);
  for (const p of players.values()) {
    p.trail = p.trail.filter((q) => now - q.t < 400);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 6 * devicePixelRatio;
    ctx.lineCap = 'round';
    ctx.beginPath();
    p.trail.forEach((q, i) => (i ? ctx.lineTo(q.x * w, q.y * h) : ctx.moveTo(q.x * w, q.y * h)));
    ctx.stroke();
    ctx.fillStyle = p.color;
    ctx.globalAlpha = p.down ? 1 : 0.4;
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, 26 * devicePixelRatio, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.font = `${16 * devicePixelRatio}px system-ui`;
    ctx.textAlign = 'center';
    ctx.fillText(p.name, p.x * w, p.y * h - 36 * devicePixelRatio);
  }
  requestAnimationFrame(frame);
}

renderTable();
start();
frame();
