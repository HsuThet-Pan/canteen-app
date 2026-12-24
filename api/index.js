// All server actions. Runs on Vercel; DATABASE_URL never reaches the browser.
import { neon } from '@neondatabase/serverless';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const REWARD = 500;
const MENU = [['Dimsum',4000,false],['Hamburger',4500,false],['Fishcake',3500,false],['Tteokbokki',4500,false],['Kimbap',4000,false],['Coffee',3500,true],['Tea',3500,true],['Chocolate cloud',4500,true],['Cheese foam tea',4500,true],['Matcha',4500,true],['Juice',3500,true]];
let sql, ready;

class Fail extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const secret = () => process.env.SESSION_SECRET || process.env.DATABASE_URL;
const sign = (s) => createHmac('sha256', secret()).update(s).digest('hex');
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const makeToken = (id) => { const body = `${id}|${Date.now() + 7 * 864e5}`; return `${body}|${sign(body)}`; };
function readToken(token) {
  const [id, exp, mac] = String(token || '').split('|');
  if (!mac || !same(Buffer.from(mac).toString(), sign(`${id}|${exp}`)) || Date.now() > Number(exp)) throw new Fail('Please sign in again.', 401);
  return id;
}
const hashPassword = (pw, salt = randomBytes(16).toString('hex')) => `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`;
const checkPassword = (pw, stored) => same(hashPassword(pw, stored.split(':')[0]), stored);

// Creates the tables and demo data the first time. Safe to run again.
async function setup() {
  await sql`create table if not exists users (id text primary key, name text not null, password_hash text not null, role text not null default 'student' check (role in ('student','admin')), points int not null default 0 check (points >= 0))`;
  await sql`create table if not exists menu (id serial primary key, name text not null unique, price int not null check (price > 0), is_drink boolean not null, available boolean not null default true)`;
  await sql`create table if not exists orders (id serial primary key, student_id text not null references users(id), qr_key text not null unique, pay_with text not null check (pay_with in ('cash','points')), total int not null, status text not null default 'Waiting' check (status in ('Waiting','Collected','Cancelled')), earned int not null default 0, created_at timestamptz not null default now())`;
  await sql`create table if not exists order_items (order_id int not null references orders(id) on delete cascade, menu_id int not null references menu(id), qty int not null check (qty > 0), primary key (order_id, menu_id))`;
  await sql`create table if not exists point_log (id serial primary key, user_id text not null references users(id), delta int not null, note text not null, created_at timestamptz not null default now())`;
  await sql`alter table menu add column if not exists image text`;
  for (const [name, price, drink] of MENU) await sql`insert into menu (name, price, is_drink) values (${name}, ${price}, ${drink}) on conflict (name) do nothing`;
  for (const [id, name, points] of [['STU-001','Aye Aye',5000],['STU-002','Min Thu',1500],['STU-003','Su Su',0]])
    await sql`insert into users (id, name, password_hash, points) values (${id}, ${name}, ${hashPassword('student123')}, ${points}) on conflict (id) do nothing`;
}

// Everything the signed-in person is allowed to see.
async function state(who) {
  const admin = who === 'admin';
  const [users, menu, orders, lines, log] = await Promise.all([
    admin ? sql`select id, name, points from users where role = 'student' order by id`
          : sql`select id, name, points from users where id = ${who}`,
    sql`select id, name, price, is_drink, available, md5(image) as ver from menu order by id`,
    admin ? sql`select * from orders order by id desc limit 500`
          : sql`select * from orders where student_id = ${who} order by id desc limit 50`,
    admin ? sql`select * from order_items`
          : sql`select i.* from order_items i join orders o on o.id = i.order_id where o.student_id = ${who}`,
    admin ? sql`select * from point_log order by id desc limit 100`
          : sql`select * from point_log where user_id = ${who} order by id desc limit 100`,
  ]);
  const index = new Map(menu.map((m, i) => [m.id, i]));
  return {
    students: Object.fromEntries(users.map((u) => [u.id, { name: u.name, points: u.points }])),
    menu: menu.map((m) => ({ name: m.name, price: m.price, drink: m.is_drink, on: m.available,
      img: m.ver ? `/api?img=${m.id}&v=${m.ver}` : null })),
    orders: orders.map((o) => ({ no: o.id, key: o.qr_key, sid: o.student_id, pay: o.pay_with, total: o.total, status: o.status, earned: o.earned,
      items: lines.filter((l) => l.order_id === o.id).map((l) => ({ i: index.get(l.menu_id), q: l.qty })) })),
    log: log.map((l) => ({ id: l.user_id, delta: l.delta, text: l.note, at: l.created_at })),
  };
}

