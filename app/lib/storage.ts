export type SavedMeal = {
    id: string;
    when: number;
    mealType: string;
    goal: string;
    plan: {
        title: string;
        why: string;
        ingredients: { label: string; grams: number }[];
        steps: string[];
    };
    macros?: { totals: { kcal: number; protein: number; carbs: number; fat: number } };
    _unused?: string[];
};

const KEY = "lifely.meals.v1";

export function loadMeals(): SavedMeal[] {
    if (typeof window === "undefined") return [];
    try {
        const raw = localStorage.getItem(KEY);
        return raw ? (JSON.parse(raw) as SavedMeal[]) : [];
    } catch {
        return [];
    }
}

export function saveMeal(m: SavedMeal) {
    if (typeof window === "undefined") return;
    const meals = loadMeals();
    meals.unshift(m);
    localStorage.setItem(KEY, JSON.stringify(meals));
}

export function deleteMeal(id: string) {
    if (typeof window === "undefined") return;
    const meals = loadMeals().filter((m) => m.id !== id);
    localStorage.setItem(KEY, JSON.stringify(meals));
}

export function clearMeals() {
    if (typeof window === "undefined") return;
    localStorage.removeItem(KEY);
}
