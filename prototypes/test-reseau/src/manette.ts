// Téléphone : se connecte à l'écran, mesure l'aller-retour en continu
// et envoie la position du doigt à chaque mouvement.
import Peer, { type DataConnection } from 'peerjs';
import { type Msg, peerIdFor } from './shared';

const $ = (id: string) => document.getElementById(id)!;
const params = new URLSearchParams(location.search);
($('codeIn') as HTMLInputElement).value = (params.get('c') ?? '').toUpperCase();
($('name') as HTMLInputElement).value = localStorage.getItem('bp-name') ?? '';

let conn: DataConnection | null = null;
const samples: number[] = [];
let sent = 0;
let received = 0;

$('go').addEventListener('click', () => {
  const name = ($('name') as HTMLInputElement).value.trim() || 'Anonyme';
  const code = ($('codeIn') as HTMLInputElement).value.trim().toUpperCase();
  if (code.length !== 4) { $('err').textContent = 'Le code fait 4 lettres.'; return; }
  localStorage.setItem('bp-name', name);
  $('err').textContent = 'Connexion…';
  join(name, code);
});

function join(name: string, code: string): void {
  const peer = new Peer({ debug: 1 });
  peer.on('error', (err) => { $('err').textContent = `Impossible de se connecter (${err.type}). Vérifie le code.`; });
  peer.on('open', () => {
    // reliable: false = pas de renvoi des paquets perdus → latence minimale, comme pour un vrai jeu.
    conn = peer.connect(peerIdFor(code), { reliable: false, serialization: 'json' });
    conn.on('open', () => {
      conn!.send({ t: 'hello', name } satisfies Msg);
      $('join').style.display = 'none';
      $('game').style.display = 'block';
      $('conn').textContent = `Salon ${code}`;
      document.documentElement.requestFullscreen?.().catch(() => {});
      (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<unknown> } }).wakeLock?.request('screen').catch(() => {});
      startPings();
      resize();
    });
    conn.on('data', (raw) => {
      const m = raw as Msg;
      if (m.t === 'pong') {
        received++;
        samples.push(performance.now() - m.s);
        if (samples.length > 100) samples.shift();
      }
    });
    conn.on('close', () => { $('conn').textContent = 'Déconnecté'; });
  });
}

function startPings(): void {
  setInterval(() => { sent++; conn?.send({ t: 'ping', s: performance.now() } satisfies Msg); }, 100);
  setInterval(() => {
    if (!samples.length) return;
    const sorted = [...samples].sort((a, b) => a - b);
    const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? sorted[sorted.length - 1];
    const min = sorted[0];
    const lost = Math.max(0, sent - received - 10); // les ~10 derniers pings sont encore en vol
    $('rtt').textContent = `${avg.toFixed(0)} ms`;
    $('rtt').style.color = avg < 40 ? '#3dff8c' : avg < 80 ? '#ffe14d' : '#ff6b8a';
    $('detail').textContent = `P95 ${p95.toFixed(0)} ms · min ${min.toFixed(0)} ms`;
    conn?.send({ t: 'stats', avg, p95, min, lost } satisfies Msg);
  }, 1000);
}

// --- zone tactile
const cv = $('pad') as HTMLCanvasElement;
const ctx = cv.getContext('2d')!;
let fx = -1, fy = -1;
function resize(): void { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; draw(); }
addEventListener('resize', resize);

function send(e: PointerEvent, down: boolean): void {
  fx = e.clientX / innerWidth; fy = e.clientY / innerHeight;
  conn?.send({ t: 'in', x: fx, y: fy, down } satisfies Msg);
  draw();
}
cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); send(e, true); });
cv.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') send(e, true); });
cv.addEventListener('pointerup', (e) => send(e, false));

function draw(): void {
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (fx < 0) return;
  ctx.fillStyle = '#22e4ff';
  ctx.beginPath();
  ctx.arc(fx * cv.width, fy * cv.height, 30 * devicePixelRatio, 0, Math.PI * 2);
  ctx.fill();
}
