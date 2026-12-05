// A stand-in for the Realtime SFU HTTPS API (server/sfu.js), for tests.
/** A fetch that answers like the Realtime API, keeping every session's tracks; fail(path) can make a call fail. */
export function fakeSfu() {
  const calls = [], sessions = new Map();
  let n = 0;
  const api = { calls, sessions, fail: () => null };
  api.fetch = async (url, init) => {
    const path = url.replace(/^https:\/\/rtc\.live\.cloudflare\.com\/v1\/apps\/[^/]+/, '');
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ method: init.method, path, body, auth: init.headers.Authorization });
    const bad = api.fail(path, body);
    if (bad) return Response.json(bad, { status: bad.status || 400 });
    if (path === '/sessions/new') {
      const id = 's' + ++n;
      sessions.set(id, { tracks: new Map(), mid: 0, pending: false });
      return Response.json({ sessionId: id });
    }
    const [, , sid, what, verb] = path.split('/');
    const s = sessions.get(sid);
    if (!s) return Response.json({ errorCode: 'session_not_found' }, { status: 404 });
    if (what === 'tracks' && verb === 'new') {
      if (s.pending) return Response.json({ errorCode: 'renegotiation_pending' }, { status: 406 });
      if (body.sessionDescription) {
        s.tracks.set(body.tracks[0].mid, { local: body.tracks[0].trackName });
        return Response.json({ requiresImmediateRenegotiation: false, tracks: [{ trackName: body.tracks[0].trackName, mid: body.tracks[0].mid }], sessionDescription: { type: 'answer', sdp: 'answer-' + sid } });
      }
      const tracks = body.tracks.map((t) => {
        const from = sessions.get(t.sessionId);
        if (!from || ![...from.tracks.values()].some((x) => x.local === t.trackName)) return { ...t, errorCode: 'track_not_found' };
        const mid = String(++s.mid + 10);
        s.tracks.set(mid, { remote: t.sessionId });
        return { sessionId: t.sessionId, trackName: t.trackName, mid };
      });
      s.pending = tracks.some((t) => !t.errorCode);
      return Response.json({ requiresImmediateRenegotiation: s.pending, tracks, ...(s.pending ? { sessionDescription: { type: 'offer', sdp: 'offer-' + sid } } : {}) });
    }
    if (what === 'renegotiate') {
      s.pending = false;
      return Response.json({});
    }
    if (what === 'tracks' && verb === 'close') {
      for (const t of body.tracks) s.tracks.delete(t.mid);
      return Response.json({ requiresImmediateRenegotiation: false, tracks: body.tracks });
    }
    return Response.json({ errorCode: 'nope' }, { status: 404 });
  };
  /** The publisher sessions pulled into sid. */
  api.pulled = (sid) => [...(sessions.get(sid)?.tracks.values() ?? [])].filter((t) => t.remote).map((t) => t.remote).sort();
  return api;
}
