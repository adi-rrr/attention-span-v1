// POST /api/waitlist: the only server code in the waitlist site.
// It is separate from the main app's API (apps/api). It only inserts into the
// `waitlist` table, using its own connection string.
const { Pool } = require("pg");

let pool;
function getPool() {
  if (!pool) {
    const url = process.env.WAITLIST_DATABASE_URL;
    if (!url) throw new Error("WAITLIST_DATABASE_URL is not set");
    // Supabase's pooler certificate isn't in Node's CA list.
    pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: false }, max: 1 });
  }
  return pool;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  // Honeypot: a hidden field people never fill. Bots do. Quietly drop them.
  if (clean(body.website, 200)) return res.status(201).json({ ok: true });

  const email = clean(body.email, 254).toLowerCase();
  if (!EMAIL.test(email)) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  const source = clean(body.source, 120) || null;

  try {
    // No conflict target on purpose: naming the column would need read access
    // to it, and this database login can only insert. The unique index on
    // lower(email) still turns a repeat signup into a quiet no-op.
    const { rows } = await getPool().query(
      `INSERT INTO waitlist (email, source) VALUES ($1, $2)
       ON CONFLICT DO NOTHING
       RETURNING true AS inserted`,
      [email, source],
    );
    // Same answer whether they were new or already on the list, so the form
    // can't be used to check who signed up.
    return res.status(rows.length ? 201 : 200).json({ ok: true });
  } catch (err) {
    console.error("[waitlist] insert failed:", err.message);
    return res.status(500).json({ error: "Something went wrong" });
  }
};
