import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  {children: React.ReactNode},
  ErrorBoundaryState
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Onbekende fout tijdens het laden van de app.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full flex items-center justify-center p-6 bg-[#09131d] text-slate-100">
          <div className="max-w-md w-full p-6 rounded-xl border border-slate-700 bg-[#0f1c29] space-y-4">
            <h1 className="text-lg font-bold text-white">Vrachtline kon niet starten</h1>
            <p className="text-xs text-slate-300 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
            >
              Pagina herladen
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function showFatalBootError(message: string) {
  const root = document.getElementById('root');
  if (!root || root.hasChildNodes()) return;
  root.innerHTML =
    '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#09131d;color:#f1f5f9;font-family:system-ui,sans-serif;">' +
    '<div style="max-width:440px;width:100%;padding:24px;border-radius:12px;border:1px solid #334155;background:#0f1c29;">' +
    '<h1 style="font-size:18px;font-weight:700;margin:0 0 10px 0;">Vrachtline kon niet laden</h1>' +
    '<p style="font-size:13px;color:#cbd5e1;line-height:1.5;margin:0 0 16px 0;"></p>' +
    '<button type="button" onclick="window.location.reload()" style="padding:8px 16px;border:0;border-radius:8px;background:#f59e0b;color:#020617;font-size:13px;font-weight:700;cursor:pointer;">Opnieuw proberen</button>' +
    '</div></div>';
  const p = root.querySelector('p');
  if (p) p.textContent = message;
}

window.addEventListener('error', (event) => {
  if (event?.message) showFatalBootError(event.message);
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event?.reason;
  const msg = reason instanceof Error ? reason.message : String(reason || '');
  if (msg) showFatalBootError(msg);
});

const rootEl = document.getElementById('root');
if (rootEl) {
  try {
    createRoot(rootEl).render(
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    );
  } catch (err) {
    showFatalBootError(
      err instanceof Error ? err.message : 'Onbekende opstartfout in de browser.'
    );
  }
}
