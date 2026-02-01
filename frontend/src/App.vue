<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import { api } from "./api";

const transactions = ref([]);
const loading = ref(false);
const error = ref("");

const now = new Date();
const year = ref(now.getUTCFullYear());
const month = ref(now.getUTCMonth() + 1);

const summary = ref(null);

// ---- Category color map (extinde după nevoie) ----
const CATEGORY_COLORS = {
  Disponibil: "#22c55e", // verde
  Mancare: "#3b82f6",
  "Mâncare": "#3b82f6", // albastru
  Chirie: "#f59e0b",
  Transport: "#8b5cf6",
  Utilitati: "#06b6d4",
  "Utilități": "#06b6d4",
  Sanatate: "#ef4444",
  "Sănătate": "#ef4444",
  Entertainment: "#ec4899",
  Educatie: "#84cc16",
  "Educație": "#84cc16",
  Shopping: "#f97316",
  Economii: "#14b8a6",
  Salariu: "#10b981",
  Bonus: "#0ea5e9",
  Investitii: "#6366f1",
  "Investiții": "#6366f1",
};

const FALLBACK_PALETTE = [
  "#111827", "#6b7280", "#9ca3af", "#4b5563",
  "#0ea5e9", "#22c55e", "#f59e0b", "#ef4444",
  "#8b5cf6", "#ec4899", "#14b8a6", "#f97316",
];

function getCategoryColor(category) {
  if (!category) return "#9ca3af";
  if (CATEGORY_COLORS[category]) return CATEGORY_COLORS[category];

  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length];
}

function monthRangeLocal(y, m1to12) {
  const start = new Date(y, m1to12 - 1, 1, 0, 0, 0, 0);
  const end = new Date(y, m1to12, 1, 0, 0, 0, 0);
  return { start, end };
}

// ---- Separate forms ----
const incomeForm = reactive({
  amount: 100,
  category: "Salariu",
  note: "",
  occurredAt: new Date().toISOString(),
});

const expenseForm = reactive({
  amount: 50,
  category: "Mâncare",
  note: "",
  occurredAt: new Date().toISOString(),
});

// ---- datetime-local bridges ----
const incomeOccurredAtLocal = computed({
  get() {
    return incomeForm.occurredAt ? incomeForm.occurredAt.slice(0, 16) : "";
  },
  set(v) {
    incomeForm.occurredAt = new Date(v).toISOString();
  },
});

const expenseOccurredAtLocal = computed({
  get() {
    return expenseForm.occurredAt ? expenseForm.occurredAt.slice(0, 16) : "";
  },
  set(v) {
    expenseForm.occurredAt = new Date(v).toISOString();
  },
});

// ---- API calls ----
async function fetchTransactions() {
  loading.value = true;
  error.value = "";
  try {
    const res = await api.get("/api/transactions");
    transactions.value = res.data;
  } catch (e) {
    error.value = "Nu am putut încărca tranzacțiile.";
  } finally {
    loading.value = false;
  }
}

async function fetchSummary() {
  try {
    const res = await api.get("/api/summary", {
      params: { year: year.value, month: month.value },
    });
    summary.value = res.data;
  } catch (e) {
    summary.value = null;
  }
}

async function addIncome() {
  error.value = "";
  try {
    await api.post("/api/transactions", {
      type: "income",
      amount: Number(incomeForm.amount),
      currency: "RON",
      category: incomeForm.category,
      note: incomeForm.note?.trim() ? incomeForm.note.trim() : undefined,
      occurredAt: incomeForm.occurredAt,
    });
    incomeForm.note = "";
    await fetchTransactions();
    await fetchSummary();
  } catch (e) {
    error.value = "Eroare la salvarea venitului.";
  }
}

async function addExpense() {
  error.value = "";
  try {
    await api.post("/api/transactions", {
      type: "expense",
      amount: Number(expenseForm.amount),
      currency: "RON",
      category: expenseForm.category,
      note: expenseForm.note?.trim() ? expenseForm.note.trim() : undefined,
      occurredAt: expenseForm.occurredAt,
    });
    expenseForm.note = "";
    await fetchTransactions();
    await fetchSummary();
  } catch (e) {
    error.value = "Eroare la salvarea cheltuielii.";
  }
}

async function removeTransaction(id) {
  error.value = "";
  try {
    await api.delete(`/api/transactions/${id}`);
    await fetchTransactions();
    await fetchSummary();
  } catch (e) {
    error.value = "Nu am putut șterge tranzacția.";
  }
}

