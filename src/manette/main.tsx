import { createRoot } from 'react-dom/client';
import '../shared/theme.css';
import './manette.css';
import { ClientNet } from '../shared/net/client';
import { App } from './App';

const net = new ClientNet();
createRoot(document.getElementById('root')!).render(<App net={net} />);
