// app/dashboard/page.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { loadMeals, deleteMeal, clearMeals } from "../lib/storage";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import {
    exportMealsJSON,
    exportMealsCSV,
    exportMealsMarkdown,
    exportPNGByElementId,
    exportMealsXLSX, // ⬅️ Excel exporter
} from "../lib/export";

type Meal = ReturnType<typeof loadMeals>[number];

export default function Dashboard() {
    // ✅ never read localStorage during SSR
    const [meals, setMeals] = useState<Meal[]>([]);
    const [filter, setFilter] = useState<"All" | "Breakfast" | "Lunch" | "Dinner" | "Snack">("All");

    // ✅ for hydration safety (charts + locale dates)
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);

    // ✅ missing states
    const [chat, setChat] = useState<{ input: string; reply: string }>({ input: "", reply: "" });
    const [loading, setLoading] = useState(false);

    async function askAI() {
        try {
            setLoading(true);
            const res = await fetch("/api/dashboardai", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ history: meals, prompt: chat.input }),
            });
            const data = await res.json();
            setChat((c) => ({ ...c, reply: data?.reply ?? "No response." }));
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e ?? "Something went wrong.");
            setChat((c) => ({ ...c, reply: msg }));
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        setMeals(loadMeals());
        const onStorage = (e: StorageEvent) => {
            if (e.key === "lifely.meals.v1") setMeals(loadMeals());
        };
        window.addEventListener("storage", onStorage);
        return () => window.removeEventListener("storage", onStorage);
    }, []);

    const filtered = useMemo(
        () => (filter === "All" ? meals : meals.filter((m) => m.mealType === filter)),
        [filter, meals]
    );

    const totals = useMemo(() => {
        const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
        for (const m of filtered) {
            const x = m.macros?.totals || {};
            t.kcal += x.kcal || 0;
            t.protein += x.protein || 0;
            t.carbs += x.carbs || 0;
            t.fat += x.fat || 0;
        }
        return t;
    }, [filtered]);

    // ✅ render deterministic date to avoid hydration mismatches
    const fmtDate = (ts: number) => {
        if (!mounted) return ""; // empty on SSR; filled after mount
        try {
            return new Intl.DateTimeFormat("en-GB", {
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
                timeZone: "UTC",
            }).format(new Date(ts));
        } catch {
            return new Date(ts).toISOString().slice(0, 16).replace("T", " ");
        }
    };

    return (
        <main className="min-h-screen p-6 md:p-10 bg-gradient-to-b from-white to-yellow-50 text-gray-900">
            <div className="max-w-6xl mx-auto">
                <header className="flex justify-between mb-6">
                    <h1 className="text-3xl font-extrabold">📊 Meal Dashboard</h1>
                    <Link href="/" className="text-sm border rounded-xl px-3 py-2 hover:bg-gray-50">
                        ← Back
                    </Link>
                </header>

                {/* Wrap exportable section */}
                <div id="dashboard-export" className="rounded-2xl border bg-white p-4 mb-6">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm">Filter:</span>
                        {(["All", "Breakfast", "Lunch", "Dinner", "Snack"] as const).map((t) => (
                            <button
                                key={t}
                                onClick={() => setFilter(t)}
                                className={`text-sm border rounded-xl px-3 py-1 ${
                                    filter === t ? "bg-yellow-50 border-yellow-300" : "hover:bg-gray-50"
                                }`}
                            >
                                {t}
                            </button>
                        ))}

                        <div className="ml-auto flex flex-wrap gap-2">
                            {/* Export buttons (global / filtered) */}
                            <button
                                onClick={() => exportMealsJSON(filtered)}
                                className="text-sm border rounded-xl px-3 py-1 hover:bg-gray-50"
                            >
                                Export JSON
                            </button>
                            <button
                                onClick={() => exportMealsCSV(filtered)}
                                className="text-sm border rounded-xl px-3 py-1 hover:bg-gray-50"
                            >
                                Export CSV
                            </button>
                            <button
                                onClick={() => exportMealsMarkdown(filtered)}
                                className="text-sm border rounded-xl px-3 py-1 hover:bg-gray-50"
                            >
                                Export Markdown
                            </button>
                            <button
                                onClick={() => exportMealsXLSX(filtered)}
                                className="text-sm border rounded-xl px-3 py-1 hover:bg-gray-50"
                            >
                                Export Excel
                            </button>
                            <button
                                onClick={() => exportPNGByElementId("dashboard-export")}
                                className="text-sm border rounded-xl px-3 py-1 hover:bg-gray-50"
                            >
                                Export PNG
                            </button>
                            <button
                                onClick={() => window.print()}
                                className="text-sm border rounded-xl px-3 py-1 hover:bg-gray-50"
                            >
                                Print / PDF
                            </button>
                            <button
                                onClick={() => {
                                    clearMeals();
                                    setMeals([]);
                                }}
                                className="text-sm border rounded-xl px-3 py-1 hover:bg-red-50"
                            >
                                Clear all
                            </button>
                        </div>
                    </div>

                    {/* Chart only after mount */}
                    {mounted && (
                        <div className="h-64 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart
                                    data={filtered.map((m) => ({
                                        name: new Date(m.when).toISOString().slice(0, 10),
                                        kcal: Math.round(m.macros?.totals?.kcal || 0),
                                        protein: Math.round(m.macros?.totals?.protein || 0),
                                    }))}
                                >
                                    <XAxis dataKey="name" />
                                    <YAxis />
                                    <Tooltip />
                                    <Bar dataKey="kcal" fill="#facc15" />
                                    <Bar dataKey="protein" fill="#84cc16" />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    )}
                </div>

                {/* AI Chat */}
                <div className="border rounded-2xl bg-white p-4 mb-6">
                    <h2 className="font-semibold mb-2">🧠 AI Coach</h2>
                    <textarea
                        value={chat.input}
                        onChange={(e) => setChat({ ...chat, input: e.target.value })}
                        placeholder="Ask about your progress, e.g., 'How was my protein this week?'"
                        className="w-full border rounded-xl p-2 text-sm mb-2"
                        rows={2}
                    />
                    <button
                        onClick={askAI}
                        disabled={loading}
                        className="w-full border rounded-xl px-3 py-2 text-sm hover:bg-yellow-50"
                    >
                        {loading ? "Analyzing..." : "Ask Coach"}
                    </button>
                    {chat.reply && (
                        <p className="text-sm text-gray-800 mt-2">
                            <span className="font-semibold">AI:</span> {chat.reply}
                        </p>
                    )}
                </div>

                {filtered.length === 0 ? (
                    <p className="text-sm text-gray-600 mt-6">No saved meals yet. Go accept a plan first.</p>
                ) : (
                    <div className="grid sm:grid-cols-2 gap-4 mt-6">
                        {filtered.map((m) => (
                            <div key={m.id} className="border rounded-2xl p-4 bg-white">
                                <div className="flex justify-between items-start gap-2">
                                    <div>
                                        <div className="font-semibold">{m.plan?.title || "Meal"}</div>
                                        <div className="text-xs text-gray-500">
                                            {fmtDate(m.when)} · {m.mealType} · Goal: {m.goal}
                                        </div>
                                    </div>
                                    <div className="flex gap-2">
                                        {/* Per-meal export buttons */}
                                        <button
                                            onClick={() => exportMealsXLSX([m], `${m.plan?.title || "meal"}-${m.id}.xlsx`)}
                                            className="text-xs border rounded px-2 py-1 hover:bg-gray-50"
                                            title="Export only this meal to Excel"
                                        >
                                            Export Meal (XLSX)
                                        </button>
                                        <button
                                            onClick={() => {
                                                deleteMeal(m.id);
                                                setMeals(loadMeals());
                                            }}
                                            className="text-xs border rounded px-2 py-1 hover:bg-gray-50"
                                        >
                                            Delete
                                        </button>
                                    </div>
                                </div>

                                <p className="text-sm text-gray-700 mt-1">{m.plan?.why}</p>

                                <div className="grid grid-cols-2 gap-1 mt-2 text-xs">
                                    {(m.plan?.ingredients || []).map((ing, i) => (
                                        <div key={i} className="border rounded px-2 py-1">
                                            {ing.label} · {Math.round(ing.grams)}g
                                        </div>
                                    ))}
                                </div>

                                {m.macros?.totals && (
                                    <div className="mt-3 p-2 rounded-xl border bg-gray-50 text-sm">
                                        🔢 {Math.round(m.macros.totals.kcal)} kcal · 💪 {Math.round(m.macros.totals.protein)} g · 🍞{" "}
                                        {Math.round(m.macros.totals.carbs)} g · 🥑 {Math.round(m.macros.totals.fat)} g
                                    </div>
                                )}

                                {!!(m._unused || []).length && (
                                    <div className="mt-2 text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-1 inline-block">
                                        Unused: {m._unused.join(", ")}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </main>
    );
}
