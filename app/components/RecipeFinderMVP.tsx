"use client";
import React, { useMemo, useState, useEffect } from "react";

/* --------------------------------- Types ---------------------------------- */
type Ingredient = { name: string; g: number };
type Recipe = {
  id: string;
  title: string;
  ingredients: Ingredient[];
  tags: string[];
  steps?: string[];
};
type Macros = { kcal: number; protein: number; carbs: number; fat: number; vitC: number };
type MacroRow = { kcal: number; protein: number; carbs: number; fat: number; vitC: number };

/* ------------------------------ Helper funcs ------------------------------ */
const norm = (s: string) => s.toLowerCase();
const keyify = (s: string) => norm(s).replaceAll(" ", "_");

/** Compute macros using a dynamic per-100g DB */
function calcNutrition(
    ingredients: Ingredient[],
    db: Record<string, MacroRow>
): Macros {
  return ingredients.reduce<Macros>(
      (acc, { name, g }) => {
        const row = db?.[name];
        if (!row) return acc;
        const f = g / 100;
        acc.kcal += row.kcal * f;
        acc.protein += row.protein * f;
        acc.carbs += row.carbs * f;
        acc.fat += row.fat * f;
        acc.vitC += row.vitC * f;
        return acc;
      },
      { kcal: 0, protein: 0, carbs: 0, fat: 0, vitC: 0 }
  );
}

function scoreRecipe({
                       recipe,
                       goal,
                       prefs,
                       db,
                     }: {
  recipe: Recipe;
  goal: string;
  prefs: string[];
  db: Record<string, MacroRow>;
}) {
  const nutrition = calcNutrition(recipe.ingredients, db);
  const prefSet = new Set(prefs);
  const ingredients = recipe.ingredients.map((x) => x.name);
  const prefMatches = ingredients.reduce(
      (s, ing) => (prefSet.has(keyify(ing)) ? s + 1 : s),
      0
  );

  let goalScore = 0;
  const g = norm(goal);
  if (g.includes("lose") || g.includes("weight")) {
    goalScore += Math.max(0, 500 - nutrition.kcal) / 20;
    goalScore += Math.min(nutrition.protein, 40);
  }
  if (g.includes("vitamin c") || g.includes("immune")) {
    goalScore += Math.min(nutrition.vitC, 150) * 1.2;
  }
  if (g.includes("muscle") || g.includes("protein") || g.includes("bulk")) {
    goalScore += nutrition.protein * 2;
  }

  const kcalPenalty = Math.max(0, nutrition.kcal - 750) / 10;
  const score = goalScore + prefMatches * 25 - kcalPenalty;

  return { score, nutrition, prefMatches };
}

/** Text-match score (case-insensitive) across title, tags, ingredients */
function textMatchScore(recipe: Recipe, terms: string[]): number {
  if (!terms.length) return 0;
  const title = norm(recipe.title);
  const tags = recipe.tags.map(norm);
  const ingNames = recipe.ingredients.map((i) => norm(i.name));

  let s = 0;
  for (const t of terms) {
    if (!t) continue;
    if (title.includes(t)) s += 3; // title weight
    if (tags.some((tag) => tag.includes(t))) s += 2; // tag weight
    if (ingNames.some((nm) => nm.includes(t))) s += 2; // ingredient weight
  }
  return s;
}

/* --------------------------------- Recipes ---------------------------------
   Keep this list as-is. We’ll fetch macros from the API based on these names. */