// ---- Center numbers ----
const incomeValue = computed(() => (summary.value ? Number(summary.value.income) : 0));
const expenseValue = computed(() => (summary.value ? Number(summary.value.expense) : 0));
const balanceValue = computed(() => (summary.value ? Number(summary.value.balance) : 0));
const currency = computed(() => summary.value?.currency || "RON");

// ---- Monthly filter ----
const monthlyTransactions = computed(() => {
  const { start, end } = monthRangeLocal(year.value, month.value);
  return transactions.value.filter((t) => {
    const d = new Date(t.occurredAt);
    return d >= start && d < end;
  });
});

// ---- Expenses by category (for ring) ----
const expenseByCategory = computed(() => {
  const map = new Map();
  for (const t of monthlyTransactions.value) {
    if (t.type !== "expense") continue;
    const key = t.category || "Necunoscut";
    map.set(key, (map.get(key) || 0) + Number(t.amount || 0));
  }

  const arr = Array.from(map.entries()).map(([category, total]) => ({
    category,
    total,
    color: getCategoryColor(category),
  }));

  arr.sort((a, b) => b.total - a.total);
  return arr;
});

// ---- Ring style ----
const ringStyle = computed(() => {
  const items = expenseByCategory.value;
  const total = items.reduce((s, x) => s + x.total, 0);

  if (total <= 0.000001) {
    return {
      background: "conic-gradient(from 220deg, #e9e9e9 0%, #e9e9e9 100%)",
    };
  }

  let current = 0;
  const stops = [];

  for (const it of items) {
    const pct = (it.total / total) * 100;
    const start = current;
    const end = current + pct;

    const gap = 0.35;
    const endWithGap = Math.max(start, end - gap);

    stops.push(`${it.color} ${start}% ${endWithGap}%`);
    stops.push(`#ffffff ${endWithGap}% ${end}%`);

    current = end;
  }

  return {
    background: `conic-gradient(from 220deg, ${stops.join(", ")})`,
  };
});

// ---- Overall balance ----
const balance = computed(() => {
  const inc = transactions.value
    .filter((t) => t.type === "income")
    .reduce((s, t) => s + t.amount, 0);

  const exp = transactions.value
    .filter((t) => t.type === "expense")
    .reduce((s, t) => s + t.amount, 0);

  return (inc - exp).toFixed(2);
});

onMounted(async () => {
  await fetchTransactions();
  await fetchSummary();
});
</script>

