import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/noto-sans-sc';
import '@fontsource-variable/archivo/wdth.css';
import './ui/style.css';
import { App } from './ui/App';
createRoot(document.getElementById('root')!).render(<App />);
