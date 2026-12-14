export function collectInBrowser() {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../fire-worker.mjs', import.meta.url), { type: 'module' });
    const finish = (error, data) => {
      clearTimeout(timer);
      worker.terminate();
      if (error) reject(error);
      else resolve(data);
    };
    const timer = setTimeout(() => finish(new Error('INPE request timed out')), 45000);
    worker.onmessage = ({ data }) => finish(data.error ? new Error(data.error) : null, data.data);
    worker.onerror = () => finish(new Error('INPE worker failed'));
    worker.postMessage({});
  });
}