<template>
  <main class="page">
    <header class="header">
      <h1>Budget Tracker</h1>
      <p class="sub">Ring-ul arată distribuția cheltuielilor pe categorii (luna selectată).</p>
    </header>

    <section class="top">
      <!-- RING + LEGEND -->
      <div class="card ringCard">
        <div class="ringWrap">
          <div class="ring" :style="ringStyle">
            <div class="ringInner"></div>

            <div class="ringCenter">
              <div class="small">Balans (luna selectată)</div>
              <div class="big">{{ balanceValue.toFixed(2) }} {{ currency }}</div>

              <div class="mini">
                <span class="inc">+{{ incomeValue.toFixed(2) }}</span>
                <span class="sep">•</span>
                <span class="exp">-{{ expenseValue.toFixed(2) }}</span>
              </div>

              <div class="controls">
                <label>
                  An
                  <input v-model.number="year" type="number" min="2000" max="2100" />
                </label>

                <label>
                  Lună
                  <input v-model.number="month" type="number" min="1" max="12" />
                </label>

                <button class="btnGhost" @click="fetchSummary">Refresh</button>
              </div>
            </div>
          </div>

          <div class="card legendCard">
            <div class="legendTitle">Culori pe categorii</div>

            <div v-if="expenseByCategory.length === 0" class="legendEmpty">
              Nu există cheltuieli în luna selectată.
            </div>

            <div v-else class="legendList">
              <div v-for="it in expenseByCategory" :key="it.category" class="legendRow">
                <span class="dot" :style="{ background: it.color }"></span>
                <span class="cat">{{ it.category }}</span>
                <span class="amt">{{ it.total.toFixed(2) }} {{ currency }}</span>
              </div>
            </div>

            <div class="legendHint">
              (Poți adăuga culori noi în <code>CATEGORY_COLORS</code>.)
            </div>
          </div>
        </div>
      </div>

      <!-- FORMS -->
      <div class="forms">
        <div class="card formCard">
          <h2>Adaugă venit</h2>

          <div class="grid">
            <label>
              Suma ({{ currency }})
              <input v-model.number="incomeForm.amount" type="number" min="0.01" step="0.01" />
            </label>

            <label>
              Categorie
              <input v-model="incomeForm.category" placeholder="Salariu, Bonus..." />
            </label>

            <label>
              Notiță (opțional)
              <input v-model="incomeForm.note" placeholder="ex: bonus..." />
            </label>

            <label>
              Data
              <input v-model="incomeOccurredAtLocal" type="datetime-local" />
            </label>

            <button class="btnIncome" @click="addIncome">+ Adaugă venit</button>
          </div>
        </div>

        <div class="card formCard">
          <h2>Adaugă cheltuială</h2>

          <div class="grid">
            <label>
              Suma ({{ currency }})
              <input v-model.number="expenseForm.amount" type="number" min="0.01" step="0.01" />
            </label>

            <label>
              Categorie
              <input v-model="expenseForm.category" placeholder="Mâncare, Chirie..." />
            </label>

            <label>
              Notiță (opțional)
              <input v-model="expenseForm.note" placeholder="ex: prânz..." />
            </label>

            <label>
              Data
              <input v-model="expenseOccurredAtLocal" type="datetime-local" />
            </label>

            <button class="btnExpense" @click="addExpense">- Adaugă cheltuială</button>
          </div>
        </div>

        <p v-if="error" class="err">{{ error }}</p>

        <div class="tinyStats">
          <div class="card tinyCard">
            <div class="tinyLabel">Balans total (din listă)</div>
            <div class="tinyValue">{{ balance }} {{ currency }}</div>
          </div>
        </div>
      </div>
    </section>

    <!-- TABLE -->
    <section class="card tableCard">
      <div class="tableTop">
        <h2>Tranzacții</h2>
        <span v-if="loading" class="loading">Se încarcă...</span>
      </div>

      <table v-if="!loading" class="table">
        <thead>
          <tr>
            <th>Data</th>
            <th>Tip</th>
            <th>Categorie</th>
            <th>Suma</th>
            <th>Notiță</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in transactions" :key="t.id">
            <td>{{ new Date(t.occurredAt).toLocaleString() }}</td>
            <td>
              <span class="pill" :class="t.type === 'income' ? 'pillInc' : 'pillExp'">
                {{ t.type }}
              </span>
            </td>
            <td class="catCell">
              <span class="catDot" :style="{ background: getCategoryColor(t.category) }"></span>
              <span class="catText">{{ t.category }}</span>
            </td>
            <td>{{ t.amount.toFixed(2) }} {{ t.currency }}</td>
            <td class="note">{{ t.note || "-" }}</td>
            <td class="right">
              <button class="btnSmall" @click="removeTransaction(t.id)">Șterge</button>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  </main>
</template>

<style scoped>
/* Page (text alb pe fundal dark în afara cardurilor) */
.page {
  max-width: 1400px;
  margin: 40px auto;
  padding: 0 16px;
  font-family: system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif;
}

/* IMPORTANT:
   Dacă ai dark theme global (body { color: white }), cardurile albe ar moșteni text alb.
   Soluție: orice .card forțează text negru.
*/
.card {
  color: #111 !important;
}

/* Header pe fundal dark */
.header h1 {
  margin: 0;
  font-size: 34px;
  letter-spacing: -0.02em;
  color: rgba(255, 255, 255, 0.92);
}
.sub {
  margin: 6px 0 0;
  color: rgba(255, 255, 255, 0.72);
}

/* Layout */
.top {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 18px;
  margin-top: 18px;
  align-items: start;
}

/* Cards */
.ringCard,
.formCard,
.tableCard,
.tinyCard,
.legendCard {
  border: 1px solid #e6e6e6;
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.04);
}

.ringCard { padding: 18px; }
.formCard { padding: 16px; }
.tableCard { margin-top: 18px; padding: 16px; }
.tinyCard { padding: 14px 16px; }
.legendCard { padding: 16px; height: fit-content; }

.forms { display: grid; gap: 14px; }

/* Ring layout */
.ringWrap {
  display: grid;
  grid-template-columns: 560px 1fr;
  gap: 18px;
  align-items: start;
}

