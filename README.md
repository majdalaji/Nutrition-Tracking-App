# MacroLens

A mobile-first **Next.js (App Router, TypeScript, Tailwind CSS)** web application for personal fitness meal and nutrition tracking. MacroLens pairs **exact packaged barcode nutrition** (via `html5-qrcode` + Open Food Facts API v2) with **AI food photo estimation** (via `@google/genai` + **Gemini 2.5 Flash** Structured Outputs), merging both inside a single editable meal-staging workflow.

---

## Features

- **Hybrid "Build a Meal" Workflow**
  - **Method A — Barcode Scanner (Exact Packaged Nutrition):** Scans EAN-13, EAN-8, UPC-A, UPC-E, and CODE-128 barcodes using the mobile rear camera via dynamically imported `html5-qrcode`, paired with a manual barcode fallback input and verified quick-test chips. Queries `GET /api/barcode/[code]`, prompts for consumed grams (default `100g`), and scales calories/macros dynamically.
  - **Method B — AI Food Photo Estimator (Fresh & Unlabelled Foods):** Supports direct mobile camera capture (`capture="environment"`), gallery uploads, and desktop drag-and-drop. Automatically downscales large photos client-side (`1280px` max edge JPEG) and calls `POST /api/analyze-food` powered by **Gemini 2.5 Flash** with a sports-nutritionist system prompt and strict JSON `responseSchema`.
- **Unified Editable Meal Staging (`MealIngredient`)**
  - Barcode-scanned staples and AI-estimated items appear together in a single **Current Meal** tray backed by one shared TypeScript interface (`MealIngredient`).
  - Inline gram weight editing (`-10g`, direct input, `+10g`) recalculates calories, protein, carbs, and fat proportionally from an immutable `per100g` density baseline—eliminating rounding drift even after repeated edits.
- **Daily Summary Dashboard**
  - Local-timezone date navigation (`YYYY-MM-DD` keys prevent UTC midnight rollover bugs).
  - Calorie progress ring and horizontal macro progress bars (**Protein**, **Carbs**, **Fat**) showing consumed, remaining, and over-target deltas.
  - Collapsible **Logged Meals** list with per-ingredient source badges, AI confidence notes, and two-tap delete confirmation.
- **Repository Persistence Layer (`src/lib/storage.ts`)**
  - Ships ready to run with `localStorage` via an async `NutritionRepository` interface so Supabase (or any SQL/REST backend) can be swapped in without modifying UI components.

---

## Architecture Overview

```mermaid
flowchart LR
    UI["Mobile-First React UI<br/>(MacroLensApp / MealBuilder)"]
    BAR["GET /api/barcode/[code]<br/>(Route Handler)"]
    AI["POST /api/analyze-food<br/>(Route Handler)"]
    OFF["Open Food Facts<br/>API v2"]
    GEM["Gemini 2.5 Flash<br/>(@google/genai)"]
    REPO["NutritionRepository<br/>(src/lib/storage.ts)"]
    LS["localStorage<br/>(Swap for Supabase later)"]

    UI -->|"Scan or Manual EAN/UPC"| BAR
    BAR -->|"Normalized per100g"| OFF
    UI -->|"Compressed Food Photo"| AI
    AI -->|"Structured JSON Output"| GEM
    BAR -->|"MealIngredient (barcode)"| UI
    AI -->|"MealIngredient (ai-photo)"| UI
    UI -->|"Async CRUD"| REPO
    REPO --> LS
```

### Project Structure

