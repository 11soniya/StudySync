const TOAST_HOST_ID = 'studysync-toast-host';

export function showPageToast(
  message: string,
  variant: 'success' | 'warning' | 'error' | 'info' = 'info',
  durationMs = 4500
): void {
  if (!document.body) return;

  let host = document.getElementById(TOAST_HOST_ID);
  if (!host) {
    host = document.createElement('div');
    host.id = TOAST_HOST_ID;
    host.style.position = 'fixed';
    host.style.bottom = '20px';
    host.style.right = '20px';
    host.style.zIndex = '2147483647';
    document.body.appendChild(host);
  }

  const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
  const accent =
    variant === 'success'
      ? '#10b981'
      : variant === 'warning'
        ? '#f59e0b'
        : variant === 'error'
          ? '#ef4444'
          : '#8b5cf6';

  shadow.innerHTML = `
    <style>
      .ss-toast {
        display: flex;
        align-items: center;
        gap: 10px;
        max-width: 360px;
        padding: 12px 16px;
        border-radius: 12px;
        background: rgba(17, 19, 27, 0.96);
        color: #f3f4f6;
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-left: 4px solid ${accent};
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
        font-family: Inter, ui-sans-serif, system-ui, -apple-system, sans-serif;
        font-size: 13px;
        line-height: 1.4;
      }
      .ss-badge {
        font-weight: 700;
        color: ${accent};
        flex-shrink: 0;
      }
    </style>
    <div class="ss-toast" role="status" aria-live="polite">
      <span class="ss-badge">StudySync</span>
      <span>${escapeHtml(message)}</span>
    </div>
  `;

  window.setTimeout(() => {
    if (host?.shadowRoot) {
      host.shadowRoot.innerHTML = '';
    }
  }, durationMs);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
