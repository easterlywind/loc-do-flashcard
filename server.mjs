import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || '0.0.0.0';

const DIST_DIR = path.join(__dirname, 'dist');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const BOARDS_DIR = path.join(DATA_DIR, 'boards');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const DEFAULT_BOARD_ID = 'mac-dinh';
const MAX_BODY_BYTES = 15 * 1024 * 1024; // 15 MB

fs.mkdirSync(BOARDS_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const IMAGE_EXT_MAP = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

function makeDefaultItems() {
  const now = Date.now();
  return [
    {
      id: 'item-1',
      name: 'Đèn bàn kim loại',
      author: 'Minh',
      img: '/images/0.jpg',
      status: 'pending',
      comment: '',
      comments: [],
      createdAt: now - 1000 * 60 * 7,
      updatedAt: now - 1000 * 60 * 7,
    },
    {
      id: 'item-2',
      name: 'Máy ảnh phim cũ',
      author: 'Lan',
      img: '/images/2.jpg',
      status: 'pending',
      comment: '',
      comments: [],
      createdAt: now - 1000 * 60 * 6,
      updatedAt: now - 1000 * 60 * 6,
    },
    {
      id: 'item-3',
      name: 'Chồng sách thiết kế',
      author: 'Minh',
      img: '/images/3.jpg',
      status: 'pending',
      comment: '',
      comments: [],
      createdAt: now - 1000 * 60 * 5,
      updatedAt: now - 1000 * 60 * 5,
    },
    {
      id: 'item-4',
      name: 'Balo vải canvas',
      author: 'Huy',
      img: '/images/4.jpg',
      status: 'pending',
      comment: '',
      comments: [],
      createdAt: now - 1000 * 60 * 4,
      updatedAt: now - 1000 * 60 * 4,
    },
    {
      id: 'item-5',
      name: 'Loa Bluetooth mini',
      author: 'Lan',
      img: '/images/5.jpg',
      status: 'pending',
      comment: '',
      comments: [],
      createdAt: now - 1000 * 60 * 3,
      updatedAt: now - 1000 * 60 * 3,
    },
    {
      id: 'item-6',
      name: 'Bộ ấm trà gốm',
      author: 'Minh',
      img: '/images/6.jpg',
      status: 'need',
      comment: '',
      comments: [],
      createdAt: now - 1000 * 60 * 2,
      updatedAt: now - 1000 * 60 * 2,
    },
    {
      id: 'item-7',
      name: 'Dây cáp sạc cũ',
      author: 'Huy',
      img: '/images/7.jpg',
      status: 'skip',
      comment: '',
      comments: [],
      createdAt: now - 1000 * 60 * 1,
      updatedAt: now - 1000 * 60 * 1,
    },
  ];
}

function sanitizeBoardId(raw) {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return clean || DEFAULT_BOARD_ID;
}

function sanitizeItemId(raw) {
  const clean = String(raw || '').replace(/[^a-zA-Z0-9-_]/g, '').slice(0, 96);
  return clean || null;
}

function boardFilePath(boardId) {
  return path.join(BOARDS_DIR, `${boardId}.json`);
}

function readBoard(boardId) {
  const filePath = boardFilePath(boardId);
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // Fallback below
    }
  }
  const initial = boardId === DEFAULT_BOARD_ID ? makeDefaultItems() : [];
  writeBoard(boardId, initial);
  return initial;
}

