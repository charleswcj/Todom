/**
 * 零依赖静态文件服务器，仅供本地开发预览（bun run dev）。
 * 直接双击 index.html 也能运行，这个服务器只是提供 http:// 访问与统一入口。
 */
const path = require('node:path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 5173);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

Bun.serve({
  port: PORT,
  async fetch(request) {
    const url = new URL(request.url);
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return new Response('400 Bad Request', { status: 400 });
    }

    if (pathname === '/') pathname = '/index.html';

    // 规范化路径并限制在项目目录内，防止 ../ 目录穿越
    const filePath = path.resolve(ROOT, `.${pathname}`);
    if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
      return new Response('403 Forbidden', { status: 403 });
    }

    const file = Bun.file(filePath);
    if (!(await file.exists())) {
      return new Response('404 Not Found', { status: 404 });
    }

    const ext = path.extname(filePath).toLowerCase();
    return new Response(file, {
      headers: { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' },
    });
  },
});

console.log(`开发服务器已启动：http://localhost:${PORT}`);