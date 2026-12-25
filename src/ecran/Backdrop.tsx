// Décor de fond « Matsuri de Sang » : nuit, lune, torii, guirlandes de lanternes, pétales.
const PETALS = Array.from({ length: 28 }, (_, i) => ({
  x: (i * 197) % 1600, y: (i * 131) % 900, r: (i * 37) % 180, d: 9 + (i % 7) * 2, delay: -(i % 9) * 1.3,
}));

export function Backdrop() {
  const lantern = (x: number, y: number, k: number) => (
    <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
      <line x1={0} y1={-14} x2={0} y2={0} stroke="#2a2a2a" strokeWidth={2} />
      <ellipse cx={0} cy={22} rx={19} ry={24} fill={k % 2 ? '#ff5a36' : '#ffb347'} className="lantern-glow" />
      <text x={0} y={30} textAnchor="middle" fontFamily="'Reggae One', sans-serif" fontSize={18} fill="#4a0d0d">祭</text>
    </g>
  );
  const string = (x0: number, x1: number, y: number, sag: number, n: number, k0: number) => {
    const items = [];
    for (let i = 1; i < n; i++) {
      const u = i / n;
      items.push(lantern(x0 + (x1 - x0) * u, y + sag * 4 * u * (1 - u), i + k0));
    }
    return (
      <g>
        <path d={`M ${x0} ${y} Q ${(x0 + x1) / 2} ${y + sag * 2} ${x1} ${y}`} fill="none" stroke="#2a2a2a" strokeWidth={2} />
        {items}
      </g>
    );
  };
  return (
    <svg className="backdrop" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width={1600} height={900} fill="#141a3a" />
      <circle cx={1360} cy={130} r={78} fill="#f6e7b0" opacity={0.95} />
      {[[80, 640, 260], [240, 700, 200], [1380, 680, 220], [1520, 620, 280]].map(([x, y, h]) => (
        <g key={x} fill="#0c1030">
          <rect x={x - 50} y={y - h} width={100} height={h + 300} />
          <polygon points={`${x - 74},${y - h} ${x + 74},${y - h} ${x},${y - h - 50}`} />
        </g>
      ))}
      <g fill="#c8102e" opacity={0.9}>
        <rect x={520} y={60} width={560} height={26} rx={8} />
        <rect x={555} y={110} width={490} height={16} />
        <rect x={585} y={80} width={30} height={260} />
        <rect x={985} y={80} width={30} height={260} />
      </g>
      <rect x={500} y={50} width={600} height={14} rx={7} fill="#1a1a1a" />
      {string(0, 700, 190, 70, 7, 0)}
      {string(900, 1600, 190, 70, 7, 1)}
      <rect x={0} y={760} width={1600} height={140} fill="#c98b4f" />
      <rect x={0} y={760} width={1600} height={6} fill="#6b3a1c" />
      {PETALS.map((p, i) => (
        <ellipse key={i} cx={p.x} cy={p.y} rx={6} ry={3.5} fill="#ffb7d0" opacity={0.75} className="petal"
          style={{ animationDuration: `${p.d}s`, animationDelay: `${p.delay}s`, transformOrigin: `${p.x}px ${p.y}px` }}
          transform={`rotate(${p.r} ${p.x} ${p.y})`} />
      ))}
    </svg>
  );
}
