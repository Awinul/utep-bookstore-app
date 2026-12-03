// Shared helpers used by every page.

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ---------- Login / staff area access ----------
// This is a simple, single shared login for the whole staff area (Pick List
// + Supervisor). It is enough to keep casual visitors out during a demo.
// It is NOT real security (no password hashing, no HTTPS requirement) and
// should not be used to protect real student data.

const AUTH_TOKEN_KEY = 'utep_auth_token';

function getAuthToken() {
  try { return localStorage.getItem(AUTH_TOKEN_KEY); } catch (e) { return null; }
}

function setAuthToken(token) {
  try { localStorage.setItem(AUTH_TOKEN_KEY, token); } catch (e) {}
}

function clearAuthToken() {
  try { localStorage.removeItem(AUTH_TOKEN_KEY); } catch (e) {}
}

function isLoggedIn() {
  return !!getAuthToken();
}

// Change the staff username/password here.
const STAFF_USERNAME = 'staff';
const STAFF_PASSWORD = '1234';

async function login(username, password) {
  if (username !== STAFF_USERNAME || password !== STAFF_PASSWORD) {
    throw new Error('That username or password is not right.');
  }
  setAuthToken('logged-in');
}

function logout() {
  clearAuthToken();
  location.href = 'index.html';
}

// Call at the top of staff.html / supervisor.html. Sends the visitor to the
// login page if they are not signed in yet.
function requireStaffLogin() {
  if (!isLoggedIn()) {
    location.href = 'staff-login.html';
    return false;
  }
  return true;
}

// ---------- Browser "database" ----------
// Everything is stored in this browser's localStorage, so the site needs no
// server and can be hosted on GitHub Pages. Each browser keeps its own data.

const DB_KEY = 'utep_bookstore_db';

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
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* fall through to a fresh database */ }
  const fresh = seedDatabase();
  saveDB(fresh);
  return fresh;
}

function saveDB(db) {
  try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) {}
}

function recomputeOrderStatus(order) {
  const hasUnresolved = order.items.some((i) => i.pickStatus === 'unresolved');
  const allDone = order.items.every((i) => i.pickStatus === 'picked' || i.pickStatus === 'canceled');
  if (order.status === 'ready' || order.status === 'canceled') return; // final states stay
  if (hasUnresolved) order.status = 'exception';
  else if (allDone) order.status = 'verify';
  else order.status = 'picking';
}

function apiError(message) {
  return new Error(message);
}

// ---------- API helper ----------
// Same paths the old server used, handled right here in the browser.

