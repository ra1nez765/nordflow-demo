// latin-ext нужен для знака рубля
import '@fontsource/geologica/latin-ext-600.css';
import '@fontsource/golos-text/latin-ext-400.css';
import '@fontsource/golos-text/latin-ext-500.css';
import '@fontsource/golos-text/latin-ext-600.css';
import '@fontsource/geologica/latin-600.css';
import '@fontsource/geologica/cyrillic-600.css';
import '@fontsource/geologica/latin-700.css';
import '@fontsource/geologica/cyrillic-700.css';
import '@fontsource/golos-text/latin-400.css';
import '@fontsource/golos-text/cyrillic-400.css';
import '@fontsource/golos-text/latin-500.css';
import '@fontsource/golos-text/cyrillic-500.css';
import '@fontsource/golos-text/latin-600.css';
import '@fontsource/golos-text/cyrillic-600.css';
import { MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { StoreProvider } from './ui/store';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <StoreProvider>
        <App />
      </StoreProvider>
    </MotionConfig>
  </StrictMode>,
);
