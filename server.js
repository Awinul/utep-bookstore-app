// UTEP Bookstore Order Fulfillment - demo web app
// Plain Node.js only. No npm install needed. Run with: node server.js

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'data', 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

// ---------- Staff login ----------
// One shared login for the whole staff area (Staff Pick List + Supervisor).
// Change the username/password here any time. This is a simple demo gate,
// not real security: it is enough to keep a casual visitor from clicking
// into the staff pages, but it does not hash passwords or use HTTPS.
const STAFF_USERNAME = 'staff';
const STAFF_PASSWORD = '1234';

// token -> { createdAt }. Lives only in memory, so everyone is logged out
// again if the server restarts. That's expected for a demo.
const sessions = new Map();

function getToken(req) {
  return req.headers['x-auth-token'] || null;
}

function requireAuth(req, res) {
  const token = getToken(req);
  if (!token || !sessions.has(token)) {
    sendJSON(res, 401, { error: 'Please log in again.' });
    return false;
  }
  return true;
}

// ---------- Tiny JSON "database" ----------
// This file on disk is our database. Every change is written straight to it,
// so data survives restarts, unlike data kept only in a browser.

function seedDatabase() {
  return {
    nextOrderId: 1,
    items: [
      { id: 1, title: 'Intro to Systems Engineering', isbn: '978-0-134-04946-7', location: 'Aisle 3, Shelf B', stockQty: 4 },
      { id: 2, title: 'Calculus I Textbook', isbn: '978-1-305-27176-0', location: 'Aisle 1, Shelf A', stockQty: 2 },
      { id: 3, title: 'UTEP Engineering Notebook', isbn: '978-0-991-23456-1', location: 'Aisle 5, Shelf C', stockQty: 10 },
      { id: 4, title: 'Technical Writing Handbook', isbn: '978-0-321-99787-4', location: 'Aisle 2, Shelf D', stockQty: 0 },
      { id: 5, title: 'Database Systems Basics', isbn: '978-0-133-97077-0', location: 'Aisle 4, Shelf A', stockQty: 3 }
    ],
    orders: []
  };
}

