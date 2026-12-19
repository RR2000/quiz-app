// The backend (repo quiz-backend) on the same origin: /api and /auth. The session is an HttpOnly cookie: nothing is
// kept in the browser but a short cache of the catalog, so the data follows the account on every device.

export class ApiError extends Error {
  constructor(status, body) {
    super((body && body.message) || `Errore ${status}`);
    this.status = status;
    this.code = body && body.error;
  }
}

async function call(method, path, body) {
  const opts = { method, headers: { Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store' };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, opts);
  } catch {
    throw new ApiError(0, { error: 'offline', message: 'Connessione assente: controlla la rete e riprova.' });
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const api = {
  me: () => call('GET', '/api/me'),
  catalog: () => call('GET', '/api/catalog'),
  stats: (subject) => call('GET', `/api/stats/${encodeURIComponent(subject)}`),
  history: (subject) => call('GET', `/api/quizzes?subject=${encodeURIComponent(subject)}`),
  create: (body) => call('POST', '/api/quizzes', body),
  quiz: (id) => call('GET', `/api/quizzes/${id}`),
  answer: (id, position, choice) => call('POST', `/api/quizzes/${id}/answer`, { position, choice }),
  nextBlock: (id) => call('POST', `/api/quizzes/${id}/next-block`, {}),
  finish: (id) => call('POST', `/api/quizzes/${id}/finish`, {}),
  bookmark: (itemId, saved) => call('POST', '/api/bookmarks', { item_id: itemId, saved }),
  bookmarks: (subject) => call('GET', `/api/bookmarks?subject=${encodeURIComponent(subject)}`),
  report: (itemId, message) => call('POST', '/api/reports', { item_id: itemId, message }),
  reports: () => call('GET', '/api/admin/reports'),
  resolve: (id) => call('POST', `/api/admin/reports/${id}/resolve`, {}),
  logout: () => call('POST', '/auth/logout', {}),
};
