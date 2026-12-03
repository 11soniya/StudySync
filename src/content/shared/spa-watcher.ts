export function watchUrlChanges(onUrlChange: (url: string) => void): () => void {
  let lastUrl = window.location.href;

  const check = () => {
    const current = window.location.href;
    if (current !== lastUrl) {
      lastUrl = current;
      onUrlChange(current);
    }
  };

  const origPush = history.pushState;
  const origReplace = history.replaceState;

  history.pushState = function (...args) {
    const ret = origPush.apply(this, args);
    queueMicrotask(check);
    return ret;
  };

  history.replaceState = function (...args) {
    const ret = origReplace.apply(this, args);
    queueMicrotask(check);
    return ret;
  };

  window.addEventListener('popstate', check);
  const intervalId = window.setInterval(check, 1000);

  return () => {
    history.pushState = origPush;
    history.replaceState = origReplace;
    window.removeEventListener('popstate', check);
    window.clearInterval(intervalId);
  };
}
