import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/noto-nastaliq-urdu/400.css';
import './styles.css';
import { App } from './App';
import { PhotoReview } from './PhotoReview';

// http://localhost:4200/#photos is the photo review page; everything else is the map.
const photos = window.location.hash === '#photos';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {photos ? <PhotoReview /> : <App />}
  </StrictMode>,
);
