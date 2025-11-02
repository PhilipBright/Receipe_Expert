import { NextResponse } from "next/server";

const BASE = "https://api.calorieninjas.com/v1/nutrition";

type MacroRow = {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    vitC: number; // placeholder (CalorieNinjas often doesn’t include Vit C)
};

async function fetchPer100(name: string): Promise<MacroRow | null> {
    const key = process.env.NUTRITION_API_KEY;
    if (!key) throw new Error("Missing NUTRITION_API_KEY");
    const query = `100g ${name.replaceAll("_", " ")}`;

    const res = await fetch(`${BASE}?query=${encodeURIComponent(query)}`, {
        headers: { "X-Api-Key": key },
        cache: "no-store",
    });
    if (!res.ok) {
        const msg = await res.text().catch(() => res.statusText);
        throw new Error(`Nutrition API error: ${res.status} ${msg}`);
    }

    const data = await res.json();
    const it = data?.items?.[0];
    if (!it) return null;

    return {
        kcal: +it.calories.toFixed(1),
        protein: +it.protein_g.toFixed(1),
        carbs: +it.carbohydrates_total_g.toFixed(1),
        fat: +it.fat_g.toFixed(1),
        vitC: 0, // set 0 for now; switch API if you need real Vit C
    };
}

export async function POST(req: Request) {
    try {
        const body = await req.json();
        const items: string[] = Array.from(new Set(body?.items || [])).filter(Boolean);

        const pairs = await Promise.all(
            items.map(async (name) => {
                try {
                    const row = await fetchPer100(name);
                    return row ? [name, row] : null;
                } catch {
                    return null;
                }
            })
        );

        return NextResponse.json({ db: Object.fromEntries(pairs.filter(Boolean) as any) });
    } catch (e: any) {
        return NextResponse.json({ error: String(e?.message || e) }, { status: 500 });
    }
}
