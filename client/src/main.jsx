import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/fredoka/latin-400.css';
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/archivo/latin-900-italic.css';
import './styles.css';
import { runOneTimeStorageReset } from '@/utils/storageReset.js';

runOneTimeStorageReset();

document.fonts?.load('500 24px "Fredoka"');
document.fonts?.load('italic 900 48px "Archivo"');
document.fonts?.load('italic 900 120px "Archivo"');

Promise.all([import('@/utils/pwa.js'), import('./App.jsx')]).then(
  ([{ initPwa }, { default: App }]) => {
    initPwa();
    createRoot(document.getElementById('root')).render(
      <StrictMode>
        <App />
      </StrictMode>
    );
  }
);
