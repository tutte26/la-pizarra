/* Cliente falso con la misma forma que supabase-js v2 (solo lo que usa La Pizarra). */
(function () {
  function createClient(url, key) {
    const SK = 'mock-session';
    let session = null; try { session = JSON.parse(localStorage.getItem(SK) || 'null'); } catch (e) {}
    const authCbs = [];
    async function post(path, body) {
      try {
        const r = await fetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key }, body: JSON.stringify(body) });
        return await r.json();
      } catch (e) { return { data: null, error: { message: 'TypeError: Failed to fetch', details: String(e), hint: '', code: '' } }; }
    }
    function builder(table) {
      const q = { table, action: 'select', filters: [] };
      const b = {
        select(cols) { if (q.action === 'select') q.cols = cols; return b; },
        range(s, e) { q.range = [s, e]; return b; },
        eq(c, v) { q.filters.push([c, v]); return b; },
        order(c) { q.order = c; return b; },
        maybeSingle() { q.single = true; return b; },
        upsert(p) { q.action = 'upsert'; q.payload = p; return b; },
        insert(p) { q.action = 'insert'; q.payload = p; return b; },
        update(p) { q.action = 'update'; q.payload = p; return b; },
        delete() { q.action = 'delete'; return b; },
        then(res, rej) { return post('/op', { ...q, token: session && session.access_token }).then(res, rej); },
      };
      return b;
    }
    const auth = {
      async getSession() { return { data: { session } }; },
      onAuthStateChange(cb) { authCbs.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      async signInWithPassword({ email, password }) {
        const r = await post('/auth/login', { email, password });
        if (r.error || !r.session) return { data: { user: null, session: null }, error: r.error || { message: 'error' } };
        session = r.session; localStorage.setItem(SK, JSON.stringify(session));
        authCbs.forEach(cb => cb('SIGNED_IN', session));
        return { data: { user: r.user, session }, error: null };
      },
      async signUp({ email, password, options }) {
        const r = await post('/auth/signup', { email, password, name: options && options.data && options.data.name });
        if (r.error) return { data: { user: null, session: null }, error: r.error };
        session = r.session; localStorage.setItem(SK, JSON.stringify(session));
        authCbs.forEach(cb => cb('SIGNED_IN', session));
        return { data: { user: r.user, session }, error: null };
      },
      async signOut() { session = null; localStorage.removeItem(SK); authCbs.forEach(cb => cb('SIGNED_OUT', null)); return { error: null }; },
    };
    function channel() {
      const hs = [];
      const ch = {
        on(type, filter, cb) { hs.push({ filter, cb }); return ch; },
        subscribe(statusCb) {
          const es = new EventSource(url + '/rt');
          es.onopen = () => statusCb && statusCb('SUBSCRIBED');
          es.onerror = () => statusCb && statusCb('CHANNEL_ERROR');
          es.onmessage = m => { const p = JSON.parse(m.data); hs.forEach(h => { if (h.filter.table === p.table) h.cb(p); }); };
          return ch;
        },
      };
      return ch;
    }
    return { from: builder, auth, channel };
  }
  window.supabase = { createClient };
})();
