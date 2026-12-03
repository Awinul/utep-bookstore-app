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

async function login(username, password) {
  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error((data && data.error) || 'Login failed');
  }
  setAuthToken(data.token);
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

// ---------- API helper ----------

async function api(path, options) {
  const headers = Object.assign({ 'Content-Type': 'application/json' }, (options && options.headers) || {});
  const token = getAuthToken();
  if (token) headers['X-Auth-Token'] = token;

  const res = await fetch(path, Object.assign({}, options, { headers }));
  let data = null;
  try { data = await res.json(); } catch (e) { /* no body */ }

  if (res.status === 401) {
    // Session expired (e.g. the server restarted) or never logged in.
    clearAuthToken();
    if (path.indexOf('/api/staff') === 0 || path.indexOf('/api/supervisor') === 0) {
      location.href = 'staff-login.html';
    }
    throw new Error('Please log in again.');
  }
  if (!res.ok) {
    throw new Error((data && data.error) || ('Request failed: ' + res.status));
  }
  return data;
}

// ---------- Nav ----------

function renderNav(active) {
  const loggedIn = isLoggedIn();
  const links = [{ href: 'index.html', label: 'Home' }];
  if (loggedIn) {
    links.push({ href: 'staff.html', label: 'Staff Pick List' });
    links.push({ href: 'supervisor.html', label: 'Supervisor' });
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
