// app/page.jsx
"use client";

import { useState } from "react";
import { saveMeal } from "./lib/storage";
import { downloadICS, buildMailto, sendDiscord } from "./lib/reminders";

const norm = (s) => s.toLowerCase().trim().replaceAll(" ", "_");
const uid = () => Math.random().toString(36).slice(2);

const REJECT_CHIPS = [
  "Too many calories",
  "Too spicy",
  "≤10 minutes",
  "≤£8 budget",
  "No dairy",
  "No gluten",
  "No coconut milk",
];
const PANTRY = new Set(["salt","pepper","oil","olive_oil","water","herbs","garlic","lemon_juice"]);

export default function Page() {
  // base builder state
  const [goal, setGoal] = useState("lose weight");
  const [mealType, setMealType] = useState("Breakfast");
  const [allowPantry, setAllowPantry] = useState(true);
  const [requireAll, setRequireAll] = useState(false);
  const [rows, setRows] = useState([
    { label: "salmon", grams: 150 },
    { label: "broccoli", grams: 120 },
    { label: "brown rice", grams: 150 },
  ]);
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [feedback, setFeedback] = useState("");

  // budget planner state
  const [budgetGBP, setBudgetGBP] = useState(5);
  const [allowPantryBudget, setAllowPantryBudget] = useState(true);
  const [budgetErr, setBudgetErr] = useState("");
  const [budgetLoading, setBudgetLoading] = useState(false);
  const [pendingBudgetRun, setPendingBudgetRun] = useState(false);

  // range planner state
  const [rangeDays, setRangeDays] = useState(7); // 3 or 7
  const [rangeMealTypes, setRangeMealTypes] = useState(["Breakfast","Lunch","Dinner"]);
  const [rangeBudget, setRangeBudget] = useState(35);
  const [rangeLoading, setRangeLoading] = useState(false);
  const [rangeErr, setRangeErr] = useState("");
  const [pendingRangeRun, setPendingRangeRun] = useState(false);
  const [rangeResult, setRangeResult] = useState(null); // { days, summary, groceries }

  // reminders state
  const [reminderChannel, setReminderChannel] = useState("discord"); // discord|mailto|none
  const [discordWebhook, setDiscordWebhook] = useState(process.env.NEXT_PUBLIC_DISCORD_WEBHOOK || "");
  const [reminderFreq, setReminderFreq] = useState("7d"); // 3d|7d|none
  const [reminderEmailTo, setReminderEmailTo] = useState("");

  // --- helpers for rows
  const setRow = (i, key, val) =>
      setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, [key]: key === "grams" ? Number(val) || 0 : val } : r)));
  const addRow = () => setRows((prev) => [...prev, { label: "", grams: 0 }]);
  const removeRow = (i) => setRows((prev) => prev.filter((_, idx) => idx !== i));
  const clearRows = () => setRows([]);

  // ---------- single-plan endpoints ----------
  const buildPayload = (noteText = "") => ({
    goal,
    items: rows.map((r) => ({ label: norm(r.label || ""), grams: Math.max(1, Math.round(r.grams || 0)) }))
        .filter((r) => r.label && r.grams > 0),
    allowPantry,
    requireAll,
    note: noteText,
  });

  async function getMeal() {
    setErr("");
    setLoading(true);
    try {
      const res = await fetch("/api/plan", { method:"POST", headers: { "Content-Type":"application/json" }, body: JSON.stringify(buildPayload("")) });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to plan");
      setPlan(data);
    } catch (e) { setErr(e.message || String(e)); }
    finally { setLoading(false); }
  }

  async function sendFeedbackNote(text) {
    const note = String(text || "").trim();
    if (!note) return;
    setErr("");
    setLoading(true);
    try {
      const res = await fetch("/api/plan", { method:"POST", headers: { "Content-Type":"application/json" }, body: JSON.stringify(buildPayload(note)) });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to re-plan");
      setPlan(data); setFeedback("");
    } catch (e) { setErr(e.message || String(e)); }
    finally { setLoading(false); }
  }

  function acceptPlan() {
    if (!plan) return;
    const record = { id: uid(), when: Date.now(), mealType, goal, plan: plan.plan, macros: plan.macros, _unused: plan._unused || [] };
    saveMeal(record);
  }

  // ---------- budget (single) ----------
  async function runBudgetPlanner() {
    setBudgetErr("");
    setBudgetLoading(true);
    try {
      const res = await fetch("/api/budget", {
        method: "POST", headers: { "Content-Type":"application/json" },
        body: JSON.stringify({ goal, mealType, budgetGBP: Number(budgetGBP) || 0, allowPantry: !!allowPantryBudget }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Budget planning failed");

      const fromAi = (data?.plan?.ingredients || [])
          .filter((x) => x?.label && !PANTRY.has(norm(x.label)))
          .map((x) => ({ label: norm(x.label), grams: Math.max(1, Math.round(Number(x.grams) || 0)) }));

      setRows(fromAi);
      setPlan(data);
    } catch (e) { setBudgetErr(e?.message || String(e)); }
    finally { setBudgetLoading(false); setPendingBudgetRun(false); }
  }
  function onClickBudgetPlan() {
    if (rows.length > 0) { setBudgetErr("Your ingredient list must be empty to use the Budget Planner."); setPendingBudgetRun(true); return; }
    runBudgetPlanner();
  }
  const clearAndContinueBudget = () => { clearRows(); runBudgetPlanner(); };

  // ---------- range planner ----------
  async function runRangePlanner() {
    setRangeErr(""); setRangeLoading(true);
    try {
      const res = await fetch("/api/budget-range", {
        method: "POST", headers: { "Content-Type":"application/json" },
        body: JSON.stringify({
          goal,
          days: Number(rangeDays) || 7,
          dailyMealTypes: rangeMealTypes,
          totalBudgetGBP: Number(rangeBudget) || 0,
          allowPantry: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Range planning failed");
      setRangeResult(data);

      // Consolidated groceries -> auto-fill rows (require empty first)
      const fromAi = (data?.groceries || []).map((g) => ({ label: norm(g.label), grams: Math.max(1, Math.round(Number(g.grams) || 0)) }));
      setRows(fromAi);
    } catch (e) { setRangeErr(e?.message || String(e)); }
    finally { setRangeLoading(false); setPendingRangeRun(false); }
  }
  function onClickRangePlan() {
    if (rows.length > 0) { setRangeErr("Your ingredient list must be empty to generate a range plan and auto-add groceries."); setPendingRangeRun(true); return; }
    runRangePlanner();
  }
  const clearAndContinueRange = () => { clearRows(); runRangePlanner(); };

  // ---------- reminders ----------
  function remindNow() {
    const groceries = rows.map(r => ({ label: norm(r.label), grams: r.grams }));
    const bodyLines = groceries.map(g => `• ${g.label}${g.grams ? ` — ${Math.round(g.grams)}g` : ""}`).join("\n");
    const title = "Groceries Reminder";

    // 1) ICS download (recurring according to reminderFreq)
    downloadICS(title, bodyLines, reminderFreq);

    // 2) Optional channel dispatch
    if (reminderChannel === "discord" && discordWebhook) {
      sendDiscord(groceries, discordWebhook).catch((e) => alert(`Discord send failed: ${e.message || e}`));
    } else if (reminderChannel === "mailto") {
      const url = buildMailto(groceries, reminderEmailTo || "", "Grocery List");
      window.location.href = url; // open user's mail client with draft
    }
  }

  const totals = plan?.macros?.totals;

  return (
      <main className="min-h-screen p-6 md:p-10 bg-gradient-to-b from-white to-yellow-50 text-gray-900">
        <div className="max-w-6xl mx-auto">
          <header className="flex items-center justify-between mb-6">
            <h1 className="text-3xl font-extrabold">🥗 Goal Meal Builder</h1>
            <a href="/dashboard" className="text-sm border rounded-xl px-3 py-2 hover:bg-gray-50">Open dashboard →</a>
          </header>

          <p className="text-sm text-gray-600 mb-4">
            Build one meal or plan multiple days on a budget. Auto-generate groceries and set reminders.
          </p>

          <div className="grid md:grid-cols-3 gap-6">
            {/* LEFT: inputs */}
            <section className="md:col-span-1 space-y-4">
              {/* Goal & meal type */}
              <div className="rounded-2xl border bg-white p-4">
                <label className="text-sm font-medium">🎯 Goal</label>
                <input className="w-full mt-1 p-2 border rounded-xl" placeholder="e.g. lose weight, gain muscle"
                       value={goal} onChange={(e) => setGoal(e.target.value)} />
              </div>
              <div className="rounded-2xl border bg-white p-4">
                <div className="text-sm font-medium mb-2">🍽️ Meal type</div>
                <div className="flex flex-wrap gap-2">
                  {["Breakfast","Lunch","Dinner","Snack"].map((t) => (
                      <button key={t} onClick={() => setMealType(t)}
                              className={`text-sm border rounded-xl px-3 py-1 ${mealType === t ? "bg-yellow-50 border-yellow-300" : "hover:bg-gray-50"}`}>
                        {t}
                      </button>
                  ))}
                </div>
              </div>

              {/* Ingredients list (manual mode) */}
              <div className="rounded-2xl border bg-white p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium">🧺 Ingredients (label + grams)</span>
                  <div className="flex gap-2">
                    <button onClick={addRow} className="text-xs border rounded px-2 py-1 hover:bg-gray-50">+ add</button>
                    <button onClick={clearRows} className="text-xs border rounded px-2 py-1 hover:bg-gray-50">clear</button>
                  </div>
                </div>

                <div className="space-y-2">
                  {rows.map((r, i) => (
                      <div key={i} className="flex gap-2 items-center">
                        <input className="flex-1 border rounded px-2 py-1 text-sm" placeholder="e.g. salmon"
                               value={r.label} onChange={(e) => setRow(i, "label", e.target.value)} />
                        <input className="w-24 border rounded px-2 py-1 text-sm" placeholder="grams"
                               value={r.grams} onChange={(e) => setRow(i, "grams", e.target.value)} />
                        <button onClick={() => removeRow(i)} className="text-xs border rounded px-2 py-1 hover:bg-gray-50">×</button>
                      </div>
                  ))}
                </div>

                <div className="mt-3 space-y-2 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={allowPantry} onChange={(e) => setAllowPantry(e.target.checked)} />
                    Allow pantry basics (salt, pepper, oil, water, herbs, garlic, lemon juice)
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={requireAll} onChange={(e) => setRequireAll(e.target.checked)} />
                    Require using all my items
                  </label>
                </div>

                <button onClick={getMeal} className="mt-3 w-full rounded-xl border px-3 py-2 text-sm hover:bg-gray-50">
                  {loading ? "Working…" : "Get AI meal"}
                </button>
                {err && <p className="text-xs text-rose-600 mt-2">{err}</p>}
              </div>

              {/* 💷 Budget Planner (single) */}
              <div className="rounded-2xl border bg-white p-4">
                <div className="text-sm font-medium mb-2">💷 Budget Planner (single)</div>
                <div className="flex items-center gap-2 mb-2">
                  <label className="text-sm">Budget (£)</label>
                  <input className="w-28 border rounded px-2 py-1 text-sm" type="number" min="1" step="0.5"
                         value={budgetGBP} onChange={(e) => setBudgetGBP(Number(e.target.value) || 0)} />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={allowPantryBudget} onChange={(e) => setAllowPantryBudget(e.target.checked)} />
                  Allow pantry basics
                </label>
                <button onClick={onClickBudgetPlan} className="mt-3 w-full rounded-xl border px-3 py-2 text-sm hover:bg-yellow-50">
                  {budgetLoading ? "Planning…" : "AI Budget Plan"}
                </button>
                {budgetErr && (
                    <div className="mt-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-2">
                      {budgetErr}
                      {pendingBudgetRun && (
                          <div className="mt-2">
                            <button onClick={() => { clearAndContinueBudget(); }} className="text-xs border rounded px-2 py-1 hover:bg-rose-50">
                              Clear list & continue
                            </button>
                          </div>
                      )}
                    </div>
                )}
              </div>

              {/* 🗓️ Range Planner (multi-day) */}
              <div className="rounded-2xl border bg-white p-4">
                <div className="text-sm font-medium mb-2">🗓️ Range Planner</div>
                <div className="flex items-center gap-2">
                  <label className="text-sm">Days</label>
                  <select className="border rounded px-2 py-1 text-sm" value={rangeDays}
                          onChange={(e) => setRangeDays(Number(e.target.value))}>
                    <option value={3}>3</option>
                    <option value={7}>7</option>
                  </select>
                  <label className="text-sm ml-3">Total Budget (£)</label>
                  <input className="w-28 border rounded px-2 py-1 text-sm" type="number" min="1" step="1"
                         value={rangeBudget} onChange={(e) => setRangeBudget(Number(e.target.value) || 0)} />
                </div>
                <div className="mt-2 text-xs">
                  Meals per day:
                  <div className="flex gap-2 mt-1 flex-wrap">
                    {["Breakfast","Lunch","Dinner","Snack"].map(m => {
                      const active = rangeMealTypes.includes(m);
                      return (
                          <button key={m} onClick={() => {
                            setRangeMealTypes(prev => active ? prev.filter(x => x !== m) : [...prev, m]);
                          }} className={`text-xs border rounded px-2 py-1 ${active ? "bg-yellow-50 border-yellow-300" : "hover:bg-gray-50"}`}>
                            {m}
                          </button>
                      );
                    })}
                  </div>
                </div>
                <button onClick={onClickRangePlan} className="mt-3 w-full rounded-xl border px-3 py-2 text-sm hover:bg-yellow-50">
                  {rangeLoading ? "Planning…" : "AI Range Plan"}
                </button>
                {rangeErr && (
                    <div className="mt-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-2">
                      {rangeErr}
                      {pendingRangeRun && (
                          <div className="mt-2">
                            <button onClick={() => { clearAndContinueRange(); }} className="text-xs border rounded px-2 py-1 hover:bg-rose-50">
                              Clear list & continue
                            </button>
                          </div>
                      )}
                    </div>
                )}
                {rangeResult?.summary && (
                    <p className="text-[11px] text-gray-600 mt-2">
                      Range total £{rangeResult.summary.estimatedTotalGBP?.toFixed(2)} · avg/day £{rangeResult.summary.avgPerDayGBP?.toFixed(2)}
                    </p>
                )}
              </div>

              {/* 🔔 Reminders */}
              <div className="rounded-2xl border bg-white p-4">
                <div className="text-sm font-medium mb-2">🔔 Grocery Reminders</div>
                <div className="flex items-center gap-2">
                  <label className="text-sm">Repeat</label>
                  <select className="border rounded px-2 py-1 text-sm" value={reminderFreq}
                          onChange={(e) => setReminderFreq(e.target.value)}>
                    <option value="3d">Every 3 days</option>
                    <option value="7d">Every 7 days</option>
                    <option value="none">One-time</option>
                  </select>
                </div>
                <div className="flex items-center gap-2 mt-2">
                  <label className="text-sm">Send via</label>
                  <select className="border rounded px-2 py-1 text-sm" value={reminderChannel}
                          onChange={(e) => setReminderChannel(e.target.value)}>
                    <option value="discord">Discord Webhook</option>
                    <option value="mailto">Email draft</option>
                    <option value="none">Just Calendar (.ics)</option>
                  </select>
                </div>
                {reminderChannel === "discord" && (
                    <input className="mt-2 w-full border rounded px-2 py-1 text-sm" placeholder="Discord Webhook URL"
                           value={discordWebhook} onChange={(e) => setDiscordWebhook(e.target.value)} />
                )}
                {reminderChannel === "mailto" && (
                    <input className="mt-2 w-full border rounded px-2 py-1 text-sm" placeholder="Email address"
                           value={reminderEmailTo} onChange={(e) => setReminderEmailTo(e.target.value)} />
                )}
                <button onClick={remindNow} className="mt-3 w-full rounded-xl border px-3 py-2 text-sm hover:bg-yellow-50">
                  Create Reminder(s)
                </button>
                <p className="text-[11px] text-gray-500 mt-2">
                  • Downloads a Calendar (.ics) you can add to Apple/Google Calendar<br/>
                  • Optionally pushes the list to Discord or opens an email draft
                </p>
              </div>
            </section>

            {/* RIGHT: single plan preview */}
            <section className="md:col-span-2">
              <div className="rounded-2xl border bg-white p-4">
                <div className="flex items-center justify-between mb-2">
                  <h2 className="font-semibold">AI plan</h2>
                  <span className="text-xs border px-2 py-1 rounded-full">{mealType}</span>
                </div>

                {!!(plan?._unused?.length) && (
                    <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-1 mb-2">
                      Unused items: {plan._unused.join(", ")}
                    </div>
                )}

                {plan ? (
                    <>
                      <div className="text-lg font-semibold">{plan.plan?.title || "Meal"}</div>
                      {plan.plan?.why && <p className="text-sm text-gray-600 mb-2">{plan.plan.why}</p>}

                      <div className="grid sm:grid-cols-2 gap-3">
                        {(plan.plan?.ingredients || []).map((p, i) => (
                            <div key={i} className="border rounded-xl px-3 py-2 text-sm">
                              {p.label} · {Math.round(p.grams)}g
                              {typeof p.estimatedCostGBP === "number" && (
                                  <span className="text-xs text-gray-500"> · £{Number(p.estimatedCostGBP).toFixed(2)}</span>
                              )}
                            </div>
                        ))}
                      </div>

                      {(plan.plan?.steps || []).length > 0 && (
                          <div className="mt-3">
                            <div className="text-sm font-medium mb-1">Steps</div>
                            <ol className="list-decimal list-inside text-sm text-gray-800 space-y-1">
                              {plan.plan.steps.map((s, i) => (<li key={i}>{s}</li>))}
                            </ol>
                          </div>
                      )}

                      {plan?.macros?.totals && (
                          <div className="mt-4 p-3 rounded-xl border bg-gray-50 text-sm">
                            <div className="font-semibold mb-1">Estimated macros</div>
                            🔢 {Math.round(plan.macros.totals.kcal)} kcal · 💪 {Math.round(plan.macros.totals.protein)} g protein · 🍞 {Math.round(plan.macros.totals.carbs)} g carbs · 🥑 {Math.round(plan.macros.totals.fat)} g fat
                          </div>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button onClick={acceptPlan} className="text-sm border rounded-xl px-3 py-1 hover:bg-green-50" title="Save to dashboard">Accept ✅</button>
                        <button onClick={() => sendFeedbackNote("Please change it.")} className="text-sm border rounded-xl px-3 py-1 hover:bg-rose-50">Reject ❌</button>
                        {REJECT_CHIPS.map((c) => (
                            <button key={c} onClick={() => sendFeedbackNote(c)} className="text-xs border rounded-xl px-2 py-1 hover:bg-gray-50" title="Send as feedback">
                              {c}
                            </button>
                        ))}
                      </div>
                    </>
                ) : (
                    <p className="text-sm text-gray-500">No plan yet. Enter items, use Budget Planner, or use Range Planner.</p>
                )}
              </div>

              {/* Range plan summary preview */}
              {rangeResult?.days && (
                  <div className="rounded-2xl border bg-white p-4 mt-4">
                    <h2 className="font-semibold mb-2">📅 Planned Days</h2>
                    <div className="grid sm:grid-cols-2 gap-3">
                      {rangeResult.days.slice(0, 6).map((d, i) => (
                          <div key={i} className="border rounded-xl px-3 py-2 text-sm">
                            <div className="font-medium">{d.date} · {d.mealType}</div>
                            <div>{d.plan.title}</div>
                            <div className="text-xs text-gray-500">£{d.budget.estimatedTotalGBP?.toFixed(2)}</div>
                          </div>
                      ))}
                    </div>
                    <div className="text-xs text-gray-600 mt-2">
                      Total £{rangeResult.summary.estimatedTotalGBP?.toFixed(2)} · avg/day £{rangeResult.summary.avgPerDayGBP?.toFixed(2)}
                    </div>
                  </div>
              )}

              <p className="text-[11px] text-gray-500 mt-3">
                Using your listed ingredients {allowPantry ? "+ pantry basics" : ""}{requireAll ? " · all items required." : "."}
              </p>
            </section>
          </div>
        </div>
      </main>
  );
}
