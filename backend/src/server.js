const express = require("express");
const cors = require("cors");
const { PrismaClient } = require("@prisma/client");
const { z } = require("zod");

const prisma = new PrismaClient();
const app = express();

app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json());

// ---- Validation ----
const transactionCreateSchema = z.object({
  type: z.enum(["income", "expense"]),
  // acceptăm amount în lei (ex: 12.50) ca number și convertim în cents
  amount: z.number().positive(),
  currency: z.string().min(3).max(3).default("RON"),
  category: z.string().min(1).max(40),
  note: z.string().max(200).optional(),
  occurredAt: z.string().datetime(), // ISO string
});

const transactionUpdateSchema = transactionCreateSchema.partial();

// Helper: convert lei -> cents safe-ish
function toCents(amount) {
  // evităm floating issues: rotunjim la 2 zecimale
  return Math.round(Number(amount.toFixed(2)) * 100);
}

function monthRange(year, month1to12) {
  const start = new Date(Date.UTC(year, month1to12 - 1, 1, 0, 0, 0));
  const end = new Date(Date.UTC(year, month1to12, 1, 0, 0, 0));
  return { start, end };
}

// ---- Routes ----

// healthcheck
app.get("/health", (_req, res) => res.json({ ok: true }));

// list transactions (optional filters: from, to, type, category)
app.get("/api/transactions", async (req, res) => {
  try {
    const { from, to, type, category } = req.query;

    const where = {};
    if (type) where.type = type;
    if (category) where.category = category;

    if (from || to) {
      where.occurredAt = {};
      if (from) where.occurredAt.gte = new Date(from);
      if (to) where.occurredAt.lte = new Date(to);
    }

    const tx = await prisma.transaction.findMany({
      where,
      orderBy: { occurredAt: "desc" },
    });

    // convertim cents -> amount lei pt frontend
    const mapped = tx.map((t) => ({
      ...t,
      amount: t.amountCents / 100,
    }));

    res.json(mapped);
  } catch (e) {
    res.status(500).json({ error: "Failed to fetch transactions." });
  }
});

// create transaction
app.post("/api/transactions", async (req, res) => {
  const parsed = transactionCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const data = parsed.data;

  const created = await prisma.transaction.create({
    data: {
      type: data.type,
      amountCents: toCents(data.amount),
      currency: data.currency,
      category: data.category,
      note: data.note,
      occurredAt: new Date(data.occurredAt),
    },
  });

  res.status(201).json({ ...created, amount: created.amountCents / 100 });
});

// update transaction
app.patch("/api/transactions/:id", async (req, res) => {
  const { id } = req.params;
  const parsed = transactionUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const p = parsed.data;

  const data = {};
  if (p.type) data.type = p.type;
  if (typeof p.amount === "number") data.amountCents = toCents(p.amount);
  if (p.currency) data.currency = p.currency;
  if (p.category) data.category = p.category;
  if (typeof p.note === "string") data.note = p.note;
  if (p.note === null) data.note = null;
  if (p.occurredAt) data.occurredAt = new Date(p.occurredAt);

  try {
    const updated = await prisma.transaction.update({
      where: { id },
      data,
    });
    res.json({ ...updated, amount: updated.amountCents / 100 });
  } catch (e) {
    res.status(404).json({ error: "Transaction not found." });
  }
});

// delete transaction
app.delete("/api/transactions/:id", async (req, res) => {
  const { id } = req.params;
  try {
    await prisma.transaction.delete({ where: { id } });
    res.status(204).send();
  } catch (e) {
    res.status(404).json({ error: "Transaction not found." });
  }
});

// monthly summary: /api/summary?year=2026&month=2
app.get("/api/summary", async (req, res) => {
  const year = Number(req.query.year);
  const month = Number(req.query.month);

  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return res.status(400).json({ error: "Invalid year/month." });
  }

  const { start, end } = monthRange(year, month);

  const rows = await prisma.transaction.findMany({
    where: { occurredAt: { gte: start, lt: end } },
  });

  let income = 0;
  let expense = 0;

  for (const r of rows) {
    if (r.type === "income") income += r.amountCents;
    else expense += r.amountCents;
  }

  res.json({
    year,
    month,
    income: income / 100,
    expense: expense / 100,
    balance: (income - expense) / 100,
    currency: "RON",
    count: rows.length,
  });
});

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`API listening on http://localhost:${port}`));