async function api(path, options) {
  const method = ((options && options.method) || 'GET').toUpperCase();
  const body = options && options.body ? JSON.parse(options.body) : {};

  // Staff and supervisor actions need a login.
  if (path.indexOf('/api/staff') === 0 || path.indexOf('/api/supervisor') === 0) {
    if (!isLoggedIn()) {
      location.href = 'staff-login.html';
      throw apiError('Please log in again.');
    }
  }

  const db = loadDB();
  const findOrder = (id) => {
    const order = db.orders.find((o) => o.id === Number(id));
    if (!order) throw apiError('Not found');
    return order;
  };
  const findOrderItem = (order, itemId) => {
    const item = order.items.find((i) => i.itemId === Number(itemId));
    if (!item) throw apiError('Not found');
    return item;
  };
  // Return copies so pages never edit the stored data by accident.
  const out = (data) => JSON.parse(JSON.stringify(data));
  let m;

  if (method === 'GET' && path === '/api/catalog') return out(db.items);

  if (method === 'GET' && path === '/api/orders/recent') {
    return out(db.orders.slice(-20).reverse());
  }

  if (method === 'POST' && path === '/api/orders') {
    const studentName = (body.studentName || '').trim() || 'Unnamed student';
    const itemIds = Array.isArray(body.itemIds) ? body.itemIds : [];
    if (itemIds.length === 0) throw apiError('Pick at least one item');
    const orderItems = itemIds.map((id) => {
      const item = db.items.find((i) => i.id === id);
      if (!item) return null;
      return { itemId: item.id, title: item.title, isbn: item.isbn, location: item.location, pickStatus: 'pending', note: '' };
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
    return out(order);
  }

  if (method === 'GET' && (m = path.match(/^\/api\/orders\/(\d+)$/))) {
    return out(findOrder(m[1]));
  }

  if (method === 'GET' && path === '/api/staff/orders') {
    return out(db.orders.filter((o) => o.status !== 'ready' && o.status !== 'canceled'));
  }

  if (method === 'GET' && (m = path.match(/^\/api\/staff\/orders\/(\d+)$/))) {
    return out(findOrder(m[1]));
  }

  if (method === 'POST' && (m = path.match(/^\/api\/staff\/orders\/(\d+)\/items\/(\d+)\/found$/))) {
    const order = findOrder(m[1]);
    const orderItem = findOrderItem(order, m[2]);
    orderItem.pickStatus = 'picked';
    orderItem.note = '';
    const dbItem = db.items.find((i) => i.id === orderItem.itemId);
    if (dbItem && dbItem.stockQty > 0) dbItem.stockQty -= 1;
    recomputeOrderStatus(order);
    saveDB(db);
    return out(order);
  }

  if (method === 'POST' && (m = path.match(/^\/api\/staff\/orders\/(\d+)\/items\/(\d+)\/unresolved$/))) {
    const order = findOrder(m[1]);
    const orderItem = findOrderItem(order, m[2]);
    orderItem.pickStatus = 'unresolved';
    orderItem.note = body.note || 'Item not found on shelf';
    // Remember the escalation permanently, for the Performance page.
    orderItem.escalated = true;
    order.escalated = true;
    recomputeOrderStatus(order);
    saveDB(db);
    return out(order);
  }

  if (method === 'GET' && path === '/api/supervisor/exceptions') {
    const exceptions = [];
    db.orders.forEach((order) => {
      order.items.forEach((item) => {
        if (item.pickStatus === 'unresolved') {
          exceptions.push(Object.assign({ orderId: order.id, studentName: order.studentName }, item));
        }
      });
    });
    return out(exceptions);
  }

  if (method === 'POST' && (m = path.match(/^\/api\/supervisor\/orders\/(\d+)\/items\/(\d+)\/resolve$/))) {
    const order = findOrder(m[1]);
    const orderItem = findOrderItem(order, m[2]);
    if (body.available) {
      orderItem.pickStatus = 'pending';
      orderItem.location = body.location || orderItem.location;
      orderItem.note = 'Supervisor confirmed in stock, resume picking';
    } else {
      orderItem.pickStatus = 'canceled';
      orderItem.note = 'Supervisor confirmed out of stock, item canceled';
    }
    recomputeOrderStatus(order);
    saveDB(db);
    return out(order);
  }

  if (method === 'POST' && (m = path.match(/^\/api\/staff\/orders\/(\d+)\/complete$/))) {
    const order = findOrder(m[1]);
    if (order.items.some((i) => i.pickStatus === 'unresolved' || i.pickStatus === 'pending')) {
      throw apiError('Order is not ready to complete yet');
    }
    order.status = 'ready';
    order.completedAt = new Date().toISOString();
    saveDB(db);
    return out(order);
  }

  if (method === 'GET' && path === '/api/metrics') {
    return computeMetrics(db);
  }

  throw apiError('Not found');
}

// ---------- Performance metrics (Step 3 targets, Step 6 evidence) ----------

function itemWasEscalated(item) {
  // Older orders were saved before the "escalated" flag existed, so also
  // look for the supervisor's note or a still-open exception.
  return !!item.escalated || item.pickStatus === 'unresolved' || /^Supervisor confirmed/.test(item.note || '');
}

function computeMetrics(db) {
  const orders = db.orders;
  const rows = orders.map((o) => {
    const escalatedItems = o.items.filter(itemWasEscalated).length;
    const minutes = o.completedAt
      ? (new Date(o.completedAt) - new Date(o.createdAt)) / 60000
      : null;
    return {
      id: o.id,
      studentName: o.studentName,
      status: o.status,
      createdAt: o.createdAt,
      completedAt: o.completedAt,
      minutes,
      itemCount: o.items.length,
      escalatedItems,
      canceledItems: o.items.filter((i) => i.pickStatus === 'canceled').length,
      escalated: escalatedItems > 0
    };
  });

  const completed = rows.filter((r) => r.minutes != null);
  const times = completed.map((r) => r.minutes).sort((a, b) => a - b);
  const avg = times.length ? times.reduce((s, t) => s + t, 0) / times.length : null;
  const median = times.length
    ? (times.length % 2 ? times[(times.length - 1) / 2] : (times[times.length / 2 - 1] + times[times.length / 2]) / 2)
    : null;

  const totalItems = rows.reduce((s, r) => s + r.itemCount, 0);
  const escalatedItems = rows.reduce((s, r) => s + r.escalatedItems, 0);
  const escalatedOrders = rows.filter((r) => r.escalated).length;

  return {
    totalOrders: rows.length,
    completedOrders: completed.length,
    avgMinutes: avg,
    medianMinutes: median,
    minMinutes: times.length ? times[0] : null,
    maxMinutes: times.length ? times[times.length - 1] : null,
    escalatedOrders,
    orderEscalationRate: rows.length ? escalatedOrders / rows.length : null,
    totalItems,
    escalatedItems,
    itemEscalationRate: totalItems ? escalatedItems / totalItems : null,
    canceledItems: rows.reduce((s, r) => s + r.canceledItems, 0),
    rows
  };
}

// ---------- Nav ----------

function renderNav(active) {
  const loggedIn = isLoggedIn();
  const links = [{ href: 'index.html', label: 'Home' }];
  if (loggedIn) {
    links.push({ href: 'staff.html', label: 'Staff Pick List' });
    links.push({ href: 'supervisor.html', label: 'Supervisor' });
    links.push({ href: 'metrics.html', label: 'Performance' });
  } else {
    links.push({ href: 'staff-login.html', label: 'Staff Login' });
  }

  const nav = document.createElement('nav');
  const brand = document.createElement('div');
  brand.className = 'brand';
  brand.innerHTML = '<span class="dot"></span> UTEP Bookstore Fulfillment';
  nav.appendChild(brand);

  links.forEach((l) => {
    const a = document.createElement('a');
    a.href = l.href;
    a.textContent = l.label;
    if (l.href === active) a.className = 'active';
    nav.appendChild(a);
  });

  if (loggedIn) {
    const out = document.createElement('a');
    out.href = '#';
    out.textContent = 'Log out';
    out.className = 'logout-link';
    out.addEventListener('click', (e) => { e.preventDefault(); logout(); });
    nav.appendChild(out);
  }

  document.body.insertBefore(nav, document.body.firstChild);
}

function pillClass(status) {
  return 'pill ' + status;
}
