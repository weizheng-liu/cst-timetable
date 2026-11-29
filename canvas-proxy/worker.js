// Canvas 中转（Cloudflare Worker）
// 作用：替课表网页去请求 nu.instructure.com，绕开浏览器的跨域限制。
// token 由课表在请求头里带过来，这里只转发，不保存、不记录。
const CANVAS = 'https://nu.instructure.com';

// 只有这些网站能用这个中转（防止别的网页把它当公共代理）
const ALLOWED_ORIGINS = [
  'https://weizheng-liu.github.io',
  'http://localhost:5173',
];

// 只放行只读的、课表需要的接口
const ALLOWED_PATHS = [
  /^\/api\/v1\/users\/self$/,
  /^\/api\/v1\/users\/self\/(upcoming_events|todo)$/,
  /^\/api\/v1\/planner\/items$/,
  /^\/api\/v1\/courses$/,
  /^\/api\/v1\/courses\/\d+\/assignments$/,
  /^\/api\/v1\/courses\/\d+\/assignments\/\d+$/,
  /^\/api\/v1\/courses\/\d+\/quizzes\/\d+$/,
  /^\/api\/v1\/courses\/\d+\/discussion_topics\/\d+$/,
  /^\/api\/v1\/calendar_events\/\d+$/,
  /^\/api\/v1\/announcements$/,
  /^\/api\/v1\/calendar_events$/,
];

export default {
  async fetch(req) {
    const origin = req.headers.get('Origin') || '';
    const allowed = ALLOWED_ORIGINS.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': allowed ? origin : 'null',
      'Access-Control-Allow-Headers': 'Authorization',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Expose-Headers': 'Link, X-Upstream-Status',
      'Vary': 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers: cors });
    if (!allowed || req.method !== 'GET') return new Response('forbidden', { status: 403, headers: cors });

    const url = new URL(req.url);
    if (url.pathname === '/' ) return new Response('ok', { headers: cors });
    if (!ALLOWED_PATHS.some((r) => r.test(url.pathname))) return new Response('path not allowed', { status: 404, headers: cors });

    const auth = req.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) return new Response('missing token', { status: 401, headers: cors });

    const res = await fetch(CANVAS + url.pathname + url.search, {
      headers: {
        Authorization: auth,
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (cst-timetable canvas proxy)',
      },
    });
    const headers = new Headers(cors);
    headers.set('X-Upstream-Status', String(res.status));
    headers.set('Content-Type', res.headers.get('Content-Type') || 'application/json');
    headers.set('Cache-Control', 'no-store');
    const link = res.headers.get('Link');
    if (link) headers.set('Link', link.split(CANVAS).join(url.origin)); // 分页链接也指向中转
    return new Response(res.body, { status: res.status, headers });
  },
};
