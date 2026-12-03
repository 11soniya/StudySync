export interface SaveButtonController {
  mount: () => void;
  unmount: () => void;
  setBusy: (busy: boolean) => void;
}

export function createSaveSessionButtonController(options: {
  hostId: string;
  platformLabel: 'ChatGPT' | 'Gemini';
  onSaveClick: () => Promise<unknown> | unknown;
}): SaveButtonController {
  const { hostId, platformLabel, onSaveClick } = options;
  let isBusy = false;

  const render = (shadow: ShadowRoot) => {
    shadow.innerHTML = `
      <style>
        :host {
          all: initial;
        }
        .ss-btn {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 9px 14px;
          border-radius: 9999px;
          border: 1px solid rgba(167, 139, 250, 0.45);
          background: linear-gradient(135deg, rgba(24, 24, 36, 0.94), rgba(15, 17, 25, 0.96));
          color: #f5f3ff;
          font-family: Inter, ui-sans-serif, system-ui, -apple-system, sans-serif;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(139, 92, 246, 0.15);
          backdrop-filter: blur(10px);
          transition: transform 120ms ease, box-shadow 150ms ease, border-color 150ms ease;
        }
        .ss-btn:hover:not(:disabled) {
          transform: translateY(-1px);
          border-color: rgba(167, 139, 250, 0.85);
          box-shadow: 0 10px 28px rgba(124, 58, 237, 0.35);
        }
        .ss-btn:disabled {
          opacity: 0.7;
          cursor: wait;
        }
        .ss-dot {
          width: 8px;
          height: 8px;
          border-radius: 9999px;
          background: #8b5cf6;
          box-shadow: 0 0 8px #8b5cf6;
          flex-shrink: 0;
        }
        .ss-sub {
          font-size: 10px;
          font-weight: 500;
          color: #a78bfa;
          background: rgba(139, 92, 246, 0.15);
          padding: 2px 6px;
          border-radius: 9999px;
        }
      </style>
      <button
        type="button"
        class="ss-btn"
        title="Extract current ${platformLabel} conversation to StudySync preview"
        ${isBusy ? 'disabled' : ''}
      >
        <span class="ss-dot"></span>
        <span>${isBusy ? 'Extracting...' : 'Save Session'}</span>
        <span class="ss-sub">StudySync</span>
      </button>
    `;

    const btn = shadow.querySelector('button');
    btn?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!isBusy) {
        void onSaveClick();
      }
    });
  };

  const mount = () => {
    if (!document.body) return;
    let host = document.getElementById(hostId);
    if (host) return; // Strict deduplication across SPA navigation

    host = document.createElement('div');
    host.id = hostId;
    host.style.position = 'fixed';
    host.style.top = '68px';
    host.style.right = '20px';
    host.style.zIndex = '2147483640';

    const shadow = host.attachShadow({ mode: 'open' });
    render(shadow);
    document.body.appendChild(host);
  };

  const unmount = () => {
    const host = document.getElementById(hostId);
    if (host) {
      host.remove();
    }
  };

  const setBusy = (busy: boolean) => {
    isBusy = busy;
    const host = document.getElementById(hostId);
    if (host?.shadowRoot) {
      render(host.shadowRoot);
    }
  };

  return { mount, unmount, setBusy };
}