const RECIPES: Recipe[] = [
  { id: "apple_oat_bowl", title: "🍎 Apple Cinnamon Oat Bowl", ingredients: [
      { name: "oats", g: 60 }, { name: "apple", g: 120 }, { name: "greek_yogurt", g: 100 }], tags: ["breakfast","high-fiber"] },
  { id: "banana_protein_smoothie", title: "🍌 Banana Protein Smoothie", ingredients: [
      { name: "banana", g: 120 }, { name: "almond_milk", g: 250 }, { name: "greek_yogurt", g: 150 }], tags: ["drink","post-workout"] },
  { id: "citrus_power_salad", title: "🍊 Citrus Power Salad", ingredients: [
      { name: "orange", g: 150 }, { name: "spinach", g: 80 }, { name: "bell_pepper", g: 80 }, { name: "avocado", g: 50 }], tags: ["lunch","high-vitC","vegetarian"] },
  { id: "chicken_quinoa_bowl", title: "🍗 Chicken & Quinoa Bowl", ingredients: [
      { name: "chicken_breast", g: 150 }, { name: "quinoa", g: 185 }, { name: "broccoli", g: 120 }, { name: "olive_oil", g: 10 }], tags: ["lunch","high-protein"] },
  { id: "salmon_broccoli_rice", title: "🐟 Salmon, Broccoli & Brown Rice", ingredients: [
      { name: "salmon", g: 160 }, { name: "broccoli", g: 130 }, { name: "brown_rice", g: 150 }], tags: ["dinner","omega-3","balanced"] },
  { id: "tofu_stirfry", title: "🥦 Tofu Stir-fry with Peppers", ingredients: [
      { name: "tofu", g: 200 }, { name: "bell_pepper", g: 120 }, { name: "spinach", g: 80 }, { name: "olive_oil", g: 10 }], tags: ["vegan","protein","high-vitC"] },
  { id: "turkey_kale_salad", title: "🦃 Turkey & Kale Protein Salad", ingredients: [
      { name: "turkey", g: 150 }, { name: "kale", g: 90 }, { name: "tomato", g: 100 }, { name: "olive_oil", g: 10 }], tags: ["high-protein","low-cal"] },
  { id: "tuna_chickpea_bowl", title: "🐟 Tuna & Chickpea Bowl", ingredients: [
      { name: "tuna", g: 150 }, { name: "chickpeas", g: 150 }, { name: "tomato", g: 100 }], tags: ["protein","fiber"] },
  { id: "lentil_sweetpotato_stew", title: "🍠 Lentil & Sweet Potato Stew", ingredients: [
      { name: "lentils", g: 200 }, { name: "sweet_potato", g: 160 }, { name: "spinach", g: 80 }], tags: ["vegan","comfort","fiber"] },
  { id: "kiwi_strawberry_yogurt", title: "🥝🍓 Kiwi-Strawberry Yogurt Cup", ingredients: [
      { name: "kiwi", g: 120 }, { name: "strawberry", g: 120 }, { name: "greek_yogurt", g: 160 }], tags: ["snack","high-vitC","protein"] },
  { id: "avocado_egg_toast", title: "🥑🍳 Avocado & Egg Toast", ingredients: [
      { name: "avocado", g: 70 }, { name: "egg", g: 60 }], tags: ["breakfast","balanced"] },
  { id: "protein_scramble", title: "🍳 Protein Scramble (Egg + Turkey + Spinach)", ingredients: [
      { name: "egg", g: 120 }, { name: "turkey", g: 100 }, { name: "spinach", g: 80 }], tags: ["breakfast","high-protein","low-carb"] },
  { id: "broccoli_egg_fried_rice", title: "🍚 Broccoli & Egg Fried Rice (Light)", ingredients: [
      { name: "brown_rice", g: 180 }, { name: "egg", g: 100 }, { name: "broccoli", g: 120 }, { name: "olive_oil", g: 8 }], tags: ["comfort","balanced"] },
  { id: "tuna_avocado_salad", title: "🥑🐟 Tuna-Avocado Salad", ingredients: [
      { name: "tuna", g: 150 }, { name: "avocado", g: 80 }, { name: "tomato", g: 120 }, { name: "spinach", g: 60 }], tags: ["high-protein","low-carb"] },
  { id: "kale_chickpea_power", title: "💪 Kale & Chickpea Power Bowl", ingredients: [
      { name: "kale", g: 100 }, { name: "chickpeas", g: 180 }, { name: "tomato", g: 100 }, { name: "olive_oil", g: 8 }], tags: ["vegan","fiber"] },
  { id: "quinoa_lentil_protein", title: "🥣 Quinoa + Lentil Protein Bowl", ingredients: [
      { name: "quinoa", g: 185 }, { name: "lentils", g: 180 }, { name: "spinach", g: 80 }], tags: ["vegetarian","high-protein"] },
  { id: "orange_chicken_salad", title: "🍗🍊 Orange Chicken Spinach Salad", ingredients: [
      { name: "chicken_breast", g: 150 }, { name: "orange", g: 120 }, { name: "spinach", g: 90 }, { name: "olive_oil", g: 6 }], tags: ["fresh","high-protein","high-vitC"] },
  { id: "berry_oat_parfait", title: "🍓 Berry-Oat Greek Yogurt Parfait", ingredients: [
      { name: "strawberry", g: 140 }, { name: "oats", g: 40 }, { name: "greek_yogurt", g: 200 }], tags: ["snack","protein"] },
  { id: "sweetpotato_salmon_bake", title: "🔥 Sweet Potato & Salmon Traybake", ingredients: [
      { name: "salmon", g: 170 }, { name: "sweet_potato", g: 200 }, { name: "broccoli", g: 120 }, { name: "olive_oil", g: 8 }], tags: ["dinner","omega-3","balanced"] },
  { id: "turkey_tomato_rice", title: "🍅 Turkey-Tomato Brown Rice Skillet", ingredients: [
      { name: "turkey", g: 170 }, { name: "brown_rice", g: 180 }, { name: "tomato", g: 140 }], tags: ["meal-prep","high-protein"] },
  { id: "tofu_quinoa_kale", title: "🌱 Tofu, Quinoa & Kale Bowl", ingredients: [
      { name: "tofu", g: 220 }, { name: "quinoa", g: 185 }, { name: "kale", g: 100 }], tags: ["vegan","protein"] },
  { id: "banana_oat_pancake_cup", title: "🥞 Banana-Oat Protein Cup", ingredients: [
      { name: "banana", g: 120 }, { name: "oats", g: 50 }, { name: "egg", g: 60 }], tags: ["breakfast","high-fiber"] },
  { id: "kiwi_banana_smoothie", title: "🥝🍌 Kiwi-Banana Smoothie", ingredients: [
      { name: "kiwi", g: 120 }, { name: "banana", g: 100 }, { name: "greek_yogurt", g: 120 }, { name: "almond_milk", g: 200 }], tags: ["drink","high-vitC"] },
  { id: "spinach_chickpea_saute", title: "🥬 Spinach-Chickpea Sauté", ingredients: [
      { name: "spinach", g: 120 }, { name: "chickpeas", g: 200 }, { name: "olive_oil", g: 8 }, { name: "tomato", g: 80 }], tags: ["vegan","fiber"] },
  { id: "apple_spinach_salad", title: "🍏 Apple & Spinach Crunch Salad", ingredients: [
      { name: "apple", g: 140 }, { name: "spinach", g: 90 }, { name: "greek_yogurt", g: 80 }], tags: ["lunch","fresh"] },
  { id: "chicken_spinach_tomato", title: "🍗 Chicken, Spinach & Tomato Plate", ingredients: [
      { name: "chicken_breast", g: 160 }, { name: "spinach", g: 100 }, { name: "tomato", g: 120 }, { name: "olive_oil", g: 8 }], tags: ["dinner","high-protein"] },
  { id: "quinoa_broccoli_bowl", title: "🥦 Quinoa-Broccoli Power Bowl", ingredients: [
      { name: "quinoa", g: 185 }, { name: "broccoli", g: 140 }, { name: "olive_oil", g: 8 }], tags: ["vegetarian","fiber"] },
  { id: "egg_tomato_scramble", title: "🍅 Egg & Tomato Scramble", ingredients: [
      { name: "egg", g: 120 }, { name: "tomato", g: 140 }], tags: ["breakfast","quick"] },
  { id: "tuna_quinoa_salad", title: "🐟 Tuna-Quinoa Salad", ingredients: [
      { name: "tuna", g: 150 }, { name: "quinoa", g: 160 }, { name: "spinach", g: 80 }, { name: "tomato", g: 100 }], tags: ["high-protein","balanced"] },
  { id: "tofu_tomato_kale", title: "🌱 Tofu, Tomato & Kale Stir", ingredients: [
      { name: "tofu", g: 220 }, { name: "tomato", g: 120 }, { name: "kale", g: 100 }, { name: "olive_oil", g: 8 }], tags: ["vegan","protein"] },
  { id: "lentil_tomato_stew", title: "🍲 Lentil-Tomato Stew", ingredients: [
      { name: "lentils", g: 220 }, { name: "tomato", g: 160 }, { name: "spinach", g: 80 }], tags: ["vegan","comfort"] },
  { id: "avocado_tuna_rice", title: "🥑 Tuna-Avocado Brown Rice Bowl", ingredients: [
      { name: "brown_rice", g: 180 }, { name: "tuna", g: 140 }, { name: "avocado", g: 80 }], tags: ["balanced","protein"] },
  { id: "orange_salmon_salad", title: "🍊 Orange & Salmon Greens", ingredients: [
      { name: "salmon", g: 150 }, { name: "orange", g: 130 }, { name: "spinach", g: 90 }], tags: ["omega-3","high-vitC"] },
  { id: "kale_egg_breakfast", title: "🥬 Kale & Egg Breakfast Bowl", ingredients: [
      { name: "kale", g: 100 }, { name: "egg", g: 120 }, { name: "tomato", g: 100 }], tags: ["breakfast","low-carb"] },
  { id: "broccoli_turkey_plate", title: "🦃 Turkey & Broccoli Plate", ingredients: [
      { name: "turkey", g: 170 }, { name: "broccoli", g: 140 }, { name: "olive_oil", g: 8 }], tags: ["high-protein","simple"] },
  { id: "spinach_quinoa_egg", title: "🥚 Spinach, Quinoa & Egg Bowl", ingredients: [
      { name: "quinoa", g: 160 }, { name: "spinach", g: 90 }, { name: "egg", g: 100 }], tags: ["balanced","meal-prep"] },
  { id: "strawberry_oat_cup", title: "🍓 Strawberry-Oat Yogurt Cup", ingredients: [
      { name: "strawberry", g: 140 }, { name: "oats", g: 40 }, { name: "greek_yogurt", g: 200 }], tags: ["snack","protein"] },
  { id: "kiwi_orange_cup", title: "🥝🍊 Kiwi-Orange Vit-C Cup", ingredients: [
      { name: "kiwi", g: 120 }, { name: "orange", g: 120 }, { name: "greek_yogurt", g: 120 }], tags: ["snack","high-vitC"] },
  { id: "sweetpotato_tofu_plate", title: "🍠 Tofu & Sweet Potato Plate", ingredients: [
      { name: "tofu", g: 220 }, { name: "sweet_potato", g: 220 }, { name: "spinach", g: 80 }], tags: ["vegan","comfort"] },
  { id: "apple_turkey_salad", title: "🍏 Apple-Turkey Crunch Salad", ingredients: [
      { name: "turkey", g: 150 }, { name: "apple", g: 120 }, { name: "spinach", g: 90 }], tags: ["high-protein","fresh"] },
  { id: "avocado_egg_quinoa", title: "🥑 Avocado, Egg & Quinoa Bowl", ingredients: [
      { name: "quinoa", g: 170 }, { name: "egg", g: 120 }, { name: "avocado", g: 70 }], tags: ["balanced","brunch"] },
  { id: "salmon_kale_quinoa", title: "🐟 Salmon, Kale & Quinoa", ingredients: [
      { name: "salmon", g: 160 }, { name: "kale", g: 100 }, { name: "quinoa", g: 170 }], tags: ["dinner","omega-3","protein"] },
  { id: "tuna_spinach_omelette", title: "🍳 Tuna-Spinach Omelette", ingredients: [
      { name: "egg", g: 150 }, { name: "tuna", g: 120 }, { name: "spinach", g: 80 }], tags: ["breakfast","high-protein"] },
  { id: "broccoli_chickpea_bowl", title: "🥦 Broccoli-Chickpea Bowl", ingredients: [
      { name: "broccoli", g: 140 }, { name: "chickpeas", g: 180 }, { name: "olive_oil", g: 8 }], tags: ["vegan","fiber"] },
];