/* Ring */
.ring {
  width: 540px;
  height: 540px;
  border-radius: 999px;
  position: relative;
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.08);
}
.ringInner {
  position: absolute;
  inset: 22px;
  background: #fff;
  border-radius: 999px;
  border: 1px solid #f0f0f0;
}
.ringCenter {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  text-align: center;
  padding: 28px;
}
.small { font-size: 13px; opacity: 0.7; }
.big {
  font-size: 34px;
  font-weight: 900;
  margin-top: 6px;
  letter-spacing: -0.02em;
}
.mini {
  margin-top: 10px;
  font-size: 16px;
  opacity: 0.95;
  display: flex;
  gap: 10px;
  align-items: center;
}
.inc { font-weight: 900; color: #16a34a; }
.exp { font-weight: 900; color: #dc2626; }
.sep { opacity: 0.5; }

/* Controls */
.controls {
  margin-top: 18px;
  display: flex;
  gap: 10px;
  align-items: end;
  justify-content: center;
  flex-wrap: wrap;
}
.controls label {
  display: grid;
  gap: 6px;
  font-size: 12px;
  opacity: 0.85;
  text-align: left;
}
.controls input {
  width: 120px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid #e1e1e1;
  outline: none;
  background: #fff;
  color: #111;
}
.controls input:focus { border-color: #c9c9c9; }

/* Legend */
.legendTitle {
  font-weight: 900;
  font-size: 15px;
  margin-bottom: 12px;
}
.legendEmpty { opacity: 0.7; font-size: 13px; }
.legendList { display: grid; gap: 10px; }
.legendRow {
  display: grid;
  grid-template-columns: 14px 1fr auto;
  gap: 10px;
  align-items: center;
}
.dot {
  width: 12px;
  height: 12px;
  border-radius: 999px;
  border: 1px solid rgba(0,0,0,0.12);
}
.cat {
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.amt { font-size: 13px; font-weight: 900; }
.legendHint { margin-top: 10px; font-size: 12px; opacity: 0.7; }
.legendHint code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 11px;
}

/* Forms */
.formCard h2 { margin: 0; font-size: 16px; }
.grid { display: grid; gap: 10px; margin-top: 12px; }
.grid label { display: grid; gap: 6px; font-size: 12px; opacity: 0.9; }
.grid input {
  padding: 12px 12px;
  border-radius: 14px;
  border: 1px solid #e1e1e1;
  outline: none;
  background: #fff;
  color: #111;
}
.grid input:focus { border-color: #c9c9c9; }

/* Buttons */
.btnGhost {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid #e1e1e1;
  background: #fff;
  cursor: pointer;
  color: #111;
}
.btnIncome {
  padding: 12px 12px;
  border-radius: 14px;
  border: 1px solid #16a34a;
  background: #16a34a;
  color: #fff;
  cursor: pointer;
  font-weight: 800;
}
.btnExpense {
  padding: 12px 12px;
  border-radius: 14px;
  border: 1px solid #dc2626;
  background: #dc2626;
  color: #fff;
  cursor: pointer;
  font-weight: 800;
}
.btnSmall {
  padding: 7px 10px;
  border-radius: 12px;
  border: 1px solid #e1e1e1;
  background: #fff;
  cursor: pointer;
  color: #111;
}
.err { color: #b00020; margin: 0; }

/* Tiny stats */
.tinyLabel { font-size: 12px; opacity: 0.7; }
.tinyValue { margin-top: 6px; font-size: 16px; font-weight: 900; }

/* Table */
.tableTop {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.tableTop h2 { margin: 0; font-size: 16px; }
.loading { font-size: 13px; opacity: 0.7; }

.table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 12px;
}
.table th,
.table td {
  padding: 12px 10px;
  border-bottom: 1px solid #f0f0f0;
  text-align: left;
  vertical-align: top;
  font-size: 14px;
  color: #111;
}
.table th { font-weight: 900; }
.right { text-align: right; }

.pill {
  display: inline-block;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 800;
  border: 1px solid rgba(0,0,0,0.08);
}
.pillInc { background: #16a34a; color: #fff; border-color: #16a34a; }
.pillExp { background: #dc2626; color: #fff; border-color: #dc2626; }

.catCell { display: flex; align-items: center; gap: 10px; }
.catDot {
  width: 12px;
  height: 12px;
  border-radius: 999px;
  border: 1px solid rgba(0,0,0,0.12);
}
.catText { font-weight: 700; }

.note { opacity: 0.85; }

/* Responsive */
@media (max-width: 1280px) {
  .top { grid-template-columns: 1fr; }
  .ringWrap { grid-template-columns: 1fr; }
  .ring { width: 460px; height: 460px; margin: 0 auto; }
}
@media (max-width: 520px) {
  .ring { width: 340px; height: 340px; }
}
</style>