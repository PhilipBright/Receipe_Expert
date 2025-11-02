// app/lib/export.ts
export type Meal = {
    id: string;
    when: number; // epoch ms
    mealType: "Breakfast" | "Lunch" | "Dinner" | "Snack";
    goal: string;
    plan?: {
        title?: string;
        why?: string;
        ingredients?: { label: string; grams: number }[];
        steps?: string[];
    };
    macros?: {
        totals?: { kcal: number; protein: number; carbs: number; fat: number };
    };
    _unused?: string[];
};

function downloadBlob(filename: string, blob: Blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

function safe(s: string) {
    return (s || "").replace(/\r?\n/g, " ").trim();
}

export function exportMealsJSON(meals: Meal[], filename = "lifely-meals.json") {
    const blob = new Blob([JSON.stringify(meals, null, 2)], { type: "application/json" });
    downloadBlob(filename, blob);
}

export function exportMealsCSV(meals: Meal[], filename = "lifely-meals.csv") {
    const header = [
        "id",
        "when_iso",
        "mealType",
        "goal",
        "title",
        "why",
        "kcal",
        "protein_g",
        "carbs_g",
        "fat_g",
        "ingredients", // "label:grams|label:grams"
    ];

    const rows = meals.map((m) => {
        const whenIso = new Date(m.when).toISOString();
        const t = m.macros?.totals || { kcal: 0, protein: 0, carbs: 0, fat: 0 };
        const ing = (m.plan?.ingredients || [])
            .map((i) => `${i.label}:${Math.round(i.grams)}g`)
            .join("|");
        return [
            m.id,
            whenIso,
            m.mealType,
            safe(m.goal),
            safe(m.plan?.title || ""),
            safe(m.plan?.why || ""),
            String(Math.round(t.kcal || 0)),
            String(Math.round(t.protein || 0)),
            String(Math.round(t.carbs || 0)),
            String(Math.round(t.fat || 0)),
            safe(ing),
        ];
    });

    const csv = [header, ...rows]
        .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
        .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    downloadBlob(filename, blob);
}

export function exportMealsMarkdown(meals: Meal[], filename = "lifely-meals.md") {
    const lines: string[] = [];
    lines.push(`# Lifely — Saved Meals`);
    lines.push("");
    for (const m of meals) {
        const t = m.macros?.totals || { kcal: 0, protein: 0, carbs: 0, fat: 0 };
        lines.push(`## ${m.plan?.title || "Meal"} (${m.mealType})`);
        lines.push(`- **When:** ${new Date(m.when).toISOString()}`);
        lines.push(`- **Goal:** ${m.goal}`);
        lines.push(`- **Why:** ${m.plan?.why || "-"}`);
        lines.push(
            `- **Totals:** 🔢 ${Math.round(t.kcal)} kcal · 💪 ${Math.round(t.protein)} g · 🍞 ${Math.round(
                t.carbs
            )} g · 🥑 ${Math.round(t.fat)} g`
        );
        const ings = m.plan?.ingredients || [];
        if (ings.length) {
            lines.push("");
            lines.push(`**Ingredients**`);
            for (const i of ings) {
                lines.push(`- ${i.label} · ${Math.round(i.grams)} g`);
            }
        }
        if (m._unused?.length) {
            lines.push("");
            lines.push(`> Unused: ${m._unused.join(", ")}`);
        }
        lines.push("");
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    downloadBlob(filename, blob);
}

// Client-only: take PNG of any element by id using html2canvas (dynamic import)
export async function exportPNGByElementId(elementId: string, filename = "lifely-dashboard.png") {
    if (typeof window === "undefined") return;
    const el = document.getElementById(elementId);
    if (!el) throw new Error(`Element #${elementId} not found`);
    const html2canvas = (await import("html2canvas")).default;
    const canvas = await html2canvas(el, {
        backgroundColor: "#ffffff",
        scale: window.devicePixelRatio || 2,
    });
    canvas.toBlob((blob) => {
        if (!blob) return;
        downloadBlob(filename, blob);
    });
}

/**
 * Export to Excel (.xlsx) using SheetJS.
 * - Sheet "Meals": 1 row per meal (totals + meta)
 * - Sheet "Ingredients": 1 row per ingredient, linked by meal_id
 */
export async function exportMealsXLSX(meals: Meal[], filename = "lifely-meals.xlsx") {
    const XLSX = await import("xlsx");

    const header = [
        "id",
        "when_iso",
        "mealType",
        "goal",
        "title",
        "why",
        "kcal",
        "protein_g",
        "carbs_g",
        "fat_g",
        "ingredients",
    ];

    const rows = meals.map((m) => {
        const whenIso = new Date(m.when).toISOString();
        const t = m.macros?.totals || { kcal: 0, protein: 0, carbs: 0, fat: 0 };
        const ing = (m.plan?.ingredients || [])
            .map((i) => `${i.label}:${Math.round(i.grams)}g`)
            .join("|");
        return [
            m.id,
            whenIso,
            m.mealType,
            safe(m.goal),
            safe(m.plan?.title || ""),
            safe(m.plan?.why || ""),
            Math.round(t.kcal || 0),
            Math.round(t.protein || 0),
            Math.round(t.carbs || 0),
            Math.round(t.fat || 0),
            safe(ing),
        ];
    });

    const wsMeals = XLSX.utils.aoa_to_sheet([header, ...rows]);
    wsMeals["!cols"] = header.map((h) => ({ wch: Math.max(12, String(h).length + 2) }));

    const ingHeader = ["meal_id", "when_iso", "mealType", "title", "ingredient", "grams"];
    const ingRows = meals.flatMap((m) => {
        const whenIso = new Date(m.when).toISOString();
        const title = m.plan?.title || "";
        return (m.plan?.ingredients || []).map((i) => [
            m.id,
            whenIso,
            m.mealType,
            safe(title),
            i.label,
            Math.round(i.grams),
        ]);
    });
    const wsIngs = XLSX.utils.aoa_to_sheet([ingHeader, ...ingRows]);
    wsIngs["!cols"] = ingHeader.map((h) => ({ wch: Math.max(10, String(h).length + 2) }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsMeals, "Meals");
    XLSX.utils.book_append_sheet(wb, wsIngs, "Ingredients");

    const arrayBuf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    const blob = new Blob([arrayBuf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    downloadBlob(filename, blob);
}