/* -------------------------------- Main UI --------------------------------- */
export default function RecipeFinderMVP() {
  const [goal, setGoal] = useState("");
  const [prefsInput, setPrefsInput] = useState("");

  // Chat (existing)
  const [chatInput, setChatInput] = useState("");
  const [chatReply, setChatReply] = useState("");

  // External recipe loading (existing)
  const [remoteUrl, setRemoteUrl] = useState("");
  const [extraRecipes, setExtraRecipes] = useState<Recipe[]>([]);
  const [loadMsg, setLoadMsg] = useState<string>("");

  // Live nutrition DB from API
  const [nutritionDB, setNutritionDB] = useState<Record<string, MacroRow>>({});
  const [nutriLoading, setNutriLoading] = useState(false);

  // Preferred foods list
  const prefs = useMemo(
      () =>
          prefsInput
              .toLowerCase()
              .split(/[, \n]+/)
              .map((s) => s.trim().replaceAll(" ", "_"))
              .filter(Boolean),
      [prefsInput]
  );

  // Search terms (case-insensitive)
  const searchTerms = useMemo(
      () =>
          prefsInput
              .toLowerCase()
              .split(/[,\s]+/)
              .map((s) => s.trim())
              .filter((s) => s.length >= 2),
      [prefsInput]
  );

  // Fetch nutrition DB for all ingredients (built-in + remote)
  useEffect(() => {
    const names = new Set<string>();
    [...RECIPES, ...extraRecipes].forEach((r) =>
        r.ingredients.forEach((i) => names.add(i.name))
    );

    setNutriLoading(true);
    fetch("/api/nutrition", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: Array.from(names) }),
    })
        .then((r) => r.json())
        .then((json) => setNutritionDB(json.db || {}))
        .catch(() => setNutritionDB({}))
        .finally(() => setNutriLoading(false));
  }, [extraRecipes]);

  async function askAI() {
    const prompt = `My goal: ${goal}\nMy prefs: ${prefs.join(
        ", "
    )}\nQuestion: ${chatInput}\nBe concise.`;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json();
      setChatReply(data?.reply || "No response.");
    } catch {
      setChatReply(
          "Local fallback: try lean protein + vitamin-C rich produce (broccoli, peppers, citrus)."
      );
    }
  }

  async function loadRemoteRecipes() {
    setLoadMsg("");
    if (!remoteUrl.trim()) {
      setLoadMsg("Please enter a URL.");
      return;
    }
    try {
      const res = await fetch(remoteUrl.trim());
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = await res.json();
      if (!Array.isArray(raw)) throw new Error("JSON must be an array of recipes.");

      let added = 0,
          skipped = 0,
          prunedIngredients = 0;

      const cleaned: Recipe[] = raw
          .map((r: any, idx: number) => {
            const id = String(r?.id ?? `remote_${idx}`);
            const title = String(r?.title ?? `Remote Recipe ${idx + 1}`);
            const tags: string[] = Array.isArray(r?.tags) ? r.tags.map(String) : [];
            const ingsIn: any[] = Array.isArray(r?.ingredients) ? r.ingredients : [];
            const ingredients: Ingredient[] = [];
            for (const it of ingsIn) {
              const nm = String(it?.name ?? "").toLowerCase().replaceAll(" ", "_");
              const g = Number(it?.g ?? 0);
              if (nm && g > 0) {
                ingredients.push({ name: nm, g });
              } else {
                prunedIngredients++;
              }
            }
            if (ingredients.length === 0) skipped++;
            return { id, title, ingredients, tags };
          })
          .filter((r: Recipe) => r.ingredients.length > 0);

      const existingIds = new Set([...RECIPES, ...extraRecipes].map((r) => r.id));
      const unique = cleaned.filter((r) => !existingIds.has(r.id));
      added = unique.length;

      setExtraRecipes((prev) => [...prev, ...unique]);
      setLoadMsg(
          `Loaded ${added} recipes. Skipped ${skipped}. Pruned ${prunedIngredients} unsupported ingredients.`
      );
    } catch (e: any) {
      setLoadMsg(`Failed to load: ${e?.message ?? String(e)}`);
    }
  }

  const allRecipes = useMemo(() => [...RECIPES, ...extraRecipes], [extraRecipes]);

  const results = useMemo(() => {
    const scored = allRecipes.map((r) => {
      const s = scoreRecipe({ recipe: r, goal, prefs, db: nutritionDB });
      const tScore = textMatchScore(r, searchTerms);
      return { ...r, ...s, tScore };
    });

    scored.sort((a: any, b: any) => {
      if (b.tScore !== a.tScore) return b.tScore - a.tScore;
      if (b.prefMatches !== a.prefMatches) return b.prefMatches - a.prefMatches;
      if (b.score !== a.score) return b.score - a.score;
      return a.title.localeCompare(b.title);
    });

    return scored.slice(0, 20);
  }, [goal, prefs, searchTerms, allRecipes, nutritionDB]);

  return (
      <div
          className="min-h-screen text-gray-900"
          style={{
            background:
                "linear-gradient(180deg, #ffffff 0%, #fffbe6 40%, #fff7cc 100%)",
          }}
      >
        <div className="max-w-6xl mx-auto p-6 md:p-10">
          <header className="mb-6">
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight">
              🧑‍🍳 Life.ly Recipe Finder{" "}
              <span className="text-sm md:text-base">
              — tasty, fast, goal-smart
            </span>
            </h1>
            <p className="text-sm text-gray-600 mt-1">
              Tell me your goal & favorite foods. I’ll rank recipes. Ask the AI
              for swaps/ideas anytime.
            </p>
          </header>

          <div className="grid md:grid-cols-3 gap-6">
            {/* Left: inputs & external loader */}
            <aside className="md:col-span-1 space-y-6">
              <div className="rounded-2xl border border-gray-200 bg-white/80 backdrop-blur p-4 shadow-sm">
                <label className="text-sm font-medium">🎯 Health goal</label>
                <input
                    value={goal}
                    onChange={(e) => setGoal(e.target.value)}
                    placeholder="e.g. lose weight, build muscle, improve vitamin C"
                    className="w-full mt-1 p-2 border rounded-xl mb-4 focus:outline-none focus:ring-2 focus:ring-yellow-200"
                />

                <label className="text-sm font-medium">
                  ❤️ Preferred foods (live search)
                </label>
                <input
                    value={prefsInput}
                    onChange={(e) => setPrefsInput(e.target.value)}
                    placeholder="Type 'apple' or 'salmon' — matches jump to top"
                    className="w-full mt-1 p-2 border rounded-xl focus:outline-none focus:ring-2 focus:ring-yellow-200"
                />
                <p className="text-[11px] text-gray-500 mt-2">
                  Search is substring-based across <em>title</em>, <em>tags</em>,
                  and <em>ingredient names</em>. Commas still work to mark
                  preferred ingredients.
                </p>
                {nutriLoading && (
                    <p className="text-[11px] text-gray-500 mt-1">Loading nutrition…</p>
                )}
              </div>

              {/* External recipes loader */}
              <div className="rounded-2xl border border-gray-200 bg-white/80 backdrop-blur p-4 shadow-sm">
                <label className="text-sm font-medium">
                  🌐 Load recipes from URL (JSON)
                </label>
                <input
                    value={remoteUrl}
                    onChange={(e) => setRemoteUrl(e.target.value)}
                    placeholder="https://your-domain.com/recipes.json"
                    className="w-full mt-1 p-2 border rounded-xl focus:outline-none focus:ring-2 focus:ring-yellow-200"
                />
                <button
                    onClick={loadRemoteRecipes}
                    className="mt-2 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm hover:bg-yellow-50 transition"
                >
                  Load recipes
                </button>
                {!!loadMsg && (
                    <p className="text-xs text-gray-600 mt-2">{loadMsg}</p>
                )}
              </div>

              {/* Chat */}
              <div className="rounded-2xl border border-gray-200 bg-white/80 backdrop-blur p-4 shadow-sm">
                <label className="text-sm font-medium">
                  💡 Ask AI about swaps/ideas
                </label>
                <textarea
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="e.g., swap banana for higher Vit-C?"
                    className="w-full mt-1 p-2 border rounded-xl"
                    rows={3}
                />
                <button
                    onClick={askAI}
                    className="mt-2 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm hover:bg-yellow-50 transition"
                >
                  Chat
                </button>
                {chatReply && (
                    <p className="text-sm text-gray-800 mt-2">
                      <span className="font-semibold">AI:</span> {chatReply}
                    </p>
                )}
              </div>
            </aside>

            {/* Right: results */}
            <main className="md:col-span-2">
              <h2 className="text-lg font-semibold mb-3">
                🔎 Top matches {goal ? `for “${goal}”` : ""}{" "}
                <span className="text-gray-500 text-sm">
                ({results.length} shown)
              </span>
              </h2>

              <div className="grid sm:grid-cols-2 gap-4">
                {results.map((r: any) => {
                  const { protein, carbs, fat } = r.nutrition as Macros;
                  const total = protein + carbs + fat;

                  const badges: string[] = [];
                  if (r.tScore > 0) badges.push("🔎 Match");
                  if (r.nutrition.kcal < 500) badges.push("🌿 <500 kcal");
                  if (protein >= 25) badges.push("💪 High Protein");
                  if (r.nutrition.vitC >= 60) badges.push("🍊 High Vit-C");
                  if (r.prefMatches >= 2) badges.push("⭐ Matches prefs");

                  return (
                      <div
                          key={r.id}
                          className="border rounded-2xl p-4 shadow-sm hover:shadow-md transition bg-white/85 backdrop-blur"
                      >
                        <div className="flex items-start justify-between">
                          <h3 className="font-semibold text-lg leading-snug">
                            {r.title}
                          </h3>
                          <span className="text-xs text-gray-500 px-2 py-1 rounded-full border">
                        Score: {Math.round(r.score)}
                      </span>
                        </div>

                        <p className="text-xs text-gray-600 mt-1 mb-2">
                          Tags: {r.tags.join(", ")}
                        </p>

                        {!!badges.length && (
                            <div className="flex flex-wrap gap-2 mb-2">
                              {badges.map((b) => (
                                  <span
                                      key={b}
                                      className="text-[10px] px-2 py-1 rounded-full border bg-white"
                                  >
                            {b}
                          </span>
                              ))}
                            </div>
                        )}

                        <p className="text-sm mb-2">
                          🔢 {Math.round(r.nutrition.kcal)} kcal · 🍊{" "}
                          {Math.round(r.nutrition.vitC)} mg Vit-C · 💪{" "}
                          {Math.round(protein)} g protein
                        </p>

                        <MacroBar label="Protein" value={protein} total={total} />
                        <MacroBar label="Carbs" value={carbs} total={total} />
                        <MacroBar label="Fat" value={fat} total={total} />
                      </div>
                  );
                })}
              </div>
            </main>
          </div>

          <footer className="mt-10 text-center text-xs text-gray-500">
            Made with ❤️ · Eat smart, feel great.
          </footer>
        </div>
      </div>
  );
}

/* ------------------------------- UI bits ---------------------------------- */
function MacroBar({
                    label,
                    value,
                    total,
                  }: {
  label: string;
  value: number;
  total: number;
}) {
  const pct = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return (
      <div className="w-full mb-1">
        <div className="flex justify-between text-xs text-gray-700">
          <span>{label}</span>
          <span>
          {Math.round(value)}g ({pct}%)
        </span>
        </div>
        <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
          <div
              className="h-2 rounded-full bg-black/80"
              style={{ width: `${pct}%` }}
          />
        </div>
      </div>
  );
}
