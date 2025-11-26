import express from "express";
import cors from "cors";
import pkg from "pg";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";

dotenv.config();
const { Pool } = pkg;

const app = express();
app.use(cors());
app.use(express.json());

// ---- PostgreSQL connection ----
const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASS,
  port: 5432
});

// ---- Helpers ----
const generateToken = (userId, email) =>
  jwt.sign({ userId, email }, process.env.JWT_SECRET, { expiresIn: "7d" });

// -------------- AUTH --------------
app.post("/auth/signup", async (req, res) => {
  const { email, password, fullName } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO users (email, password, full_name)
       VALUES ($1, $2, $3) RETURNING id, email`,
      [email, password, fullName]
    );
    const user = result.rows[0];
    const token = generateToken(user.id, user.email);
    res.json({ userId: user.id, email: user.email, token });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/auth/login", async (req, res) => {
  const { email, password } = req.body;
  try {
    const result = await pool.query(
      `SELECT * FROM users WHERE email = $1 AND password = $2`,
      [email, password]
    );
    if (result.rowCount === 0) return res.status(401).json({ error: "Invalid credentials" });
    const user = result.rows[0];
    const token = generateToken(user.id, user.email);
    res.json({ userId: user.id, email: user.email, token });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------- CLIENTS --------------
app.get("/clients/user/:userId", async (req, res) => {
  try {
    const { userId } = req.params;
    const result = await pool.query(
      "SELECT * FROM clients WHERE created_by = $1 ORDER BY id",
      [userId]
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/clients/user/:userId/with-location", async (req, res) => {
  const { userId } = req.params;
  const result = await pool.query(
    `SELECT * FROM clients WHERE created_by = $1 AND has_location = TRUE`,
    [userId]
  );
  res.json(result.rows);
});

app.get("/clients/:clientId", async (req, res) => {
  const { clientId } = req.params;
  const result = await pool.query(
    `SELECT * FROM clients WHERE id = $1`,
    [clientId]
  );
  res.json(result.rows[0]);
});

app.get("/clients/user/:userId/search", async (req, res) => {
  const { userId } = req.params;
  const { q } = req.query;
  const result = await pool.query(
    `SELECT * FROM clients
     WHERE created_by = $1 AND name ILIKE $2`,
    [userId, `%${q}%`]
  );
  res.json(result.rows);
});

// -------------- LOCATION LOGS --------------
app.post("/location-logs", async (req, res) => {
  const { userId, latitude, longitude, accuracy } = req.body;
  const result = await pool.query(
    `INSERT INTO location_logs (user_id, latitude, longitude, accuracy)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [userId, latitude, longitude, accuracy]
  );
  res.json(result.rows[0]);
});

app.get("/location-logs", async (req, res) => {
  const { userId, limit } = req.query;
  const result = await pool.query(
    `SELECT * FROM location_logs
     WHERE user_id = $1 ORDER BY timestamp DESC LIMIT $2`,
    [userId, limit]
  );
  res.json(result.rows);
});

app.get("/location-logs/range", async (req, res) => {
  const { userId, startDate, endDate } = req.query;
  const result = await pool.query(
    `SELECT * FROM location_logs
     WHERE user_id = $1 AND timestamp BETWEEN $2 AND $3
     ORDER BY timestamp DESC`,
    [userId, startDate, endDate]
  );
  res.json(result.rows);
});

// delete old logs
app.delete("/location-logs/cleanup", async (req, res) => {
  const { days } = req.query;
  try {
    const result = await pool.query(
      `DELETE FROM location_logs WHERE timestamp < NOW() - INTERVAL '${days} days'`
    );
    res.json({ message: "Old logs removed", deleted: result.rowCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------- PROFILE --------------
app.get("/profile/:userId", async (req, res) => {
  const { userId } = req.params;
  const result = await pool.query(
    `SELECT * FROM profiles WHERE id = $1`,
    [userId]
  );
  res.json(result.rows[0]);
});

app.post("/profile", async (req, res) => {
  const { id, email, fullName } = req.body;
  const result = await pool.query(
    `INSERT INTO profiles (id, email, full_name)
     VALUES ($1, $2, $3) RETURNING *`,
    [id, email, fullName]
  );
  res.json(result.rows[0]);
});

app.put("/profile/:userId", async (req, res) => {
  const { userId } = req.params;
  const { fullName, department, workHoursStart, workHoursEnd } = req.body;
  const result = await pool.query(
    `UPDATE profiles
     SET full_name=$1, department=$2, work_hours_start=$3, work_hours_end=$4, updated_at=NOW()
     WHERE id=$5 RETURNING *`,
    [fullName, department, workHoursStart, workHoursEnd, userId]
  );
  res.json(result.rows[0]);
});

// ---------------- START SERVER ----------------
app.listen(3000,"0.0.0.0", () => console.log("Backend running on port 3000"));
