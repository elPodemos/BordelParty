import { createRoot } from 'react-dom/client';
import '../shared/theme.css';
import './ecran.css';
import './motion';
import { HostNet } from '../shared/net/host';
import { App } from './App';

const net = new HostNet();
net.start();

createRoot(document.getElementById('root')!).render(<App net={net} />);
