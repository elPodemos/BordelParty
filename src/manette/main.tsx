import { createRoot } from 'react-dom/client';
import '../shared/theme.css';
import './manette.css';
import { ClientNet } from '../shared/net/client';
import { App } from './App';

document.documentElement.classList.toggle('calm', matchMedia('(prefers-reduced-motion: reduce)').matches);

const net = new ClientNet();
net.autoJoin();
createRoot(document.getElementById('root')!).render(<App net={net} />);
