import { createRoot } from 'react-dom/client';
import { OdyxApp } from './components/OdyxApp';
import './styles/overlay.css';

const root = document.getElementById('odyx-root');
if (root) {
  createRoot(root).render(<OdyxApp />);
}