```text
macrolens/
├── .env.example                          # Public env template (no real secrets)
├── .gitignore                            # Excludes .env* while keeping !.env.example
├── next.config.ts                        # Next.js 16 config & Open Food Facts image domain
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── analyze-food/route.ts     # POST handler: Gemini 2.5 Flash Structured Outputs
│   │   │   └── barcode/[code]/route.ts   # GET handler: Open Food Facts API v2 proxy
│   │   ├── globals.css                   # Tailwind v4 design tokens & utility styles
│   │   ├── layout.tsx                    # Fonts (Plus Jakarta Sans / JetBrains Mono) & metadata
│   │   └── page.tsx                      # Entry route rendering MacroLensApp
│   ├── components/
│   │   ├── BarcodeScannerPanel.tsx       # Method A: dynamic html5-qrcode + manual lookup
│   │   ├── CurrentMealStagingList.tsx    # Unified editable meal tray with live totals
│   │   ├── DailyDashboard.tsx            # Calorie ring, macro bars, and date switcher
│   │   ├── GoalsModal.tsx                # Editable daily macro & calorie targets modal
│   │   ├── LoggedMealsList.tsx           # Collapsible daily log with source badges
│   │   ├── MacroLensApp.tsx              # Client shell, navigation, repository hydration
│   │   ├── MealBuilder.tsx               # Method A/B segmented workflow & staging layout
│   │   └── PhotoEstimatorPanel.tsx       # Method B: camera capture, upload & Gemini trigger
│   ├── lib/
│   │   ├── gemini.ts                     # @google/genai client, prompt, schema & validator
│   │   ├── imageCompression.ts           # Client-side canvas resizing before upload
│   │   ├── nutrition.ts                  # Pure macro scaling math & local date helpers
│   │   ├── openFoodFacts.ts              # Barcode sanitization, fetch & kJ-to-kcal fallback
│   │   └── storage.ts                    # NutritionRepository + LocalStorage adapter
│   └── types/
│       └── nutrition.ts                  # Strict shared TypeScript domain interfaces
└── README.md
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16 (App Router, TypeScript strict mode) |
| Styling | Tailwind CSS v4 |
| Icons | `lucide-react` |
| Barcode Scanning | `html5-qrcode` (dynamically imported client-side) |
| Packaged Nutrition Data | Open Food Facts API v2 |
| AI Vision Estimation | `@google/genai` + `gemini-2.5-flash` (Structured Outputs) |
| Persistence | `localStorage` via async `NutritionRepository` abstraction |

---

## Getting Started

### Prerequisites

- **Node.js** `20+` (tested on Node `22`)
- **npm** `10+`
- A **Google Gemini API Key** (free tier available at [Google AI Studio](https://aistudio.google.com/apikey)) for Method B (Method A barcode scanning works without any API key)

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/<your-username>/macrolens.git
cd macrolens

# 2. Install dependencies
npm install

# 3. Create your local environment file
cp .env.example .env.local
```

Open `.env.local` and set your Gemini API key:

```dotenv
GEMINI_API_KEY=your_actual_gemini_api_key
```

### Running Locally

```bash
npm run dev
```

Visit `http://localhost:3000`.

### Production Check

```bash
npx tsc --noEmit
npm run lint
npm run build
npm start
```

---

## Testing Both Core Workflows

### Testing Method A — Barcode Scanner & Open Food Facts Lookup

1. Open **Build a Meal → Barcode**.
2. **Camera flow (mobile / laptop with webcam):** Click **Open Camera Scanner**, grant camera permission, and frame an EAN-13 or UPC barcode. On mobile devices, browsers require **HTTPS** (or `http://localhost`) to access `navigator.mediaDevices.getUserMedia`.
3. **Manual fallback flow:** Type a barcode into the input field or tap one of the built-in quick-test buttons:
   - `0030000010402` — Quaker Old Fashioned Oats
   - `7394376616228` — Oatly Barista Edition Oat Drink
   - `3017620422003` — Nutella
4. Enter your consumed weight in grams (e.g., `80g`), verify the live scaled macros update immediately, and click **Add to Current Meal**.

You can also test the server route directly via `curl`:

```bash
# Valid product lookup (HTTP 200)
curl -s http://localhost:3000/api/barcode/0030000010402 | jq

# Invalid barcode format (HTTP 400)
curl -i http://localhost:3000/api/barcode/not-a-barcode

# Unknown barcode (HTTP 404)
curl -i http://localhost:3000/api/barcode/0000000000000
```