function writeBoard(boardId, items) {
  const filePath = boardFilePath(boardId);
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(items), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

// Per-board write queue to avoid concurrent race conditions
const boardLocks = new Map();
function withBoardLock(boardId, fn) {
  const prev = boardLocks.get(boardId) || Promise.resolve();
  const next = prev.then(fn, fn);
  boardLocks.set(
    boardId,
    next.finally(() => {
      if (boardLocks.get(boardId) === next) {
        boardLocks.delete(boardId);
      }
    })
  );
  return next;
}

// Server-Sent Events subscribers per board
const subscribers = new Map();
function broadcast(boardId, items) {
  const clients = subscribers.get(boardId);
  if (!clients || clients.size === 0) return;
  const payload = `data: ${JSON.stringify({ type: 'items', items })}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

function persistImageIfDataUrl(img) {
  if (typeof img !== 'string') return '';
  const match = img.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return img;
  const mime = match[1].toLowerCase();
  const ext = IMAGE_EXT_MAP[mime] || '.jpg';
  const buf = Buffer.from(match[2], 'base64');
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buf);
  return `/uploads/${filename}`;
}

function removeUploadedImage(imgUrl) {
  if (typeof imgUrl !== 'string' || !imgUrl.startsWith('/uploads/')) return;
  const filename = path.basename(imgUrl);
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return;
  const target = path.join(UPLOADS_DIR, filename);
  if (fs.existsSync(target)) {
    try {
      fs.unlinkSync(target);
    } catch {
      // Ignore cleanup errors
    }
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function serveFile(res, filePath, cacheControl = 'public, max-age=3600') {
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': cacheControl,
  });
  fs.createReadStream(filePath).pipe(res);
}

function normalizeItem(raw, fallbackTime) {
  const status = ['pending', 'need', 'skip', 'unsure'].includes(raw?.status)
    ? raw.status
    : 'pending';
  const comments = Array.isArray(raw?.comments)
    ? raw.comments.slice(-100).map((c, idx) => ({
        id: String(c?.id || `c-${fallbackTime}-${idx}`),
        author: String(c?.author || 'Ẩn danh').slice(0, 60),
        text: String(c?.text || '').slice(0, 500),
        createdAt: typeof c?.createdAt === 'number' ? c.createdAt : fallbackTime,
      }))
    : [];

  return {
    id: sanitizeItemId(raw?.id) || `item-${fallbackTime}-${crypto.randomBytes(3).toString('hex')}`,
    name: String(raw?.name || 'Đồ vật mới').trim().slice(0, 120) || 'Đồ vật mới',
    author: String(raw?.author || 'Ẩn danh').trim().slice(0, 60) || 'Ẩn danh',
    img: persistImageIfDataUrl(raw?.img || ''),
    status,
    comment: String(raw?.comment || '').slice(0, 500),
    comments,
    createdAt: typeof raw?.createdAt === 'number' ? raw.createdAt : fallbackTime,
    updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : fallbackTime,
  };
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(reqUrl.pathname);

  try {
    // Health check
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, mode: 'server' });
    }

    // Serve uploaded images
    if (pathname.startsWith('/uploads/') && (req.method === 'GET' || req.method === 'HEAD')) {
      const filename = path.basename(pathname.slice('/uploads/'.length));
      if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
        return sendJson(res, 400, { error: 'Invalid filename' });
      }
      const filePath = path.join(UPLOADS_DIR, filename);
      if (!fs.existsSync(filePath)) {
        return sendJson(res, 404, { error: 'Not found' });
      }
      return serveFile(res, filePath, 'public, max-age=31536000, immutable');
    }

    // Board SSE real-time stream
    const sseMatch = pathname.match(/^\/api\/boards\/([^/]+)\/events$/);
    if (sseMatch && req.method === 'GET') {
      const boardId = sanitizeBoardId(sseMatch[1]);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(': connected\n\n');

      let set = subscribers.get(boardId);
      if (!set) {
        set = new Set();
        subscribers.set(boardId, set);
      }
      set.add(res);

      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
          set.delete(res);
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(keepAlive);
        set.delete(res);
        if (set.size === 0) subscribers.delete(boardId);
      });
      return;
    }

    // Board reset
    const resetMatch = pathname.match(/^\/api\/boards\/([^/]+)\/reset$/);
    if (resetMatch && req.method === 'POST') {
      const boardId = sanitizeBoardId(resetMatch[1]);
      const items = await withBoardLock(boardId, () => {
        const now = Date.now();
        const next = readBoard(boardId).map((item) => ({
          ...item,
          status: 'pending',
          updatedAt: now,
        }));
        writeBoard(boardId, next);
        return next;
      });
      broadcast(boardId, items);
      return sendJson(res, 200, { items });
    }

    // Board bulk import
    const importMatch = pathname.match(/^\/api\/boards\/([^/]+)\/import$/);
    if (importMatch && req.method === 'PUT') {
      const boardId = sanitizeBoardId(importMatch[1]);
      const body = await readJsonBody(req);
      if (!Array.isArray(body.items)) {
        return sendJson(res, 400, { error: 'Invalid items array' });
      }
      const items = await withBoardLock(boardId, () => {
        const now = Date.now();
        const next = body.items.map((raw, idx) => normalizeItem(raw, now - idx));
        writeBoard(boardId, next);
        return next;
      });
      broadcast(boardId, items);
      return sendJson(res, 200, { items });
    }

    // Board items collection
    const colMatch = pathname.match(/^\/api\/boards\/([^/]+)\/items$/);
    if (colMatch) {
      const boardId = sanitizeBoardId(colMatch[1]);
      if (req.method === 'GET') {
        const items = readBoard(boardId);
        return sendJson(res, 200, { items });
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const rawList = Array.isArray(body.items) ? body.items : body.item ? [body.item] : [];
        if (rawList.length === 0) {
          return sendJson(res, 400, { error: 'No items provided' });
        }
        const items = await withBoardLock(boardId, () => {
          const now = Date.now();
          const current = readBoard(boardId);
          const created = rawList.map((raw, idx) => normalizeItem(raw, now + (rawList.length - idx)));
          const next = [...created, ...current];
          writeBoard(boardId, next);
          return next;
        });
        broadcast(boardId, items);
        return sendJson(res, 201, { items });
      }
    }

    // Single item patch / delete
    const itemMatch = pathname.match(/^\/api\/boards\/([^/]+)\/items\/([^/]+)$/);
    if (itemMatch) {
      const boardId = sanitizeBoardId(itemMatch[1]);
      const itemId = sanitizeItemId(itemMatch[2]);
      if (!itemId) return sendJson(res, 400, { error: 'Invalid item id' });

      if (req.method === 'PATCH') {
        const patch = await readJsonBody(req);
        const items = await withBoardLock(boardId, () => {
          const now = Date.now();
          const current = readBoard(boardId);
          const next = current.map((item) => {
            if (item.id !== itemId) return item;
            const status = ['pending', 'need', 'skip', 'unsure'].includes(patch.status)
              ? patch.status
              : item.status;
            return {
              ...item,
              status,
              name: typeof patch.name === 'string' ? patch.name.trim().slice(0, 120) || item.name : item.name,
              comment: typeof patch.comment === 'string' ? patch.comment.slice(0, 500) : item.comment,
              comments: Array.isArray(patch.comments) ? patch.comments.slice(-100) : item.comments,
              updatedAt: now,
            };
          });
          writeBoard(boardId, next);
          return next;
        });
        broadcast(boardId, items);
        return sendJson(res, 200, { items });
      }

      if (req.method === 'DELETE') {
        const items = await withBoardLock(boardId, () => {
          const current = readBoard(boardId);
          const target = current.find((i) => i.id === itemId);
          if (target) removeUploadedImage(target.img);
          const next = current.filter((i) => i.id !== itemId);
          writeBoard(boardId, next);
          return next;
        });
        broadcast(boardId, items);
        return sendJson(res, 200, { items });
      }
    }

    // Static assets from dist/
    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'API route not found' });
    }

    const safeRel = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    const candidate = path.join(DIST_DIR, safeRel === '/' ? 'index.html' : safeRel);
    if (candidate.startsWith(DIST_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      const cache = pathname.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : pathname.endsWith('.html')
          ? 'no-cache'
          : 'public, max-age=3600';
      return serveFile(res, candidate, cache);
    }

    // SPA fallback
    const indexPath = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(indexPath)) {
      return serveFile(res, indexPath, 'no-cache');
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Chưa build thư mục dist/. Hãy chạy: npm run build');
  } catch (err) {
    if (err?.message === 'PAYLOAD_TOO_LARGE') {
      return sendJson(res, 413, { error: 'Ảnh quá lớn' });
    }
    if (err?.message === 'INVALID_JSON') {
      return sendJson(res, 400, { error: 'JSON không hợp lệ' });
    }
    console.error(err);
    return sendJson(res, 500, { error: 'Lỗi máy chủ' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Lọc Đồ server đang chạy tại http://localhost:${PORT} (bind ${HOST}:${PORT})`);
  console.log(`Dữ liệu lưu tại: ${DATA_DIR}`);
});
