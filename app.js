let globalMenuDatabase = [];
let globalActiveCart = [];
let activeUserSession = null;
let selectedStaffRecord = null;
let globalTables = [];
let activeDiscount = { type: 'none', value: 0 };

// ================= MOCK BACKEND (localStorage-based demo data layer) =================
// Everything below simulates the real Servemint API so every screen works with
// zero server — same function names/shapes the UI already expects.

const DEMO_USER = { username: 'admin', password: 'admin123', empCode: 'EMP0001', role: 'Admin' };

function demoTodayISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function demoDaysOffset(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function inr(n) { return '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function countUp(el, to, fmt) {
  if (!el) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { el.innerText = fmt(to); return; }
  var t0 = null; var from = 0;
  function step(t) { if (!t0) t0 = t; var p = Math.min(1, (t - t0) / 900); var e = 1 - Math.pow(1 - p, 3); el.innerText = fmt(from + (to - from) * e); if (p < 1) requestAnimationFrame(step); }
  requestAnimationFrame(step);
}
function loadDB(key, fallback) { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
function saveDB(key, val) { localStorage.setItem(key, JSON.stringify(val)); }

// Codes are never reused, even after a delete: a new dish must not inherit an old dish's code.
function codeNumber(code) { return parseInt(String(code || '').replace(/^\D+/, ''), 10) || 0; }
function nextCode(prefix, existingCodes, width) {
  const seq = loadDB('servemint_seq', {});
  const n = Math.max(seq[prefix] || 0, existingCodes.reduce(function (m, c) { return Math.max(m, codeNumber(c)); }, 0)) + 1;
  seq[prefix] = n;
  saveDB('servemint_seq', seq);
  return prefix + String(n).padStart(width, '0');
}

function retireCode(prefix, code) {
  const seq = loadDB('servemint_seq', {});
  seq[prefix] = Math.max(seq[prefix] || 0, codeNumber(code));
  saveDB('servemint_seq', seq);
}

// Staff passwords are kept only as a salted hash, never as readable text.
function toHex(bytes) { return Array.from(new Uint8Array(bytes)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }
async function hashPassword(password, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return toHex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 210000 }, key, 256));
}
function publicStaff(e) { const c = Object.assign({}, e); delete c.passHash; delete c.passSalt; return c; }

// ---- Bookings and tables
const BOOKING_HOURS = 2;
function bookingTime(r) { return new Date(r.date + 'T' + r.time).getTime(); }
function bookingClash(list, tableId, date, time) {
  const at = bookingTime({ date: date, time: time });
  return list.find(function (r) {
    return r.tableId === tableId && r.status !== 'Cancelled' && Math.abs(bookingTime(r) - at) < BOOKING_HOURS * 3600000;
  });
}
function bookedLaterToday(tableId) {
  return loadDB('servemint_reservations', []).some(function (r) {
    return r.tableId === tableId && r.status === 'Confirmed' && r.date === demoTodayISO() && bookingTime(r) > Date.now();
  });
}
// Once a day, hold every free table that has a booking still to come today.
function holdTodaysTables() {
  if (localStorage.getItem('servemint_holds_day') === demoTodayISO()) return;
  saveDB('servemint_tables', loadDB('servemint_tables', []).map(function (t) {
    return t.status === 'Free' && bookedLaterToday(t.id) ? Object.assign({}, t, { status: 'Reserved' }) : t;
  }));
  localStorage.setItem('servemint_holds_day', demoTodayISO());
}

function mkSeedOrder(invoice, date, customer, mobile, email, method, cashier, items, discountVal, discountType) {
  const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  let discountAmount = 0;
  if (discountType === 'percent') discountAmount = subtotal * (discountVal / 100);
  else if (discountType === 'flat') discountAmount = discountVal;
  const discounted = subtotal - discountAmount;
  const tax = discounted * 0.05;
  const amount = parseFloat((discounted + tax).toFixed(2));
  return { invoice: invoice, date: date, customer: customer, customerMobile: mobile, customerEmail: email, amount: amount, discountAmount: parseFloat(discountAmount.toFixed(2)), method: method, cashier: cashier, items: items };
}

function seedMockDataIfEmpty() {
  if (localStorage.getItem('servemint_menu') !== null) return;

  const menu = [
    { id: 'MI0001', name: 'Paneer Tikka', category: 'Starters', fullPrice: 220, halfPrice: 130, status: 'Available', imgUrl: '' },
    { id: 'MI0002', name: 'Chicken 65', category: 'Starters', fullPrice: 260, halfPrice: 150, status: 'Available', imgUrl: '' },
    { id: 'MI0003', name: 'Butter Chicken', category: 'Main Course', fullPrice: 320, halfPrice: 190, status: 'Available', imgUrl: '' },
    { id: 'MI0004', name: 'Paneer Butter Masala', category: 'Main Course', fullPrice: 280, halfPrice: 160, status: 'Available', imgUrl: '' },
    { id: 'MI0005', name: 'Dal Makhani', category: 'Main Course', fullPrice: 210, halfPrice: 130, status: 'Available', imgUrl: '' },
    { id: 'MI0006', name: 'Tandoori Roti', category: 'Breads', fullPrice: 25, halfPrice: 0, status: 'Available', imgUrl: '' },
    { id: 'MI0007', name: 'Garlic Naan', category: 'Breads', fullPrice: 45, halfPrice: 0, status: 'Available', imgUrl: '' },
    { id: 'MI0008', name: 'Chicken Biryani', category: 'Rice & Biryani', fullPrice: 300, halfPrice: 180, status: 'Available', imgUrl: '' },
    { id: 'MI0009', name: 'Veg Biryani', category: 'Rice & Biryani', fullPrice: 220, halfPrice: 140, status: 'Available', imgUrl: '' },
    { id: 'MI0010', name: 'Gulab Jamun', category: 'Desserts', fullPrice: 90, halfPrice: 0, status: 'Available', imgUrl: '' },
    { id: 'MI0011', name: 'Masala Chai', category: 'Beverages', fullPrice: 30, halfPrice: 0, status: 'Available', imgUrl: '' },
    { id: 'MI0012', name: 'Fresh Lime Soda', category: 'Beverages', fullPrice: 60, halfPrice: 0, status: 'Available', imgUrl: '' },
  ];
  saveDB('servemint_menu', menu);
  function item(name) { return menu.find(function (m) { return m.name === name; }); }

  saveDB('servemint_tables', [
    { id: 'T01', number: 1, name: 'Table 1', capacity: 2, status: 'Free' },
    { id: 'T02', number: 2, name: 'Table 2', capacity: 2, status: 'Occupied' },
    { id: 'T03', number: 3, name: 'Table 3', capacity: 4, status: 'Free' },
    { id: 'T04', number: 4, name: 'Table 4', capacity: 4, status: 'Free' },
    { id: 'T05', number: 5, name: 'Table 5', capacity: 4, status: 'Reserved' },
    { id: 'T06', number: 6, name: 'Table 6', capacity: 6, status: 'Free' },
    { id: 'T07', number: 7, name: 'Garden A', capacity: 6, status: 'Occupied' },
    { id: 'T08', number: 8, name: 'Garden B', capacity: 2, status: 'Free' },
  ]);

  saveDB('servemint_employees', [
    { code: 'EMP0001', name: 'Administrator', mobile: '9000000001', email: 'admin@servemint.local', aadhar: '', role: 'Admin', status: 'Active', imgUrl: '' },
    { code: 'EMP0002', name: 'Rahul Singh', mobile: '9000000002', email: 'rahul.singh@servemint.local', aadhar: '', role: 'Cashier', status: 'Active', imgUrl: '' },
  ]);

  const orders = [
    mkSeedOrder('INV-1001', demoTodayISO(), 'Walk-In', '', '', 'CASH', 'EMP0001', [
      { name: 'Butter Chicken', portion: 'Full', quantity: 1, unitPrice: item('Butter Chicken').fullPrice },
      { name: 'Garlic Naan', portion: 'Full', quantity: 2, unitPrice: item('Garlic Naan').fullPrice },
    ]),
    mkSeedOrder('INV-1002', demoTodayISO(), 'Ravi Kumar', '9876543210', 'ravi.kumar@example.com', 'UPI', 'EMP0002', [
      { name: 'Chicken Biryani', portion: 'Full', quantity: 2, unitPrice: item('Chicken Biryani').fullPrice },
      { name: 'Masala Chai', portion: 'Full', quantity: 2, unitPrice: item('Masala Chai').fullPrice },
    ], 10, 'percent'),
    mkSeedOrder('INV-1003', demoTodayISO(), 'Anita Verma', '9123456780', '', 'CARD', 'EMP0001', [
      { name: 'Paneer Tikka', portion: 'Full', quantity: 1, unitPrice: item('Paneer Tikka').fullPrice },
      { name: 'Dal Makhani', portion: 'Full', quantity: 1, unitPrice: item('Dal Makhani').fullPrice },
      { name: 'Tandoori Roti', portion: 'Full', quantity: 3, unitPrice: item('Tandoori Roti').fullPrice },
    ]),
    mkSeedOrder('INV-0998', demoDaysOffset(-1), 'Walk-In', '', '', 'CASH', 'EMP0002', [
      { name: 'Veg Biryani', portion: 'Full', quantity: 1, unitPrice: item('Veg Biryani').fullPrice },
      { name: 'Gulab Jamun', portion: 'Full', quantity: 2, unitPrice: item('Gulab Jamun').fullPrice },
    ]),
    mkSeedOrder('INV-0999', demoDaysOffset(-1), 'Sanjay Mehta', '9988776655', '', 'UPI', 'EMP0001', [
      { name: 'Chicken 65', portion: 'Full', quantity: 1, unitPrice: item('Chicken 65').fullPrice },
      { name: 'Fresh Lime Soda', portion: 'Full', quantity: 2, unitPrice: item('Fresh Lime Soda').fullPrice },
    ]),
    mkSeedOrder('INV-0994', demoDaysOffset(-2), 'Priya Nair', '9012345678', '', 'CARD', 'EMP0001', [
      { name: 'Butter Chicken', portion: 'Full', quantity: 2, unitPrice: item('Butter Chicken').fullPrice },
      { name: 'Garlic Naan', portion: 'Full', quantity: 4, unitPrice: item('Garlic Naan').fullPrice },
    ], 50, 'flat'),
    mkSeedOrder('INV-0995', demoDaysOffset(-2), 'Walk-In', '', '', 'CASH', 'EMP0002', [
      { name: 'Paneer Butter Masala', portion: 'Full', quantity: 1, unitPrice: item('Paneer Butter Masala').fullPrice },
      { name: 'Tandoori Roti', portion: 'Full', quantity: 2, unitPrice: item('Tandoori Roti').fullPrice },
    ]),
  ];
  saveDB('servemint_orders', orders);

  saveDB('servemint_inventory', menu.map(function (m, i) {
    const stockLevels = [40, 35, 18, 22, 30, 8, 6, 25, 20, 45, 60, 50];
    const thresholds = [15, 15, 10, 10, 12, 10, 10, 10, 10, 15, 20, 20];
    return { id: m.id, name: m.name, category: m.category, stock: stockLevels[i], threshold: thresholds[i], unit: 'pcs' };
  }));

  saveDB('servemint_reservations', [
    { id: 'RES001', customerName: 'Kavya Reddy', mobile: '9765432109', date: demoDaysOffset(1), time: '19:30', partySize: 4, tableId: 'T04', status: 'Confirmed', notes: 'Window seat if possible' },
    { id: 'RES002', customerName: 'Arjun Rao', mobile: '9654321098', date: demoDaysOffset(2), time: '20:00', partySize: 2, tableId: '', status: 'Confirmed', notes: '' },
    { id: 'RES003', customerName: 'Meera Iyer', mobile: '9543210987', date: demoTodayISO(), time: '21:00', partySize: 6, tableId: 'T06', status: 'Confirmed', notes: 'Birthday celebration' },
  ]);
}

