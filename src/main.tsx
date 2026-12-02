import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { arvanProxyUrl } from './utils/arvanUrl';
import './index.css';

// فالبک تصاویر در اسکریپت درون index.html انجام می‌شود (حتی قبل از اجرای React).
// اینجا فقط ویدیوهایی را که React بعداً می‌سازد مدیریت می‌کنیم.
document.addEventListener(
  'error',
  (event) => {
    const target = event.target;

    if (target instanceof HTMLVideoElement) {
      if (target.dataset.arvanFallback) return;
      const current = target.currentSrc || target.src;
      const fallback = arvanProxyUrl(current);
      if (fallback && fallback !== current) {
        target.dataset.arvanFallback = '1';
        target.src = fallback;
        target.load();
      }
    }
  },
  true,
);

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