// Photos arrive already resized by the browser, as JPEG data URLs.
function checkImage(image) {
  if (typeof image !== 'string' || image.length > 300000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image)) throw new Fail('Choose a photo for the item.');
}

const actions = {
  async order(who, { pay, items }) {
    if (!['cash', 'points'].includes(pay) || !Array.isArray(items) || !items.length) throw new Fail('Add something to your order.');
    const menu = await sql`select id, price, available from menu order by id`;
    const rows = items.map(({ i, q }) => {
      const m = menu[i];
      if (!m || !m.available || !Number.isInteger(q) || q < 1 || q > 99) throw new Fail('An item is no longer available.');
      return { m: m.id, q, price: m.price };
    });
    const total = rows.reduce((s, r) => s + r.price * r.q, 0);
    const charge = pay === 'points' ? total : 0;
    const key = randomBytes(5).toString('hex').toUpperCase();
    const done = await sql`
      with u as (update users set points = points - ${charge}::int where id = ${who} and role = 'student' and points >= ${charge}::int returning id),
      o as (insert into orders (student_id, qr_key, pay_with, total) select id, ${key}::text, ${pay}::text, ${total}::int from u returning id, student_id),
      it as (insert into order_items (order_id, menu_id, qty) select o.id, x.m, x.q from o, json_to_recordset(${JSON.stringify(rows)}::json) as x(m int, q int)),
      l as (insert into point_log (user_id, delta, note) select student_id, -${charge}::int, 'Paid order #' || id from o where ${charge}::int > 0)
      select id from o`;
    if (!done.length) throw new Fail('You do not have enough points.');
    return `Order #${done[0].id} placed.`;
  },

  async cancel(who, { key }) {
    const done = await sql`
      with o as (update orders set status = 'Cancelled' where qr_key = ${key} and status = 'Waiting' and (student_id = ${who} or ${who}::text = 'admin') returning id, student_id, pay_with, total),
      u as (update users set points = users.points + o.total from o where users.id = o.student_id and o.pay_with = 'points'),
      l as (insert into point_log (user_id, delta, note) select student_id, total, 'Refund for order #' || id from o where pay_with = 'points')
      select id from o`;
    if (!done.length) throw new Fail('That order can no longer be cancelled.');
    return `Order #${done[0].id} cancelled.`;
  },

  async confirm(who, { key, bottles }) {
    if (who !== 'admin') throw new Fail('Staff only.', 403);
    const [{ drinks }] = await sql`select coalesce(sum(i.qty), 0)::int as drinks from orders o join order_items i on i.order_id = o.id join menu m on m.id = i.menu_id where o.qr_key = ${key} and m.is_drink`;
    if (!Number.isInteger(bottles) || bottles < 0 || bottles > drinks) throw new Fail('Check the number of bottles.');
    const earned = bottles * REWARD;
    const done = await sql`
      with o as (update orders set status = 'Collected', earned = ${earned}::int where qr_key = ${key} and status = 'Waiting' returning id, student_id),
      u as (update users set points = users.points + ${earned}::int from o where users.id = o.student_id),
      l as (insert into point_log (user_id, delta, note) select student_id, ${earned}::int, 'Own bottle, order #' || id from o where ${earned}::int > 0)
      select id from o`;
    if (!done.length) throw new Fail('This order was already handled.');
    return `Order #${done[0].id} handed over. ${earned.toLocaleString('en-US')} points added.`;
  },

  async send(who, { to, amount }) {
    to = String(to || '').trim().toUpperCase();
    if (to === who) throw new Fail("Enter another student's ID.");
    if (!Number.isInteger(amount) || amount < 1) throw new Fail('Enter a whole number of points.');
    const done = await sql`
      with a as (update users set points = points - ${amount}::int where id = ${who} and role = 'student' and points >= ${amount}::int
                   and exists (select 1 from users where id = ${to} and role = 'student') returning id),
      b as (update users set points = points + ${amount}::int where id = ${to} and exists (select 1 from a)),
      l as (insert into point_log (user_id, delta, note)
              select v.id, v.delta, v.note from a, (values (${who}::text, -${amount}::int, ${'Sent to ' + to}::text), (${to}::text, ${amount}::int, ${'Received from ' + who}::text)) as v(id, delta, note))
      select id from a`;
    if (!done.length) throw new Fail('Check the student ID and your points balance.');
    return `Sent ${amount.toLocaleString('en-US')} points to ${to}.`;
  },

  async toggle(who, { name }) {
    if (who !== 'admin') throw new Fail('Staff only.', 403);
    await sql`update menu set available = not available where name = ${name}`;
    return '';
  },

  async addItem(who, { name, price, drink, image }) {
    if (who !== 'admin') throw new Fail('Staff only.', 403);
    name = String(name || '').trim();
    if (!name || name.length > 40) throw new Fail('Enter an item name of up to 40 characters.');
    if (!Number.isInteger(price) || price < 1 || price > 1000000) throw new Fail('Enter the price as a whole number.');
    checkImage(image);
    const made = await sql`insert into menu (name, price, is_drink, image)
      select ${name}::text, ${price}::int, ${!!drink}::boolean, ${image}::text where not exists (select 1 from menu where lower(name) = lower(${name}::text))
      on conflict (name) do nothing returning id`;
    if (!made.length) throw new Fail('That item is already on the menu.');
    return `${name} added to the menu.`;
  },

  async setImage(who, { name, image }) {
    if (who !== 'admin') throw new Fail('Staff only.', 403);
    checkImage(image);
    const done = await sql`update menu set image = ${image}::text where name = ${name} returning id`;
    if (!done.length) throw new Fail('That item was not found.');
    return `Photo updated for ${name}.`;
  },

  async load() { return ''; },
};

