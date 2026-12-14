import { collect } from './lib/fire-data.mjs';

// Fetch public INPE files in the visitor's browser. Parsing and geographic
// filtering stay off the UI thread; no Prenúncio API or cloud job is involved.
self.onmessage = async () => {
  try {
    self.postMessage({ data: await collect() });
  } catch {
    self.postMessage({ error: 'INPE feed unavailable' });
  }
};