function computeMetrics(orders) {
  const totalSales = orders.reduce(function (s, o) { return s + o.amount; }, 0);
  const totalBills = orders.length;
  const avgOrder = totalBills ? totalSales / totalBills : 0;
  const payments = { CASH: 0, UPI: 0, CARD: 0 };
  orders.forEach(function (o) { payments[o.method] = (payments[o.method] || 0) + o.amount; });
  return { totalSales: totalSales, totalBills: totalBills, avgOrder: avgOrder, payments: payments };
}

async function staffLogin(username, password) {
  const bad = { success: false, message: 'Invalid Username or Password.' };
  const id = String(username).toLowerCase();
  const emp = loadDB('servemint_employees', []).find(function (e) { return e.loginId && e.loginId.toLowerCase() === id; });
  if (!emp || !emp.passHash || await hashPassword(password, emp.passSalt) !== emp.passHash) return bad;
  if (emp.status !== 'Active') return { success: false, message: 'This staff account is not active.' };
  return { success: true, username: emp.name, token: 'demo-' + Date.now(), empCode: emp.code, role: emp.role };
}

async function createStaff(body) {
  const id = String(body.loginId).toLowerCase();
  if (id === DEMO_USER.username || loadDB('servemint_employees', []).some(function (e) { return e.loginId && e.loginId.toLowerCase() === id; })) {
    return { success: false, message: 'That login name is taken. Choose another.' };
  }
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await hashPassword(body.password, salt);
  const emps = loadDB('servemint_employees', []);
  const code = nextCode('EMP', emps.map(function (e) { return e.code; }), 4);
  emps.push({ code: code, name: body.name, mobile: body.mobile, email: body.email, aadhar: body.aadhar, role: body.role, status: body.status, imgUrl: body.imgUrl, loginId: body.loginId, passSalt: salt, passHash: hash });
  saveDB('servemint_employees', emps);
  return { success: true };
}