### Testing Method B — AI Food Photo Estimator

1. Make sure `GEMINI_API_KEY` is configured in `.env.local` (or exported in your shell) and restart the server.
   - MacroLens defaults to **`gemini-2.5-flash`** and automatically falls back to **`gemini-3.5-flash-lite`** (then `gemini-3-flash-preview`) if your API key returns HTTP 404 for the retired model. You can optionally pin a specific model via `GEMINI_MODEL` in `.env.local`.
2. Open **Build a Meal → AI Food Photo**.
3. Tap **Take Photo** on mobile, click **Upload Image**, or drag and drop a JPEG/PNG/WebP photo of a meal.
4. Optionally add cooking context (e.g., `"Pan-seared in 1 tbsp olive oil, half portion rice"`).
5. Click **Analyze with Gemini AI**. Each detected food item joins the **Current Meal** tray right alongside any barcode-scanned items.
6. Edit any item's gram weight inline to verify proportional recalculation, delete unwanted items, enter a meal name, and click **Save Meal**.

You can also test `/api/analyze-food` directly via `curl`:

```bash
# Multipart upload (HTTP 200 with strict JSON { "items": [...] })
curl -s -X POST http://localhost:3000/api/analyze-food \
  -F "image=@/path/to/meal.jpg" \
  -F "notes=Brushed with 1 tsp olive oil" | jq

# Missing image field (HTTP 400)
curl -i -X POST http://localhost:3000/api/analyze-food -F "notes=test"
```

Expected response shape:

```json
{
  "items": [
    {
      "name": "Grilled chicken breast",
      "estimated_grams": 165,
      "calories": 272,
      "protein_g": 51.2,
      "carbs_g": 0,
      "fat_g": 6,
      "confidence_note": "Estimated against standard 26 cm plate and fork; includes light grilling oil sheen."
    }
  ]
}
```

---

## Swapping `localStorage` for Supabase

All persistence is isolated behind `NutritionRepository` in [`src/lib/storage.ts`](src/lib/storage.ts):

1. Create `meals`, `meal_ingredients`, and `user_macro_goals` tables in Supabase with Row-Level Security (RLS) scoped to `auth.uid()`.
2. Implement `class SupabaseNutritionRepository implements NutritionRepository` covering the same async methods (`getAllMeals`, `getMealsByDate`, `saveMeal`, `deleteMeal`, `getDailyGoals`, `saveDailyGoals`, `getDraftIngredients`, `saveDraftIngredients`, `clearDraftIngredients`).
3. Swap the exported `nutritionStorage` singleton at the bottom of `src/lib/storage.ts`. No React component changes are required.

---

## Security Notes

- **Server-Only API Keys:** `GEMINI_API_KEY` is read exclusively inside server-side modules (`src/lib/gemini.ts`). It is **never** prefixed with `NEXT_PUBLIC_` and never sent to client bundles.
- **Git Secret Hygiene:** `.gitignore` ignores `.env*` files while explicitly allowing `!.env.example`. Always verify `git status` before pushing.
- **Upload Validation:** `POST /api/analyze-food` validates content type, enforces an allowlist of image MIME types (`jpeg`, `png`, `webp`, `heic`, `heif`), caps payloads at **6 MB**, and truncates optional user context notes to `300` characters.
- **Safe Error Handling:** API routes return structured user-facing error messages without exposing stack traces, upstream tokens, or raw environment details.
- **Barcode Input Validation:** `GET /api/barcode/[code]` strips whitespace/hyphens and strictly allows 8–14 ASCII digits before constructing the Open Food Facts URL.
- **Production Deployment Tip:** If deploying publicly on the internet, add authentication and rate limiting (e.g., Upstash Redis / Vercel WAF) to `POST /api/analyze-food` to protect your Gemini API quota.
- **Nutritional Disclaimer:** AI photo estimates are approximations intended for convenient personal tracking—always verify portions and allergies against exact labels when precision matters.
