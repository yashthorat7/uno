import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/fredoka/latin-400.css';
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/archivo/latin-900-italic.css';
import App from './App.jsx';
import './styles.css';
import { initPwa } from '@/utils/pwa.js';

initPwa();

document.fonts?.load('500 24px "Fredoka"');
document.fonts?.load('italic 900 48px "Archivo"');
document.fonts?.load('italic 900 120px "Archivo"');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