function mockApiRouter(method, path, body) {
  if (method === 'POST' && path === '/api/auth/login') {
    if (body.username === DEMO_USER.username && body.password === DEMO_USER.password) {
      return { success: true, username: DEMO_USER.username, token: 'demo-' + Date.now(), empCode: DEMO_USER.empCode, role: DEMO_USER.role };
    }
    return staffLogin(body.username, body.password);
  }
  if (method === 'GET' && path === '/api/auth/verify') {
    const token = localStorage.getItem('sessionToken');
    if (!token) return { success: false };
    const code = localStorage.getItem('sessionEmpCode');
    if (code !== DEMO_USER.empCode && !loadDB('servemint_employees', []).some(function (e) { return e.code === code && e.status === 'Active'; })) return { success: false };
    return { success: true, username: localStorage.getItem('sessionUser'), empCode: localStorage.getItem('sessionEmpCode'), role: localStorage.getItem('sessionRole') };
  }

  if (method === 'GET' && path === '/api/dashboard/metrics') {
    return computeMetrics(loadDB('servemint_orders', []).filter(function (o) { return o.date === demoTodayISO(); }));
  }

  if (method === 'GET' && path === '/api/menu') return loadDB('servemint_menu', []);
  if (method === 'POST' && path === '/api/menu') {
    const menu = loadDB('servemint_menu', []);
    if (!(body.fullPrice > 0)) return { success: false, message: 'Full price must be more than ₹0.' };
    if (!(body.halfPrice >= 0) || body.halfPrice > body.fullPrice) return { success: false, message: 'Half price must be between ₹0 and the full price.' };
    const inv = loadDB('servemint_inventory', []);
    const id = nextCode('MI', menu.concat(inv).map(function (r) { return r.id; }), 4);
    menu.push(Object.assign({ id: id }, body));
    saveDB('servemint_menu', menu);
    inv.push({ id: id, name: body.name, category: body.category, stock: 0, threshold: 10, unit: 'pcs' });
    saveDB('servemint_inventory', inv);
    return { success: true };
  }
  let m = path.match(/^\/api\/menu\/(.+)$/);
  if (method === 'DELETE' && m) {
    retireCode('MI', m[1]);
    saveDB('servemint_menu', loadDB('servemint_menu', []).filter(function (row) { return row.id !== m[1]; }));
    saveDB('servemint_inventory', loadDB('servemint_inventory', []).filter(function (row) { return row.id !== m[1]; }));
    return { success: true };
  }

  if (method === 'GET' && path === '/api/orders') {
    return loadDB('servemint_orders', []).slice().sort(function (a, b) { return codeNumber(b.invoice) - codeNumber(a.invoice); });
  }
  if (method === 'POST' && path === '/api/orders') {
    const orders = loadDB('servemint_orders', []);
    const invoiceNumber = nextCode('INV-', orders.map(function (o) { return o.invoice; }), 4);
    const order = {
      invoice: invoiceNumber, date: demoTodayISO(), customer: body.customerName || 'Walk-In Customer',
      customerMobile: body.customerMobile, customerEmail: body.customerEmail,
      amount: body.totalAmount, discountAmount: body.discountAmount, method: body.paymentMethod,
      cashier: localStorage.getItem('sessionEmpCode') || 'EMP0001', items: body.items
    };
    orders.push(order);
    saveDB('servemint_orders', orders);
    // A sale uses up stock (a half portion counts as half).
    const stock = loadDB('servemint_inventory', []);
    (body.items || []).forEach(function (i) {
      const row = stock.find(function (r) { return r.id === i.id; });
      if (row) row.stock = Math.max(0, row.stock - i.quantity * (i.portion === 'Half' ? 0.5 : 1));
    });
    saveDB('servemint_inventory', stock);
    // The bill is settled, so the table is free again, unless it is booked for later today.
    if (body.tableId) {
      const tables = loadDB('servemint_tables', []);
      const t = tables.find(function (row) { return row.id === body.tableId; });
      if (t) t.status = bookedLaterToday(t.id) ? 'Reserved' : 'Free';
      saveDB('servemint_tables', tables);
    }
    return { success: true, invoiceNumber: invoiceNumber, gstin: '27SRVMT0001Z1', date: order.date, totalAmount: body.totalAmount };
  }

  if (method === 'GET' && path === '/api/tables') return loadDB('servemint_tables', []);
  if (method === 'POST' && path === '/api/tables') {
    const tables = loadDB('servemint_tables', []);
    const num = tables.length + 1;
    tables.push({ id: 'T' + String(num).padStart(2, '0') + '-' + Date.now().toString().slice(-4), number: num, name: body.name, capacity: body.capacity, status: 'Free' });
    saveDB('servemint_tables', tables);
    return { success: true };
  }
  m = path.match(/^\/api\/tables\/(.+)\/status$/);
  if (method === 'PATCH' && m) {
    const tables = loadDB('servemint_tables', []);
    const t = tables.find(function (row) { return row.id === m[1]; });
    if (t) t.status = body.status;
    saveDB('servemint_tables', tables);
    return { success: true };
  }

  if (method === 'GET' && path === '/api/reservations') {
    return loadDB('servemint_reservations', []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  }
  if (method === 'POST' && path === '/api/reservations') {
    const list = loadDB('servemint_reservations', []);
    if (!(bookingTime(body) > Date.now())) return { success: false, message: 'Choose a date and time that is still to come.' };
    const clash = body.tableId && bookingClash(list, body.tableId, body.date, body.time);
    if (clash) return { success: false, message: 'That table is already booked for ' + clash.customerName + ' at ' + clash.time + '. Bookings need ' + BOOKING_HOURS + ' hours between them.' };
    list.push(Object.assign({ id: nextCode('RES', list.map(function (r) { return r.id; }), 3) }, body));
    saveDB('servemint_reservations', list);
    if (body.tableId && body.date === demoTodayISO()) {
      const tables = loadDB('servemint_tables', []);
      const t = tables.find(function (row) { return row.id === body.tableId; });
      if (t && t.status === 'Free') t.status = 'Reserved';
      saveDB('servemint_tables', tables);
    }
    return { success: true };
  }

  if (method === 'GET' && path === '/api/reports/daily') {
    const todays = loadDB('servemint_orders', []).filter(function (o) { return o.date === demoTodayISO(); });
    const metrics = computeMetrics(todays);
    const itemMap = {};
    todays.forEach(function (o) {
      (o.items || []).forEach(function (i) {
        if (!itemMap[i.name]) itemMap[i.name] = { name: i.name, qty: 0, revenue: 0 };
        itemMap[i.name].qty += i.quantity;
        itemMap[i.name].revenue += i.quantity * i.unitPrice;
      });
    });
    const topItems = Object.values(itemMap).sort(function (a, b) { return b.revenue - a.revenue; }).slice(0, 5);
    const totalDiscount = todays.reduce(function (s, o) { return s + (o.discountAmount || 0); }, 0);
    return { date: demoTodayISO(), totalSales: metrics.totalSales, totalOrders: metrics.totalBills, avgOrder: metrics.avgOrder, payments: metrics.payments, totalDiscount: totalDiscount, topItems: topItems };
  }
  if (method === 'POST' && path === '/api/reports/daily/email') {
    return { success: true };
  }

  if (method === 'GET' && path === '/api/inventory') return loadDB('servemint_inventory', []);
  m = path.match(/^\/api\/inventory\/(.+)$/);
  if (method === 'PATCH' && m) {
    const inv = loadDB('servemint_inventory', []);
    const row = inv.find(function (r) { return r.id === m[1]; });
    if (!row) return { success: false, message: 'Item not found in inventory.' };
    if (body.op === 'add') row.stock += body.qty;
    else if (body.op === 'subtract') row.stock = Math.max(0, row.stock - body.qty);
    else row.stock = body.qty;
    saveDB('servemint_inventory', inv);
    return { success: true };
  }

  if (method === 'GET' && path === '/api/employees') return loadDB('servemint_employees', []).map(publicStaff);
  if (method === 'POST' && path === '/api/employees') {
    return createStaff(body);
  }
  m = path.match(/^\/api\/employees\/([^\/]+)\/performance$/);
  if (method === 'GET' && m) {
    const empOrders = loadDB('servemint_orders', []).filter(function (o) { return o.cashier === m[1]; });
    const totalSales = empOrders.reduce(function (s, o) { return s + o.amount; }, 0);
    return { totalSales: totalSales, totalOrders: empOrders.length, peakHour: empOrders.length ? '7:00 PM – 9:00 PM' : 'No data yet' };
  }
  m = path.match(/^\/api\/employees\/([^\/]+)$/);
  if (method === 'DELETE' && m) {
    retireCode('EMP', m[1]);
    saveDB('servemint_employees', loadDB('servemint_employees', []).filter(function (e) { return e.code !== m[1]; }));
    return { success: true };
  }

  if (method === 'GET' && path === '/api/customers') {
    const orders = loadDB('servemint_orders', []);
    const seen = {};
    const list = [];
    orders.forEach(function (o) {
      if (!o.customerMobile || seen[o.customerMobile]) return;
      seen[o.customerMobile] = true;
      list.push({ id: 'CUST' + String(list.length + 1).padStart(3, '0'), name: o.customer, mobile: o.customerMobile, email: o.customerEmail || '—', dob: '—' });
    });
    return list;
  }

  return { success: false, message: 'Not found (demo).' };
}

// ─── API HELPER (simulated network call over the mock backend above) ──────
async function apiCall(method, path, body) {
  await new Promise(function (resolve) { setTimeout(resolve, 120 + Math.random() * 150); });
  return mockApiRouter(method, path, body);
}

// ─── INIT ─────────────────────────────────────────────────
window.onload = function() {
  seedMockDataIfEmpty();
  holdTodaysTables();
  initClockEngine();
  evaluateStoredSession();
};

function initClockEngine() {
  setInterval(() => {
    const el = document.getElementById('elegantClock');
    if (el) el.innerText = "⏱️ " + new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true });
  }, 1000);
}

// ─── TOAST ────────────────────────────────────────────────
function showToast(message, type) {
  type = type || "info";
  var colors = { success: "#10b981", error: "#ef5b4c", info: "#17201b", warning: "#e0a816" };
  document.querySelectorAll('.sm-toast').forEach(function (t) { t.remove(); });
  var toast = document.createElement('div');
  toast.className = 'sm-toast';
  toast.setAttribute('role', 'status');
  toast.style.setProperty('--tc', colors[type] || colors.info);
  toast.innerHTML = '<span class="dot"></span><span></span>';
  toast.lastChild.textContent = message;
  document.body.appendChild(toast);
  setTimeout(function () { toast.classList.add('out'); setTimeout(function () { toast.remove(); }, 420); }, 3000);
}

function handleLoginKeyPress(event) {
  if (event.key === 'Enter') { event.preventDefault(); executeAuthentication(); }
}

function executeAuthentication() {
  var u = document.getElementById('userInput').value.trim();
  var p = document.getElementById('passwordInput').value.trim();
  if (!u || !p) { showToast("Please enter username and password.", "error"); return; }
  var btn = document.getElementById('loginBtn');
  btn.disabled = true; btn.innerText = "Clocking in…";
  apiCall('POST', '/api/auth/login', { username: u, password: p })
    .then(function(response) {
      btn.disabled = false; btn.innerText = "Open the till →";
      if (response.success) {
        showToast("Welcome, " + response.username + "!", "success");
        activeUserSession = response;
        localStorage.setItem('sessionToken', response.token);
        localStorage.setItem('sessionUser', response.username);
        localStorage.setItem('sessionEmpCode', response.empCode);
        localStorage.setItem('sessionRole', response.role);
        establishAppState(response);
        navigateView('home');
      } else {
        var errEl = document.getElementById('authErrorMsg');
        errEl.innerText = response.message || "Invalid Username or Password.";
        errEl.classList.remove('hidden');
        showToast(response.message || "Login failed.", "error");
      }
    })
    .catch(function(error) {
      btn.disabled = false; btn.innerText = "Open the till →";
      showToast("Connection error: " + error.message, "error");
    });
}

function evaluateStoredSession() {
  if (localStorage.getItem('posDarkTheme') === 'ENABLED') toggleDarkTheme();
  var savedToken = localStorage.getItem('sessionToken');
  var savedView = localStorage.getItem('sessionActiveView') || 'home';
  if (savedToken) {
    apiCall('GET', '/api/auth/verify').then(function(res) {
      if (res && res.success) { establishAppState(res); navigateView(savedView); }
      else clearSessionData();
    }).catch(function() { clearSessionData(); });
  }
}

function establishAppState(userObj) {
  activeUserSession = userObj;
  document.getElementById('authGate').classList.add('hidden');
  document.getElementById('appContainer').classList.remove('hidden');
  applyRoleVisibility(userObj.role);
  document.getElementById('headerUserName').innerText = userObj.username;
  document.getElementById('headerUserRole').innerText = userObj.role;
  syncDashboardMetrics();
  syncMenuCatalog();
  syncLedgerRegistry();
  syncCrmDatabase();
  syncStaffRoster();
  syncTableGrid();
  syncReservations();
}

function clearSessionData() {
  ['sessionUser','sessionEmpCode','sessionRole','sessionActiveView','sessionToken'].forEach(function(k) { localStorage.removeItem(k); });
  window.location.reload();
}

// ─── ROLE-BASED ACCESS ────────────────────────────────────
function applyRoleVisibility(role) {
  var adminOnly = ['nav-menu','nav-staff','nav-reports'];
  if (role !== 'Admin') {
    adminOnly.forEach(function(id) { var el = document.getElementById(id); if (el) el.style.display = 'none'; });
  }
}