async function signIn({ action, uid, pw, name, as }) {
  const raw = String(uid || '').trim();
  const id = raw.toUpperCase();
  pw = String(pw || '');
  if (action === 'register') {
    name = String(name || '').trim();
    if (!/^STU-\d{3,8}$/.test(id)) throw new Fail('Use a student ID like STU-004.');
    if (!name || name.length > 40) throw new Fail('Enter your name.');
    if (pw.length < 6 || pw.length > 100) throw new Fail('Use a password of at least 6 characters.');
    const made = await sql`insert into users (id, name, password_hash) values (${id}, ${name}, ${hashPassword(pw)}) on conflict (id) do nothing returning id`;
    if (!made.length) throw new Fail('That student ID already has an account.');
    return id;
  }
  if (as === 'admin') {
    if (raw.toLowerCase() !== 'admin' || pw !== (process.env.ADMIN_PASSWORD || 'admin123')) throw new Fail('Wrong admin username or password.');
    return 'admin';
  }
  const [user] = await sql`select password_hash from users where id = ${id} and role = 'student'`;
  if (!user || pw.length > 100 || !checkPassword(pw, user.password_hash)) throw new Fail('Wrong ID or password.');
  return id;
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST' && req.method !== 'GET') throw new Fail('Use POST.', 405);
    if (!process.env.DATABASE_URL) throw new Fail('DATABASE_URL is not set in Vercel.', 500);
    sql ||= neon(process.env.DATABASE_URL);
    ready ||= setup().catch((e) => { ready = null; throw e; });
    await ready;
    if (req.method === 'GET') {
      // Menu photos: /api?img=12
      const id = Number(new URL(req.url, 'http://x').searchParams.get('img'));
      const [item] = Number.isInteger(id) && id > 0 && id < 2e9 ? await sql`select image from menu where id = ${id}` : [];
      if (!item?.image) throw new Fail('No photo.', 404);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.status(200).end(Buffer.from(item.image.split(',')[1], 'base64'));
    }
    const body = req.body || {};
    if (body.action === 'login' || body.action === 'register') {
      const who = await signIn(body);
      return res.status(200).json({ who, token: makeToken(who), state: await state(who) });
    }
    const who = readToken(body.token);
    if (!Object.hasOwn(actions, body.action)) throw new Fail('Unknown action.');
    const message = await actions[body.action](who, body);
    return res.status(200).json({ who, message, state: await state(who) });
  } catch (e) {
    if (!(e instanceof Fail)) console.error(e);
    return res.status(e.status || 500).json({ error: e instanceof Fail ? e.message : 'Server error. Check the Vercel logs.' });
  }
}
