import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/noto-sans-sc';
import '@fontsource-variable/archivo/wdth.css';
import './ui/style.css';
import { App } from './ui/App';
createRoot(document.getElementById('root')!).render(<App />);
// 装成应用后可离线打开；嵌在别的页面里时不注册
if (import.meta.env.PROD && import.meta.env.MODE !== 'artifact' && window.top === window) void navigator.serviceWorker?.register('./sw.js').catch(() => {});