// ─── NAVIGATION ───────────────────────────────────────────
function navigateView(viewId) {
  var adminViews = ['menu','staff','reports'];
  if (adminViews.indexOf(viewId) !== -1 && activeUserSession && activeUserSession.role !== 'Admin') {
    showToast("Access restricted. Admin only.", "error"); return;
  }
  localStorage.setItem('sessionActiveView', viewId);
  document.querySelectorAll('.view-container').forEach(function(el) { el.classList.remove('active'); });
  document.querySelectorAll('#top-navigation-row button').forEach(function(el) {
    el.classList.remove('on'); el.removeAttribute('aria-current');
  });
  var activeTarget = document.getElementById('view-' + viewId);
  if (activeTarget) activeTarget.classList.add('active');
  var activeNav = document.getElementById('nav-' + viewId);
  if (activeNav) { activeNav.classList.add('on'); activeNav.setAttribute('aria-current', 'page'); if (activeNav.scrollIntoView) activeNav.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  if (viewId === 'home') syncDashboardMetrics();
  if (viewId === 'tables') syncTableGrid();
  if (viewId === 'reservations') { syncReservations(); populateResTableDropdown(); }
  if (viewId === 'reports') syncDailyReport();
  if (viewId === 'inventory') syncInventory();
}

// ─── DARK THEME ───────────────────────────────────────────
function toggleDarkTheme() {
  document.body.classList.toggle('dark-theme');
  var isDark = document.body.classList.contains('dark-theme');
  localStorage.setItem('posDarkTheme', isDark ? 'ENABLED' : 'DISABLED');
  document.getElementById('themeIcon').className = isDark ? "fas fa-sun text-sm" : "fas fa-moon text-sm";
  var hi = document.getElementById('themeIconHead'); if (hi) hi.className = isDark ? "fas fa-sun text-xs" : "fas fa-moon text-xs";
}

// ─── DASHBOARD ────────────────────────────────────────────
function syncDashboardMetrics() {
  apiCall('GET', '/api/dashboard/metrics').then(function(res) {
    countUp(document.getElementById('dashTotalSales'), res.totalSales, inr);
    countUp(document.getElementById('dashTotalBills'), res.totalBills, function (v) { return String(Math.round(v)); });
    countUp(document.getElementById('dashAvgValue'), res.avgOrder, inr);
    var p = res.payments || {}; var total = (p.CASH || 0) + (p.UPI || 0) + (p.CARD || 0);
    [['Cash', 'CASH'], ['Upi', 'UPI'], ['Card', 'CARD']].forEach(function (k) {
      countUp(document.getElementById('breakdown' + k[0]), p[k[1]] || 0, inr);
      var bar = document.getElementById('bar' + k[0]);
      if (bar) { bar.style.width = '0'; requestAnimationFrame(function () { requestAnimationFrame(function () { bar.style.width = (total ? Math.max(2, (p[k[1]] || 0) / total * 100) : 0) + '%'; }); }); }
    });
    renderDashRail();
  }).catch(function(err) { showToast(err.message, 'error'); });
}

function renderDashRail() {
  var rail = document.getElementById('dashRail');
  if (!rail) return;
  var today = demoTodayISO();
  var orders = loadDB('servemint_orders', []).filter(function (o) { return o.date === today; }).sort(function (a, b) { return codeNumber(b.invoice) - codeNumber(a.invoice); });
  var cnt = document.getElementById('dashRailCount'); if (cnt) cnt.innerText = orders.length;
  if (!orders.length) { rail.innerHTML = '<div class="empty">No bills yet today — ring one up on the POS.</div>'; return; }
  rail.innerHTML = orders.slice(0, 12).map(function (o, i) {
    var items = (o.items || []).slice(0, 3).map(function (it) { return esc(it.quantity + '× ' + it.name); }).join('<br>');
    var more = (o.items || []).length > 3 ? '<br>+' + ((o.items || []).length - 3) + ' more' : '';
    var rot = [-2, 1.5, -1, 2, 0][i % 5];
    return '<div class="slip" style="--r:' + rot + 'deg;animation-delay:' + (i * 0.06) + 's"><span class="paid">' + esc(o.method || 'PAID') + '</span><b>' + esc(o.customer || 'Walk-in') + '</b>' + esc(o.invoice) + '<br>' + items + more + '<div class="amt"><span>TOTAL</span><span>' + inr(o.amount) + '</span></div></div>';
  }).join('');
}

// ─── MENU CATALOG ─────────────────────────────────────────
function syncMenuCatalog() {
  apiCall('GET', '/api/menu').then(function(data) {
    globalMenuDatabase = data;
    renderPosWorkspaceGrid();
    renderAdminMenuTable();
    buildCategoryTabs(data);
  }).catch(function(err) { showToast(err.message, 'error'); });
}

function buildCategoryTabs(items) {
  var tabRow = document.getElementById('posCategoryTabs');
  var cats = ['All'];
  items.forEach(function(i) { if (cats.indexOf(i.category) === -1) cats.push(i.category); });
  tabRow.innerHTML = '';
  cats.forEach(function(cat) {
    tabRow.innerHTML += '<button onclick="renderPosWorkspaceGrid(\'' + esc(cat.replace(/\\/g, '\\\\').replace(/'/g, "\\'")) + '\')" style="background:var(--border-color);color:var(--text-muted);" class="px-3 py-1 text-xs font-bold rounded-lg transition whitespace-nowrap hover:opacity-80">' + esc(cat) + '</button>';
  });
}

function renderPosWorkspaceGrid(filter) {
  filter = filter || 'All';
  var grid = document.getElementById('posMenuGrid');
  if (!grid) return;
  grid.innerHTML = '';
  var items = filter === 'All' ? globalMenuDatabase : globalMenuDatabase.filter(function(i) { return i.category === filter; });
  var available = items.filter(function (i) { return i.status === "Available"; });
  if (!available.length) { grid.innerHTML = '<div class="cart-empty sm:col-span-2 xl:col-span-3">Nothing on the menu in this section yet.</div>'; return; }
  grid.innerHTML = available.map(function(item, idx) {
    var img = item.imgUrl || "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=120&auto=format&fit=crop";
    var jsName = esc(item.name.replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
    var halfBtn = item.halfPrice > 0 ? '<button onclick="addToCart(\'' + esc(item.id) + '\',\'' + jsName + '\',\'Half\',' + Number(item.halfPrice) + ', this)" class="portion half">Half ₹' + esc(item.halfPrice) + '</button>' : '';
    return '<div class="gourmet-panel dish-card" style="animation-delay:' + Math.min(idx * 0.03, 0.4) + 's"><div class="flex items-center gap-3"><img src="' + esc(img) + '" alt="" loading="lazy"><div class="min-w-0"><h4 class="text-xs font-black leading-tight">' + esc(item.name) + '</h4><p class="cat mt-1">' + esc(item.category) + '</p></div></div><div class="flex items-center gap-1.5"><button onclick="addToCart(\'' + esc(item.id) + '\',\'' + jsName + '\',\'Full\',' + Number(item.fullPrice) + ', this)" class="portion full">Full ₹' + esc(item.fullPrice) + '</button>' + halfBtn + '</div></div>';
  }).join('');
}

// ─── CART ─────────────────────────────────────────────────
var lastAddedKey = null;
function addToCart(id, name, portion, price, btn) {
  var existing = globalActiveCart.find(function(i) { return i.id === id && i.portion === portion; });
  if (existing) { existing.quantity++; } else { globalActiveCart.push({ id: id, name: name, portion: portion, unitPrice: price, quantity: 1 }); }
  lastAddedKey = id + '|' + portion;
  if (btn && btn.closest) { var card = btn.closest('.dish-card'); if (card) { card.classList.remove('bump'); void card.offsetWidth; card.classList.add('bump'); } }
  updateCartDOM();
  showToast(name + ' (' + portion + ') added', "success");
}

function mutateCartQty(id, portion, delta) {
  var match = globalActiveCart.find(function(i) { return i.id === id && i.portion === portion; });
  if (match) {
    match.quantity += delta;
    if (match.quantity <= 0) globalActiveCart = globalActiveCart.filter(function(i) { return !(i.id === id && i.portion === portion); });
  }
  updateCartDOM();
}

function clearCart() {
  globalActiveCart = [];
  activeDiscount = { type: 'none', value: 0 };
  document.getElementById('discountType').value = 'none';
  document.getElementById('discountValue').value = '';
  document.getElementById('discountRow').classList.add('hidden');
  updateCartDOM();
}

function updateCartDOM() {
  var list = document.getElementById('cartRows');
  list.innerHTML = '';
  var subtotal = 0;
  if (!globalActiveCart.length) list.innerHTML = '<div class="cart-empty"><i class="fas fa-receipt mb-1" style="font-size:1.2rem;display:block;opacity:.5"></i>Tap a dish to start the ticket</div>';
  globalActiveCart.forEach(function(item) {
    var lineTotal = item.quantity * item.unitPrice;
    subtotal += lineTotal;
    var fresh = (item.id + '|' + item.portion) === lastAddedKey ? ' fresh' : '';
    var jid = esc(String(item.id).replace(/'/g, "\\'")); var jp = esc(item.portion);
    list.innerHTML += '<div class="cart-line' + fresh + '"><div class="flex-1 min-w-0 pr-2"><p class="font-bold truncate">' + esc(item.name) + '</p><p class="text-[10px]" style="color:var(--text-muted)">' + jp + ' @ ' + inr(item.unitPrice) + '</p></div><div class="flex items-center gap-2"><div class="qty"><button aria-label="Decrease" onclick="mutateCartQty(\'' + jid + '\',\'' + jp + '\',-1)">−</button><span class="px-1 font-mono text-[11px] font-bold">' + item.quantity + '</span><button aria-label="Increase" onclick="mutateCartQty(\'' + jid + '\',\'' + jp + '\',1)">+</button></div><span class="font-bold min-w-[58px] text-right">' + inr(lineTotal) + '</span></div></div>';
  });
  var discountAmount = 0;
  if (activeDiscount.type === 'percent') discountAmount = subtotal * (activeDiscount.value / 100);
  else if (activeDiscount.type === 'flat') discountAmount = Math.min(activeDiscount.value, subtotal);
  var discounted = subtotal - discountAmount;
  var tax = discounted * 0.05;
  var payable = discounted + tax;
  document.getElementById('lblSubtotal').innerText = '₹' + subtotal.toFixed(2);
  document.getElementById('lblDiscount').innerText = discountAmount > 0 ? '-₹' + discountAmount.toFixed(2) : '₹0.00';
  document.getElementById('lblTax').innerText = '₹' + tax.toFixed(2);
  var tl = document.getElementById('lblTotal');
  var newTotal = '₹' + payable.toFixed(2);
  if (tl.innerText !== newTotal) { tl.classList.remove('total-pop'); void tl.offsetWidth; tl.classList.add('total-pop'); }
  tl.innerText = newTotal;
  lastAddedKey = null;
}

// ─── DISCOUNT ─────────────────────────────────────────────
function applyDiscount() {
  var type = document.getElementById('discountType').value;
  var val = parseFloat(document.getElementById('discountValue').value) || 0;
  if (type === 'none') { activeDiscount = { type: 'none', value: 0 }; }
  else if (type === 'percent' && val > 0 && val <= 100) { activeDiscount = { type: 'percent', value: val }; showToast(val + '% discount applied', "success"); }
  else if (type === 'flat' && val > 0) { activeDiscount = { type: 'flat', value: val }; showToast('₹' + val + ' flat discount applied', "success"); }
  else { showToast("Invalid discount value.", "error"); return; }
  updateCartDOM();
}

function toggleDiscountRow() {
  var sel = document.getElementById('discountType').value;
  document.getElementById('discountRow').classList.toggle('hidden', sel === 'none');
  if (sel === 'none') { activeDiscount = { type: 'none', value: 0 }; updateCartDOM(); }
}

// ─── CHECKOUT ─────────────────────────────────────────────
function commitActiveOrder() {
  if (globalActiveCart.length === 0) { showToast("Cart is empty.", "error"); return; }
  var tableId = document.getElementById('cartTableSelect') ? document.getElementById('cartTableSelect').value : '';
  var subtotal = globalActiveCart.reduce(function(s, i) { return s + i.quantity * i.unitPrice; }, 0);
  var discountAmount = 0;
  if (activeDiscount.type === 'percent') discountAmount = subtotal * (activeDiscount.value / 100);
  else if (activeDiscount.type === 'flat') discountAmount = Math.min(activeDiscount.value, subtotal);
  var discounted = subtotal - discountAmount;
  var tax = discounted * 0.05;
  var totalAmount = parseFloat((discounted + tax).toFixed(2));

  var paymentMethod = document.getElementById('cartPaymentMethod').value;
  var orderPayload = {
    customerName: document.getElementById('cartCustName').value.trim(),
    customerMobile: document.getElementById('cartCustMobile').value.trim(),
    customerEmail: document.getElementById('cartCustEmail').value.trim(),
    customerDob: document.getElementById('cartCustDob').value.trim(),
    items: globalActiveCart,
    totalAmount: totalAmount,
    discountAmount: parseFloat(discountAmount.toFixed(2)),
    paymentMethod: paymentMethod,
    tableId: tableId
  };

  if (paymentMethod === 'CASH') {
    finalizeCheckout(orderPayload, tableId);
  } else {
    openPaymentGateway(orderPayload, tableId);
  }
}

function finalizeCheckout(orderPayload, tableId) {
  var btn = document.getElementById('checkoutBtn');
  btn.disabled = true; btn.innerText = "Processing...";

  apiCall('POST', '/api/orders', orderPayload).then(function(res) {
    btn.disabled = false; btn.innerText = "Checkout";
    if (res.success) {
      printKOT(orderPayload.items, res.invoiceNumber, tableId);
      showReceipt(res, orderPayload);
      if (tableId) syncTableGrid();
      clearCart();
      syncLedgerRegistry(); syncCrmDatabase(); syncDashboardMetrics();
    } else { showToast("Checkout failed: " + res.error, "error"); }
  }).catch(function(err) {
    btn.disabled = false; btn.innerText = "Checkout";
    showToast("Checkout failed: " + err.message, "error");
  });
}

// ─── PAYMENT GATEWAY ──────────────────────────────────────
function openPaymentGateway(orderPayload, tableId) {
  var method = orderPayload.paymentMethod;
  var amountLabel = '₹' + orderPayload.totalAmount.toFixed(2);
  var bodyHtml;

  // This is a simulation with fixed sample details, so nobody can type in a real card or UPI ID.
  var demoNote = '<p class="text-[11px] font-bold text-center rounded-lg px-3 py-2 mb-3" style="background:#fef3c7;color:#78350f;">Demo payment. Sample details only, and no money is taken.</p>';
  if (method === 'CARD') {
    bodyHtml = demoNote +
      '<div class="text-center mb-4">' +
        '<div class="w-11 h-11 brand-mark rounded-xl flex items-center justify-center text-white text-lg mx-auto mb-2"><i class="fas fa-credit-card"></i></div>' +
        '<h3 class="text-sm font-black">Card Payment</h3>' +
        '<p class="text-xs mt-0.5" style="color:var(--text-muted);">Amount due <b>' + amountLabel + '</b></p>' +
      '</div>' +
      '<div class="space-y-2.5">' +
        '<div class="relative">' +
          '<label class="block text-[10px] font-bold uppercase tracking-wider mb-1">Card Number</label>' +
          '<input type="text" id="pgCardNumber" readonly autocomplete="off" value="4111 1111 1111 1111" class="gourmet-input w-full px-3 py-2 pr-16 text-xs rounded-lg outline-none">' +
        '</div>' +
        '<div><label class="block text-[10px] font-bold uppercase tracking-wider mb-1">Cardholder Name</label><input type="text" id="pgCardName" readonly autocomplete="off" value="Demo Customer" class="gourmet-input w-full px-3 py-2 text-xs rounded-lg outline-none"></div>' +
        '<div class="grid grid-cols-2 gap-2">' +
          '<div><label class="block text-[10px] font-bold uppercase tracking-wider mb-1">Expiry</label><input type="text" id="pgCardExpiry" readonly autocomplete="off" value="12/30" class="gourmet-input w-full px-3 py-2 text-xs rounded-lg outline-none"></div>' +
          '<div><label class="block text-[10px] font-bold uppercase tracking-wider mb-1">CVV</label><input type="text" id="pgCardCvv" readonly autocomplete="off" value="123" class="gourmet-input w-full px-3 py-2 text-xs rounded-lg outline-none"></div>' +
        '</div>' +
      '</div>';
  } else {
    bodyHtml = demoNote +
      '<div class="text-center mb-4">' +
        '<div class="w-11 h-11 brand-mark rounded-xl flex items-center justify-center text-white text-lg mx-auto mb-2"><i class="fas fa-mobile-alt"></i></div>' +
        '<h3 class="text-sm font-black">UPI Payment</h3>' +
        '<p class="text-xs mt-0.5" style="color:var(--text-muted);">Amount due <b>' + amountLabel + '</b></p>' +
      '</div>' +
      '<div class="space-y-2.5">' +
        '<div><label class="block text-[10px] font-bold uppercase tracking-wider mb-1">Customer UPI ID</label><input type="text" id="pgUpiId" readonly autocomplete="off" value="demo@upi" class="gourmet-input w-full px-3 py-2 text-xs rounded-lg outline-none"></div>' +
        '<p class="text-[11px]" style="color:var(--text-muted);">In a real till, a request for ' + amountLabel + ' would go to the customer&rsquo;s UPI app.</p>' +
      '</div>';
  }

  document.getElementById('paymentGatewayBody').innerHTML =
    '<div id="pgFormArea">' + bodyHtml + '</div>' +
    '<div class="grid grid-cols-2 gap-2 mt-5">' +
      '<button id="pgCancelBtn" class="w-full font-bold py-2 rounded-lg text-xs transition" style="background:var(--border-color);color:var(--text-main);border:none;cursor:pointer;">Cancel</button>' +
      '<button id="pgPayBtn" class="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold py-2 rounded-lg text-xs transition shadow">' +
        '<span id="pgPayBtnLabel">' + 'Finish demo payment' + '</span>' +
      '</button>' +
    '</div>' +
    '<p id="pgStatusLine" class="text-center text-[11px] font-bold mt-2.5" style="color:var(--text-muted);"></p>';

  document.getElementById('paymentGatewayModal').style.display = 'flex';
  document.getElementById('pgCancelBtn').addEventListener('click', closePaymentGateway);

  document.getElementById('pgPayBtn').addEventListener('click', function() {
    runPaymentProcessing(orderPayload, tableId, method);
  });
}

function runPaymentProcessing(orderPayload, tableId, method) {
  document.getElementById('pgPayBtn').disabled = true;
  document.getElementById('pgCancelBtn').disabled = true;
  document.getElementById('pgPayBtnLabel').innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';
  document.getElementById('pgStatusLine').innerText = method === 'CARD' ? 'Simulating the card payment…' : 'Simulating the UPI approval…';

  setTimeout(function() {
    closePaymentGateway();
    finalizeCheckout(orderPayload, tableId);
  }, method === 'CARD' ? 1400 : 2000);
}

function closePaymentGateway() {
  document.getElementById('paymentGatewayModal').style.display = 'none';
}

function showReceipt(res, orderPayload) {
  document.getElementById('recGstinLabel').innerText = 'GSTIN: ' + res.gstin;
  document.getElementById('recTimeLabel').innerText = 'Date: ' + res.date + ' ' + new Date().toLocaleTimeString('en-IN');
  document.getElementById('recInvoiceNum').innerText = res.invoiceNumber;
  document.getElementById('recCashierNum').innerText = activeUserSession ? activeUserSession.empCode : '';
  document.getElementById('recClientName').innerText = orderPayload.customerName || "Walk-In Customer";
  var itemsHtml = ''; var grossSum = 0;
  orderPayload.items.forEach(function(i) {
    var lineSum = i.quantity * i.unitPrice; grossSum += lineSum;
    itemsHtml += '<tr class="border-b border-slate-100"><td class="py-1">' + esc(i.name) + ' (' + esc(i.portion) + ')</td><td class="text-center py-1">' + i.quantity + '</td><td class="text-right py-1">₹' + lineSum.toFixed(2) + '</td></tr>';
  });
  document.getElementById('recItems').innerHTML = itemsHtml;
  document.getElementById('recSub').innerText = '₹' + grossSum.toFixed(2);
  document.getElementById('recDiscountLine').innerText = orderPayload.discountAmount > 0 ? '-₹' + orderPayload.discountAmount.toFixed(2) : '₹0.00';
  document.getElementById('recTax').innerText = '₹' + ((grossSum - orderPayload.discountAmount) * 0.05).toFixed(2);
  document.getElementById('recTotal').innerText = '₹' + res.totalAmount.toFixed(2);
  document.getElementById('receiptModal').style.display = "flex";
}

// ─── KOT ──────────────────────────────────────────────────
function printKOT(items, invoiceNumber, tableId) {
  var kotWindow = window.open('', '_blank', 'height=500,width=350');
  if (!kotWindow) { showToast('Kitchen ticket popup was blocked by the browser.', 'warning'); return; }
  var rows = items.map(function(i) { return '<tr><td style="padding:4px 0;font-size:13px;font-weight:bold;">' + esc(i.name) + ' (' + esc(i.portion) + ')</td><td style="text-align:right;padding:4px 0;font-size:14px;font-weight:900;">x' + i.quantity + '</td></tr>'; }).join('');
  kotWindow.document.write('<html><head><title>KOT</title><style>body{font-family:monospace;padding:20px;max-width:300px;}hr{border:1px dashed #000;}</style></head><body><div style="text-align:center;"><h2 style="margin:0;font-size:16px;">KITCHEN ORDER TICKET</h2><p style="margin:4px 0;font-size:11px;">Servemint</p><p style="margin:4px 0;font-size:11px;">' + new Date().toLocaleString('en-IN') + '</p></div><hr><p style="font-size:12px;"><b>Invoice:</b> ' + invoiceNumber + '</p>' + (tableId ? '<p style="font-size:12px;"><b>Table:</b> ' + tableId + '</p>' : '<p style="font-size:12px;">Walk-In / Takeaway</p>') + '<hr><table style="width:100%;border-collapse:collapse;">' + rows + '</table><hr><p style="text-align:center;font-size:10px;">-- KITCHEN COPY --</p></body></html>');
  kotWindow.document.close(); kotWindow.focus();
  setTimeout(function() { kotWindow.print(); kotWindow.close(); }, 400);
}

function printReceiptWindow() {
  var content = document.getElementById('receiptContent').innerHTML;
  var w = window.open('', '_blank', 'height=600,width=450');
  if (!w) { showToast('Print popup was blocked by the browser.', 'warning'); return; }
  w.document.write('<html><head><title>Receipt</title><style>body{font-family:monospace;padding:25px;font-size:11px;}table{width:100%;border-collapse:collapse;}th,td{padding:4px 0;}.text-right{text-align:right;}.text-center{text-align:center;}</style></head><body><div style="max-width:350px;margin:0 auto;">' + content + '</div></body></html>');
  w.document.close(); w.focus(); setTimeout(function() { w.print(); w.close(); }, 500);
}

function closeReceiptModal() { document.getElementById('receiptModal').style.display = "none"; }

// ─── TABLE MANAGEMENT ─────────────────────────────────────
function syncTableGrid() {
  apiCall('GET', '/api/tables').then(function(tables) {
    globalTables = tables || [];
    renderTableGrid(globalTables);
    populateTableDropdown(globalTables);
  }).catch(function(err) { showToast(err.message, 'error'); });
}

function renderTableGrid(tables) {
  var grid = document.getElementById('tableGrid');
  if (!grid) return;
  var sum = document.getElementById('floorSummary');
  if (sum) {
    var c = { Free: 0, Occupied: 0, Reserved: 0 };
    (tables || []).forEach(function (t) { c[t.status] = (c[t.status] || 0) + 1; });
    sum.innerHTML = '<span><i style="background:var(--mint)"></i>' + c.Free + ' free</span><span><i style="background:var(--tomato)"></i>' + c.Occupied + ' occupied</span><span><i style="background:var(--butter)"></i>' + c.Reserved + ' reserved</span>';
  }
  if (!tables || tables.length === 0) { grid.innerHTML = '<p class="text-xs col-span-5 text-center py-8" style="color:var(--text-muted);">No tables added yet. Add your first table using the form.</p>'; return; }
  grid.innerHTML = tables.map(function(t, idx) {
    var cls = t.status === 'Free' ? 'free' : t.status === 'Occupied' ? 'busy' : 'res';
    var seats = Math.max(1, Math.min(10, parseInt(t.capacity, 10) || 4));
    var chairs = '';
    for (var i = 0; i < seats; i++) {
      var ang = (360 / seats) * i;
      chairs += '<span class="ch" style="transform:rotate(' + ang + 'deg) translateY(-31px)"></span>';
    }
    var jid = esc(String(t.id).replace(/'/g, "\\'"));
    return '<div class="tcard ' + cls + '" role="button" tabindex="0" style="animation-delay:' + Math.min(idx * 0.04, 0.5) + 's" onclick="openTableOptions(\'' + jid + '\',\'' + esc(t.status) + '\')" onkeydown="if(event.key===\'Enter\')this.click()"><div class="tbl">' + chairs + '<div class="top">' + esc(t.number) + '</div></div><p class="nm">' + esc(t.name) + '</p><span class="st">' + esc(t.status) + '</span><p class="seats">' + esc(t.capacity) + ' seats</p></div>';
  }).join('');
}

function populateTableDropdown(tables) {
  var sel = document.getElementById('cartTableSelect');
  if (!sel) return;
  sel.innerHTML = '<option value="">No Table (Takeaway)</option>';
  (tables || []).forEach(function(t) { sel.innerHTML += '<option value="' + esc(t.id) + '">' + esc(t.name) + ' (' + esc(t.status) + ')</option>'; });
}

function openTableOptions(tableId, currentStatus) {
  var actions = '';
  if (currentStatus === 'Free') {
    actions = '<button onclick="updateTableStatus(\'' + tableId + '\',\'Occupied\');closeModal(\'tableModal\')" style="width:100%;background:#ef4444;color:white;font-weight:700;padding:8px;border-radius:8px;font-size:12px;margin-bottom:8px;border:none;cursor:pointer;">Mark Occupied</button><button onclick="updateTableStatus(\'' + tableId + '\',\'Reserved\');closeModal(\'tableModal\')" style="width:100%;background:#f59e0b;color:white;font-weight:700;padding:8px;border-radius:8px;font-size:12px;margin-bottom:8px;border:none;cursor:pointer;">Mark Reserved</button>';
  } else {
    actions = '<button onclick="updateTableStatus(\'' + tableId + '\',\'Free\');closeModal(\'tableModal\')" style="width:100%;background:#10b981;color:white;font-weight:700;padding:8px;border-radius:8px;font-size:12px;margin-bottom:8px;border:none;cursor:pointer;">Mark Free</button>';
  }
  document.getElementById('tableModalBody').innerHTML = '<p class="text-xs mb-3 font-semibold" style="color:var(--text-muted);">Table: ' + tableId + ' | Status: <b>' + currentStatus + '</b></p>' + actions + '<button onclick="closeModal(\'tableModal\')" style="width:100%;font-weight:700;padding:8px;border-radius:8px;font-size:12px;background:var(--border-color);color:var(--text-main);border:none;cursor:pointer;">Cancel</button>';
  document.getElementById('tableModal').style.display = 'flex';
}

function updateTableStatus(tableId, status) {
  apiCall('PATCH', '/api/tables/' + tableId + '/status', { status: status }).then(function() {
    syncTableGrid(); showToast('Table updated to ' + status, "success");
  }).catch(function(err) { showToast(err.message, 'error'); });
}

function addNewTable() {
  var name = document.getElementById('newTableName').value.trim();
  var cap = parseInt(document.getElementById('newTableCapacity').value) || 4;
  if (!name) { showToast("Enter a table name.", "error"); return; }
  apiCall('POST', '/api/tables', { name: name, capacity: cap }).then(function(res) {
    if (res.success) { showToast("Table added!", "success"); document.getElementById('newTableName').value = ''; syncTableGrid(); }
    else showToast(res.message, "error");
  }).catch(function(err) { showToast(err.message, 'error'); });
}

// ─── RESERVATIONS ─────────────────────────────────────────
function syncReservations() {
  apiCall('GET', '/api/reservations').then(function(data) {
    var tbody = document.getElementById('reservationTbody');
    tbody.innerHTML = '';
    if (!data || data.length === 0) { tbody.innerHTML = '<tr><td colspan="7" class="p-4 text-center text-xs" style="color:var(--text-muted);">No reservations found.</td></tr>'; return; }
    data.forEach(function(r) {
      var sc = r.status === 'Confirmed' ? 'background:#ecfdf5;color:#065f46' : r.status === 'Cancelled' ? 'background:#fff1f2;color:#9f1239' : 'background:#fffbeb;color:#78350f';
      tbody.innerHTML += '<tr><td class="p-2 font-mono text-[10px] text-emerald-600">' + esc(r.id) + '</td><td class="p-2 font-bold text-xs">' + esc(r.customerName) + '</td><td class="p-2 font-mono text-xs">' + esc(r.mobile) + '</td><td class="p-2 text-xs">' + esc(r.date) + ' ' + esc(r.time) + '</td><td class="p-2 text-xs text-center">' + esc(r.partySize) + '</td><td class="p-2 text-xs">' + esc((r.tableId || '-')) + '</td><td class="p-2"><span class="px-1.5 py-0.5 rounded text-[10px] font-bold" style="' + sc + '">' + esc(r.status) + '</span></td></tr>';
    });
  }).catch(function(err) { showToast(err.message, 'error'); });
}

function populateResTableDropdown() {
  var sel = document.getElementById('resTable');
  if (!sel) return;
  sel.innerHTML = '<option value="">Not Assigned</option>';
  globalTables.forEach(function(t) { sel.innerHTML += '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>'; });
}

function submitReservation() {
  var name = document.getElementById('resName').value.trim();
  var mobile = document.getElementById('resMobile').value.trim();
  var date = document.getElementById('resDate').value;
  var time = document.getElementById('resTime').value;
  var party = parseInt(document.getElementById('resParty').value) || 0;
  var tableId = document.getElementById('resTable').value;
  var notes = document.getElementById('resNotes').value.trim();
  if (!name || !mobile || !date || !time || party < 1) { showToast("Fill all required fields.", "error"); return; }
  apiCall('POST', '/api/reservations', { customerName: name, mobile: mobile, date: date, time: time, partySize: party, tableId: tableId, notes: notes, status: 'Confirmed' }).then(function(res) {
    if (res.success) { showToast("Reservation confirmed!", "success"); ['resName','resMobile','resDate','resTime','resParty','resNotes'].forEach(function(id) { document.getElementById(id).value = ''; }); syncReservations(); syncTableGrid(); }
    else showToast(res.message, "error");
  }).catch(function(err) { showToast(err.message, 'error'); });
}

// ─── DAILY REPORT ─────────────────────────────────────────
function syncDailyReport() {
  apiCall('GET', '/api/reports/daily').then(function(data) {
    if (!data) return;
    document.getElementById('rptDate').innerText = data.date;
    document.getElementById('rptTotalSales').innerText = '₹' + data.totalSales.toFixed(2);
    document.getElementById('rptTotalOrders').innerText = data.totalOrders;
    document.getElementById('rptAvgOrder').innerText = '₹' + data.avgOrder.toFixed(2);
    document.getElementById('rptCash').innerText = '₹' + data.payments.CASH.toFixed(2);
    document.getElementById('rptUpi').innerText = '₹' + data.payments.UPI.toFixed(2);
    document.getElementById('rptCard').innerText = '₹' + data.payments.CARD.toFixed(2);
    document.getElementById('rptDiscount').innerText = '₹' + (data.totalDiscount || 0).toFixed(2);
    var tbody = document.getElementById('rptTopItems');
    tbody.innerHTML = '';
    if (data.topItems && data.topItems.length > 0) {
      data.topItems.forEach(function(item, idx) {
        tbody.innerHTML += '<tr class="border-b" style="border-color:var(--border-color);"><td class="py-1.5 px-2 font-bold text-xs">#' + (idx+1) + '</td><td class="py-1.5 px-2 text-xs">' + esc(item.name) + '</td><td class="py-1.5 px-2 text-xs text-center font-mono">' + item.qty + '</td><td class="py-1.5 px-2 text-xs text-right font-mono">₹' + item.revenue.toFixed(2) + '</td></tr>';
      });
    } else { tbody.innerHTML = '<tr><td colspan="4" class="py-3 text-center text-xs" style="color:var(--text-muted);">No sales data for today.</td></tr>'; }
  }).catch(function(err) { showToast(err.message, 'error'); });
}

function emailDailyReport() {
  var email = document.getElementById('rptEmailInput').value.trim();
  if (!email || email.indexOf('@') === -1) { showToast("Enter a valid email.", "error"); return; }
  apiCall('POST', '/api/reports/daily/email', { email: email }).then(function(res) {
    if (res.success) showToast("Report emailed to " + email + " (demo — not actually sent)", "success");
    else showToast("Failed: " + res.message, "error");
  }).catch(function(err) { showToast(err.message, 'error'); });
}

// ─── INVENTORY ────────────────────────────────────────────
function syncInventory() {
  apiCall('GET', '/api/inventory').then(function(data) {
    var tbody = document.getElementById('inventoryTbody');
    tbody.innerHTML = '';
    if (!data || data.length === 0) { tbody.innerHTML = '<tr><td colspan="5" class="p-4 text-center text-xs" style="color:var(--text-muted);">No inventory data. Add stock for menu items using the form.</td></tr>'; return; }
    var sel = document.getElementById('stockItemId');
    if (sel && sel.tagName === 'SELECT') {
      var keep = sel.value;
      sel.innerHTML = '<option value="">Choose an item…</option>' + data.map(function (it) { return '<option value="' + esc(it.id) + '">' + esc(it.name) + ' · ' + esc(it.id) + '</option>'; }).join('');
      if (keep) sel.value = keep;
    }
    data.forEach(function(item) {
      var low = item.stock <= item.threshold;
      tbody.innerHTML += '<tr><td class="p-2 text-xs font-bold">' + esc(item.name) + '<span class="block font-mono text-[10px] font-semibold" style="color:var(--text-muted)">' + esc(item.id) + '</span></td><td class="p-2 text-xs">' + esc(item.category) + '</td><td class="p-2 text-xs font-mono text-center' + (low ? ' text-rose-600 font-black' : '') + '">' + item.stock + ' ' + item.unit + '</td><td class="p-2 text-xs text-center font-mono">' + item.threshold + ' ' + item.unit + '</td><td class="p-2 text-xs">' + (low ? '<span style="padding:2px 6px;border-radius:4px;background:#fee2e2;color:#991b1b;font-weight:700;font-size:10px;">⚠ Low Stock</span>' : '<span style="padding:2px 6px;border-radius:4px;background:#d1fae5;color:#065f46;font-weight:700;font-size:10px;">OK</span>') + '</td></tr>';
    });
  }).catch(function(err) { showToast(err.message, 'error'); });
}

function updateStock() {
  var itemId = document.getElementById('stockItemId').value.trim();
  var qty = parseInt(document.getElementById('stockQty').value) || 0;
  var op = document.getElementById('stockOp').value;
  if (!itemId || qty <= 0) { showToast("Enter item ID and quantity.", "error"); return; }
  apiCall('PATCH', '/api/inventory/' + itemId, { qty: qty, op: op }).then(function(res) {
    if (res.success) { showToast("Stock updated!", "success"); syncInventory(); }
    else showToast(res.message, "error");
  }).catch(function(err) { showToast(err.message, 'error'); });
}

// ─── ADMIN: MENU ──────────────────────────────────────────
function validateAndCommitMenu() {
  var name = document.getElementById('mItemName');
  var fPrice = document.getElementById('mItemFullPrice');
  var hPrice = document.getElementById('mItemHalfPrice');
  var hasErr = false;
  [name, fPrice, hPrice].forEach(function(el) { el.classList.remove('input-field-error'); el.nextElementSibling.classList.add('hidden'); });
  if (!name.value.trim()) { name.classList.add('input-field-error'); name.nextElementSibling.classList.remove('hidden'); hasErr = true; }
  if (!fPrice.value.trim()) { fPrice.classList.add('input-field-error'); fPrice.nextElementSibling.classList.remove('hidden'); hasErr = true; }
  if (!hPrice.value.trim()) { hPrice.classList.add('input-field-error'); hPrice.nextElementSibling.classList.remove('hidden'); hasErr = true; }
  if (hasErr) return;
  if (!(parseFloat(fPrice.value) > 0)) { fPrice.classList.add('input-field-error'); showToast("Full price must be more than ₹0.", "error"); return; }
  var payload = { name: name.value.trim(), category: document.getElementById('mItemCategory').value, fullPrice: parseFloat(fPrice.value), halfPrice: parseFloat(hPrice.value), status: document.getElementById('mItemStatus').value, imgUrl: document.getElementById('mItemImg').value.trim() };
  apiCall('POST', '/api/menu', payload).then(function(res) {
    if (res.success) { showToast("Menu item added!", "success"); name.value = ''; fPrice.value = ''; hPrice.value = '0'; document.getElementById('mItemImg').value = ''; syncMenuCatalog(); }
    else showToast(res.message, "error");
  }).catch(function(err) { showToast(err.message, 'error'); });
}

function renderAdminMenuTable() {
  var tbody = document.getElementById('menuAdminTbody');
  tbody.innerHTML = '';
  globalMenuDatabase.forEach(function(row) {
    var sc = row.status === 'Available' ? 'background:#ecfdf5;color:#065f46' : 'background:#fff1f2;color:#9f1239';
    tbody.innerHTML += '<tr><td class="py-2 font-bold text-xs">' + esc(row.name) + '<span class="text-[9px] font-mono block" style="color:var(--text-muted);">' + esc(row.id) + '</span></td><td class="py-2 text-xs">' + esc(row.category) + '</td><td class="py-2 font-mono text-xs">₹' + esc(row.fullPrice) + '</td><td class="py-2 font-mono text-xs">₹' + esc(row.halfPrice) + '</td><td class="py-2"><span class="text-[10px] px-1.5 py-0.5 rounded" style="' + sc + '">' + esc(row.status) + '</span></td><td class="py-2 text-right"><button onclick="executeMenuDeletion(\'' + esc(row.id) + '\')" class="text-rose-500 font-bold text-xs"><i class="fas fa-trash-alt"></i></button></td></tr>';
  });
}

function executeMenuDeletion(id) {
  if (confirm("Delete this menu item?")) {
    apiCall('DELETE', '/api/menu/' + id).then(function() {
      syncMenuCatalog(); showToast("Item deleted.", "info");
    }).catch(function(err) { showToast(err.message, 'error'); });
  }
}

// ─── ADMIN: STAFF ─────────────────────────────────────────
var staffByCode = {};
function focusStaffByCode(code) { if (staffByCode[code]) focusStaffProfile(staffByCode[code]); }
function syncStaffRoster() {
  apiCall('GET', '/api/employees').then(function(data) {
    staffByCode = {}; data.forEach(function (e) { staffByCode[e.code] = e; });
    var tbody = document.getElementById('staffAdminTbody');
    tbody.innerHTML = '';
    data.forEach(function(row) {
      var sc = row.status === 'Active' ? 'background:#ecfdf5;color:#065f46' : 'background:#fffbeb;color:#78350f';
      tbody.innerHTML += '<tr class="cursor-pointer" onclick="focusStaffByCode(\'' + esc(row.code) + '\')"><td class="py-2 font-bold text-xs">' + esc(row.name) + '<span class="text-[9px] font-mono block" style="color:var(--text-muted);">' + esc(row.code) + '</span></td><td class="py-2 uppercase tracking-wide text-[10px] font-bold">' + esc(row.role) + '</td><td class="py-2"><span class="px-1.5 py-0.5 text-[10px] rounded" style="' + sc + '">' + esc(row.status) + '</span></td><td class="py-2 text-right"><button onclick="event.stopPropagation();executeStaffDeletion(\'' + esc(row.code) + '\')" class="text-rose-500 text-xs font-bold"><i class="fas fa-user-minus"></i></button></td></tr>';
    });
  }).catch(function(err) { showToast(err.message, 'error'); });
}

function validateAndCommitStaff() {
  var fields = ['sEmpName','sEmpMobile','sEmpEmail','sEmpAadhar','sEmpLogin','sEmpPassword'];
  var hasErr = false;
  fields.forEach(function(id) { var el = document.getElementById(id); el.classList.remove('input-field-error'); el.nextElementSibling.classList.add('hidden'); if (!el.value.trim()) { el.classList.add('input-field-error'); el.nextElementSibling.classList.remove('hidden'); hasErr = true; } });
  if (hasErr) return;
  var payload = { name: document.getElementById('sEmpName').value.trim(), mobile: document.getElementById('sEmpMobile').value.trim(), email: document.getElementById('sEmpEmail').value.trim(), aadhar: document.getElementById('sEmpAadhar').value.trim(), loginId: document.getElementById('sEmpLogin').value.trim(), password: document.getElementById('sEmpPassword').value.trim(), role: document.getElementById('sEmpRole').value, status: document.getElementById('sEmpStatus').value, imgUrl: document.getElementById('sEmpImg').value.trim() };
  apiCall('POST', '/api/employees', payload).then(function(res) {
    if (res.success) { showToast("Staff account created!", "success"); fields.forEach(function(id) { document.getElementById(id).value = ''; }); document.getElementById('sEmpImg').value = ''; syncStaffRoster(); }
    else showToast(res.message, "error");
  }).catch(function(err) { showToast(err.message, 'error'); });
}

function focusStaffProfile(emp) {
  selectedStaffRecord = emp;
  document.getElementById('focusStaffImg').src = emp.imgUrl || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100&auto=format&fit=crop";
  document.getElementById('focusStaffName').innerText = emp.name;
  document.getElementById('focusStaffRole').innerText = emp.role;
  document.getElementById('focusStaffPhone').innerText = emp.mobile;
  document.getElementById('focusStaffEmail').innerText = emp.email;
  document.getElementById('focusStaffAadhar').innerText = emp.aadhar || "Omitted";
  document.getElementById('focusStaffTrackBtn').onclick = function() { launchEmployeePerformanceInsight(emp.code, emp.name); };
  document.getElementById('staffFocusPanel').classList.remove('hidden');
}

function launchEmployeePerformanceInsight(code, name) {
  apiCall('GET', '/api/employees/' + code + '/performance').then(function(metrics) {
    var w = window.open('', '_blank', 'width=480,height=420');
    w.document.write('<html><head><title>Performance: ' + esc(name) + '</title><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/tailwindcss/2.2.19/tailwind.min.css"></head><body class="bg-slate-950 text-slate-50 p-6 font-sans"><div class="max-w-md mx-auto bg-slate-900 border border-slate-800 rounded-2xl p-6"><div class="border-b border-slate-800 pb-4 mb-4 text-center"><h2 class="text-lg font-black text-emerald-400">' + esc(name) + '</h2><p class="text-xs text-slate-400 mt-1">Code: ' + code + '</p></div><div class="space-y-3"><div class="p-3 bg-slate-950 border border-slate-800 rounded-xl"><span class="text-[10px] text-slate-400 font-bold uppercase block">Total Revenue</span><p class="text-xl font-black text-emerald-400 mt-1">₹' + metrics.totalSales.toFixed(2) + '</p></div><div class="p-3 bg-slate-950 border border-slate-800 rounded-xl"><span class="text-[10px] text-slate-400 font-bold uppercase block">Total Orders</span><p class="text-xl font-black text-emerald-400 mt-1">' + metrics.totalOrders + '</p></div><div class="p-3 bg-slate-950 border border-slate-800 rounded-xl"><span class="text-[10px] text-slate-400 font-bold uppercase block">Peak Hour</span><p class="text-sm font-bold text-amber-400 mt-1">&#128336; ' + metrics.peakHour + '</p></div></div></div></body></html>');
    w.document.close();
  }).catch(function(err) { showToast(err.message, 'error'); });
}

function executeStaffDeletion(code) {
  if (confirm("Remove this employee?")) {
    apiCall('DELETE', '/api/employees/' + code).then(function() {
      document.getElementById('staffFocusPanel').classList.add('hidden'); syncStaffRoster(); showToast("Employee removed.", "info");
    }).catch(function(err) { showToast(err.message, 'error'); });
  }
}

// ─── LEDGER / CRM ─────────────────────────────────────────
function syncLedgerRegistry() {
  apiCall('GET', '/api/orders').then(function(data) {
    var tbody = document.getElementById('ledgerTbody');
    tbody.innerHTML = '';
    data.forEach(function(row) {
      tbody.innerHTML += '<tr><td class="p-3 font-mono font-bold text-emerald-600 text-xs">' + esc(row.invoice) + '</td><td class="p-3 text-xs">' + esc(row.date) + '</td><td class="p-3 text-xs">' + esc(row.customer) + '</td><td class="p-3 font-bold text-xs">₹' + parseFloat(row.amount).toFixed(2) + '</td><td class="p-3"><span class="px-2 py-0.5 rounded text-[10px] font-bold" style="background:var(--border-color);">' + esc(row.method) + '</span></td><td class="p-3 font-mono text-xs">' + esc(row.cashier) + '</td></tr>';
    });
  }).catch(function(err) { showToast(err.message, 'error'); });
}

function syncCrmDatabase() {
  apiCall('GET', '/api/customers').then(function(data) {
    var tbody = document.getElementById('crmTbody');
    tbody.innerHTML = '';
    data.forEach(function(row) {
      tbody.innerHTML += '<tr><td class="p-3 font-mono text-xs" style="color:var(--text-muted);">' + esc(row.id) + '</td><td class="p-3 font-bold text-xs">' + esc(row.name) + '</td><td class="p-3 font-mono text-xs">' + esc(row.mobile) + '</td><td class="p-3 text-xs">' + esc(row.email) + '</td><td class="p-3 text-xs">' + esc(row.dob) + '</td></tr>';
    });
  }).catch(function(err) { showToast(err.message, 'error'); });
}

// ─── MODAL ────────────────────────────────────────────────
function closeModal(id) { document.getElementById(id).style.display = 'none'; }