function loadDB() {
  if (!fs.existsSync(DB_FILE)) {
    const fresh = seedDatabase();
    saveDB(fresh);
    return fresh;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  return JSON.parse(raw);
}

function saveDB(db) {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

// ---------- Helpers ----------

function sendJSON(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function notFound(res) {
  sendJSON(res, 404, { error: 'Not found' });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function findOrder(db, orderId) {
  return db.orders.find((o) => o.id === orderId);
}

function recomputeOrderStatus(order) {
  const hasUnresolved = order.items.some((i) => i.pickStatus === 'unresolved');
  const allDone = order.items.every((i) => i.pickStatus === 'picked' || i.pickStatus === 'canceled');
  if (order.status === 'ready' || order.status === 'canceled') return; // final states stay
  if (hasUnresolved) {
    order.status = 'exception';
  } else if (allDone) {
    order.status = 'verify'; // ready for staff to verify + complete
  } else {
    order.status = 'picking';
  }
}

// ---------- Static file serving ----------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

function serveStatic(req, res, pathname) {
  let filePath = pathname === '/' ? '/index.html' : pathname;
  const fullPath = path.join(PUBLIC_DIR, filePath);
  // prevent escaping the public directory
  if (!fullPath.startsWith(PUBLIC_DIR)) return notFound(res);
  fs.readFile(fullPath, (err, content) => {
    if (err) return notFound(res);
    const ext = path.extname(fullPath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(content);
  });
}

// ---------- Request handler ----------

const server = http.createServer(async (req, res) => {
  const parsed = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsed.pathname;
  const method = req.method;

  try {
    // ----- Staff login -----
    if (method === 'POST' && pathname === '/api/login') {
      const body = await readBody(req);
      if (body.username === STAFF_USERNAME && body.password === STAFF_PASSWORD) {
        const token = crypto.randomUUID();
        sessions.set(token, { createdAt: Date.now() });
        return sendJSON(res, 200, { token });
      }
      return sendJSON(res, 401, { error: 'That username or password is not right.' });
    }

    if (method === 'POST' && pathname === '/api/logout') {
      const token = getToken(req);
      if (token) sessions.delete(token);
      return sendJSON(res, 200, { ok: true });
    }

    // ----- Student: catalog -----
    if (method === 'GET' && pathname === '/api/catalog') {
      const db = loadDB();
      return sendJSON(res, 200, db.items);
    }

    // ----- Student: recent orders (for the home page tracker list) -----
    if (method === 'GET' && pathname === '/api/orders/recent') {
      const db = loadDB();
      const recent = db.orders.slice(-20).reverse();
      return sendJSON(res, 200, recent);
    }

    // ----- Student: place an order -----
    if (method === 'POST' && pathname === '/api/orders') {
      const body = await readBody(req);
      const db = loadDB();
      const studentName = (body.studentName || '').trim() || 'Unnamed student';
      const itemIds = Array.isArray(body.itemIds) ? body.itemIds : [];
      if (itemIds.length === 0) {
        return sendJSON(res, 400, { error: 'Pick at least one item' });
      }
      const orderItems = itemIds.map((id) => {
        const item = db.items.find((i) => i.id === id);
        if (!item) return null;
        return {
          itemId: item.id,
          title: item.title,
          isbn: item.isbn,
          location: item.location,
          pickStatus: 'pending',
          note: ''
        };
      }).filter(Boolean);

      const order = {
        id: db.nextOrderId++,
        studentName,
        status: 'picking',
        createdAt: new Date().toISOString(),
        completedAt: null,
        items: orderItems
      };
      db.orders.push(order);
      saveDB(db);
      return sendJSON(res, 201, order);
    }

    // ----- Student: track one order -----
    let m = pathname.match(/^\/api\/orders\/(\d+)$/);
    if (method === 'GET' && m) {
      const db = loadDB();
      const order = findOrder(db, Number(m[1]));
      if (!order) return notFound(res);
      return sendJSON(res, 200, order);
    }

    // ----- Staff: list open orders (pick queue) -----
    if (method === 'GET' && pathname === '/api/staff/orders') {
      if (!requireAuth(req, res)) return;
      const db = loadDB();
      const open = db.orders.filter((o) => o.status !== 'ready' && o.status !== 'canceled');
      return sendJSON(res, 200, open);
    }

    // ----- Staff: one order's pick list -----
    m = pathname.match(/^\/api\/staff\/orders\/(\d+)$/);
    if (method === 'GET' && m) {
      if (!requireAuth(req, res)) return;
      const db = loadDB();
      const order = findOrder(db, Number(m[1]));
      if (!order) return notFound(res);
      return sendJSON(res, 200, order);
    }

    // ----- Staff: mark item found (scanned) -----
    m = pathname.match(/^\/api\/staff\/orders\/(\d+)\/items\/(\d+)\/found$/);
    if (method === 'POST' && m) {
      if (!requireAuth(req, res)) return;
      const db = loadDB();
      const order = findOrder(db, Number(m[1]));
      if (!order) return notFound(res);
      const orderItem = order.items.find((i) => i.itemId === Number(m[2]));
      if (!orderItem) return notFound(res);
      orderItem.pickStatus = 'picked';
      orderItem.note = '';
      const dbItem = db.items.find((i) => i.id === orderItem.itemId);
      if (dbItem && dbItem.stockQty > 0) dbItem.stockQty -= 1; // inventory updates right away
      recomputeOrderStatus(order);
      saveDB(db);
      return sendJSON(res, 200, order);
    }

    // ----- Staff: mark item unresolved (sends to supervisor) -----
    m = pathname.match(/^\/api\/staff\/orders\/(\d+)\/items\/(\d+)\/unresolved$/);
    if (method === 'POST' && m) {
      if (!requireAuth(req, res)) return;
      const body = await readBody(req);
      const db = loadDB();
      const order = findOrder(db, Number(m[1]));
      if (!order) return notFound(res);
      const orderItem = order.items.find((i) => i.itemId === Number(m[2]));
      if (!orderItem) return notFound(res);
      orderItem.pickStatus = 'unresolved';
      orderItem.note = body.note || 'Item not found on shelf';
      recomputeOrderStatus(order);
      saveDB(db);
      return sendJSON(res, 200, order);
    }

    // ----- Supervisor: list all unresolved items across orders -----
    if (method === 'GET' && pathname === '/api/supervisor/exceptions') {
      if (!requireAuth(req, res)) return;
      const db = loadDB();
      const exceptions = [];
      db.orders.forEach((order) => {
        order.items.forEach((item) => {
          if (item.pickStatus === 'unresolved') {
            exceptions.push({ orderId: order.id, studentName: order.studentName, ...item });
          }
        });
      });
      return sendJSON(res, 200, exceptions);
    }

    // ----- Supervisor: resolve an exception -----
    m = pathname.match(/^\/api\/supervisor\/orders\/(\d+)\/items\/(\d+)\/resolve$/);
    if (method === 'POST' && m) {
      if (!requireAuth(req, res)) return;
      const body = await readBody(req);
      const db = loadDB();
      const order = findOrder(db, Number(m[1]));
      if (!order) return notFound(res);
      const orderItem = order.items.find((i) => i.itemId === Number(m[2]));
      if (!orderItem) return notFound(res);

      if (body.available) {
        // Stock available: give staff the real location, resume picking
        orderItem.pickStatus = 'pending';
        orderItem.location = body.location || orderItem.location;
        orderItem.note = 'Supervisor confirmed in stock, resume picking';
      } else {
        // Not in stock: cancel this item
        orderItem.pickStatus = 'canceled';
        orderItem.note = 'Supervisor confirmed out of stock, item canceled';
      }
      recomputeOrderStatus(order);
      saveDB(db);
      return sendJSON(res, 200, order);
    }

    // ----- Staff: verify and complete an order -----
    m = pathname.match(/^\/api\/staff\/orders\/(\d+)\/complete$/);
    if (method === 'POST' && m) {
      if (!requireAuth(req, res)) return;
      const db = loadDB();
      const order = findOrder(db, Number(m[1]));
      if (!order) return notFound(res);
      const stillUnresolved = order.items.some((i) => i.pickStatus === 'unresolved');
      const stillPending = order.items.some((i) => i.pickStatus === 'pending');
      if (stillUnresolved || stillPending) {
        return sendJSON(res, 400, { error: 'Order is not ready to complete yet' });
      }
      order.status = 'ready';
      order.completedAt = new Date().toISOString();
      saveDB(db);
      return sendJSON(res, 200, order);
    }

    // ----- Anything else: serve static frontend files -----
    if (method === 'GET') {
      return serveStatic(req, res, pathname);
    }

    return notFound(res);
  } catch (err) {
    console.error(err);
    return sendJSON(res, 500, { error: 'Server error', detail: String(err) });
  }
});

server.listen(PORT, () => {
  console.log(`UTEP Bookstore demo running at http://localhost:${PORT}`);
  console.log('Press Ctrl+C to stop it.');
});
