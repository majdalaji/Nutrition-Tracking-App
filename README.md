# MacroLens

A mobile-first **Next.js 16 (App Router, TypeScript, Tailwind CSS)** web application for personal fitness meal and nutrition tracking. MacroLens combines **Supabase authentication & PostgreSQL cloud storage (with RLS)**, **exact packaged barcode nutrition** (via `html5-qrcode` + Open Food Facts API v2), and **AI food photo estimation** (via `@google/genai` + **Gemini 2.5 Flash** Structured Outputs), supporting both **grams (`g`)** and **pieces (`pcs`)** across every workflow.

---

## Features

- **Supabase Auth & Cloud Sync (RLS-Protected)**
  - Dedicated email + password **Login / Create Account** page (`/login`) with PKCE / email confirmation callback handling (`/auth/callback`).
  - Protected dashboard (`/`) and Next.js 16 `src/proxy.ts` session refresh redirecting unauthenticated visitors to `/login`.
  - Authenticated `POST /api/analyze-food` guard verifying active Supabase sessions before invoking Gemini, protecting your `GEMINI_API_KEY`.
  - Row Level Security (RLS) on `public.user_goals` and `public.meals` so each user can only access their own rows.
- **Dual-Unit Logging (`g` & `pcs`) Everywhere**
  - Unified `MealIngredient` type includes `unit: "g" | "pieces"`, `quantity`, optional `grams_per_piece`, synchronized effective `grams`, and immutable `per100g` density baselines.
  - **Barcode Scanner (Method A):** Reads `serving_quantity` / `serving_quantity_unit` (with `serving_size` fallback) from Open Food Facts to pre-fill `grams_per_piece`, lets users toggle between **Grams (`g`)** and **Pieces (`pcs`)**, and supports manually editing weight per piece when no serving size exists.
  - **AI Food Photo Estimator (Method B):** Gemini 2.5 Flash detects countable items (eggs, bread slices, bananas, pancakes, etc.) and returns `unit`, `quantity`, and `estimated_grams_per_piece` alongside bulk items in grams.
  - **Current Meal Staging Tray:** Every ingredient row features a live **`g` | `pcs`** toggle, stepper input, and inline weight-per-piece editor (in `pcs` mode) that updates calories, protein, carbs, and fat proportionally in real time.
- **Date Picker & Historical Logs**
  - Calendar **Date Picker** (`<input type="date">`), previous/next day buttons, and quick **Today** jump at the top of the dashboard to view, add, or delete meals for today or any past date (`logged_date`).
- **Saved / Recent Meals Picker**
  - Search previously logged meals directly from Supabase inside **Build a Meal → Saved** (or via **Recent** on the dashboard).
  - **Log Again** inserts a fresh copy onto the active date immediately.
  - **Load to Edit** clones the meal's saved ingredients (preserving exact `g` or `pieces` quantities and `grams_per_piece`) into the staging area with no re-scanning required.

---

## Architecture Overview

```mermaid
flowchart LR
    UI["Mobile-First React UI<br/>(MacroLensApp / MealBuilder)"]
    PROXY["Next.js 16 Proxy<br/>(src/proxy.ts)"]
    AUTH["Supabase Auth<br/>(@supabase/ssr)"]
    DB["Supabase Postgres + RLS<br/>(user_goals, meals)"]
    BAR["GET /api/barcode/[code]<br/>(Route Handler)"]
    AI["POST /api/analyze-food<br/>(Auth-Guarded Route Handler)"]
    OFF["Open Food Facts<br/>API v2"]
    GEM["Gemini 2.5 Flash<br/>(@google/genai)"]

    PROXY -->|"Refresh session & guard /"| AUTH
    UI -->|"Meals & Goals CRUD"| DB
    UI -->|"Scan or Manual EAN/UPC"| BAR
    BAR -->|"Normalized per100g + serving_quantity"| OFF
    UI -->|"Compressed Food Photo"| AI
    AI -->|"Verify session cookie"| AUTH
    AI -->|"Structured JSON (g or pieces)"| GEM
    BAR -->|"MealIngredient (barcode)"| UI
    AI -->|"MealIngredient (ai-photo)"| UI
```

### Project Structure

```text
macrolens/
├── .env.example                            # Public env template (no real secrets)
├── .gitignore                              # Excludes .env* while keeping !.env.example
├── next.config.ts                          # Next.js 16 config & Open Food Facts image domain
├── supabase/
│   └── schema.sql                          # Idempotent SQL schema, indexes & RLS policies
├── src/
│   ├── proxy.ts                            # Next.js 16 session refresh & auth redirect proxy
│   ├── app/
│   │   ├── api/
│   │   │   ├── analyze-food/route.ts       # Auth-guarded POST: Gemini Structured Outputs
│   │   │   └── barcode/[code]/route.ts     # GET: Open Food Facts API v2 proxy
│   │   ├── auth/callback/route.ts          # GET: PKCE code / OTP email confirmation handler
│   │   ├── login/page.tsx                  # Public Sign In / Create Account page
│   │   ├── globals.css                     # Tailwind v4 design tokens & utility styles
│   │   ├── layout.tsx                      # Fonts (Plus Jakarta Sans / JetBrains Mono)
│   │   └── page.tsx                        # Protected server entry (Suspense + getUser)
│   ├── components/
│   │   ├── AuthForm.tsx                    # Email + password Sign In / Sign Up UI
│   │   ├── BarcodeScannerPanel.tsx         # Method A: html5-qrcode + g/pcs serving pre-fill
│   │   ├── CurrentMealStagingList.tsx      # Unified staging tray with live g/pcs editing
│   │   ├── DailyDashboard.tsx              # Date Picker, calorie ring, macro bars & Recent CTA
│   │   ├── GoalsModal.tsx                  # Supabase-synced daily macro targets modal
│   │   ├── LoggedMealsList.tsx             # Collapsible log displaying g / pcs portions
│   │   ├── MacroLensApp.tsx                # Authenticated client shell & Supabase state
│   │   ├── MealBuilder.tsx                 # 3-tab workflow: Barcode / AI Photo / Saved
│   │   ├── PhotoEstimatorPanel.tsx         # Method B: camera capture, upload & Gemini trigger
│   │   └── SavedMealsPicker.tsx            # Searchable history with Log Again / Load to Edit
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── config.ts                   # Static env helpers & SupabaseConfigError
│   │   │   ├── client.ts                   # Browser client (@supabase/ssr)
│   │   │   ├── server.ts                   # Request-scoped server client (@supabase/ssr)
│   │   │   └── proxy.ts                    # Session refresh & cookie/cache-header forwarding
│   │   ├── gemini.ts                       # @google/genai prompt, g/pieces schema & parser
│   │   ├── imageCompression.ts             # Client-side canvas resizing before upload
│   │   ├── nutrition.ts                    # Pure g/pieces scaling math, cloning & date helpers
│   │   ├── openFoodFacts.ts                # Barcode fetch + serving_quantity parser
│   │   └── storage.ts                      # NutritionRepository backed by Supabase Postgres
│   └── types/
│       └── nutrition.ts                    # Strict shared TypeScript domain interfaces
└── README.md
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16 (App Router, Cache Components, `proxy.ts`, TypeScript strict mode) |
| Styling | Tailwind CSS v4 |
| Authentication & DB | Supabase (`@supabase/ssr`, `@supabase/supabase-js`, PostgreSQL + RLS) |
| Icons | `lucide-react` |
| Barcode Scanning | `html5-qrcode` (dynamically imported client-side) |
| Packaged Nutrition Data | Open Food Facts API v2 |
| AI Vision Estimation | `@google/genai` + `gemini-2.5-flash` (Structured Outputs) |

---

## Getting Started

### Prerequisites

- **Node.js** `20+` (tested on Node `22`)
- **npm** `10+`
- A **Supabase** project (free tier works great)
- A **Google Gemini API Key** (free tier available at [Google AI Studio](https://aistudio.google.com/apikey)) for Method B (Method A barcode scanning works without Gemini)

### 1. Set Up Supabase Database (`supabase/schema.sql`)

1. Open your project in the [Supabase Dashboard](https://supabase.com/dashboard).
2. Navigate to **SQL Editor → New Query**.
3. Copy the entire contents of [`supabase/schema.sql`](supabase/schema.sql) and paste it into the editor.
4. Click **Run**. This idempotent script creates:
   - `public.user_goals` (`user_id`, `calories`, `protein_g`, `carbs_g`, `fat_g`)
   - `public.meals` (`id`, `user_id`, `meal_name`, `logged_date`, `items` JSONB, `total_calories`, `total_protein_g`, `total_carbs_g`, `total_fat_g`, `created_at`)
   - Performance indexes on `(user_id, logged_date desc, created_at desc)` and `(user_id, created_at desc)`
   - Explicit `SELECT`, `INSERT`, `UPDATE`, `DELETE` table `GRANT`s for `authenticated` (required on Supabase projects created since 2026) and `service_role`, with `anon` revoked
   - **Row Level Security (RLS)** policies (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) scoped strictly to `(select auth.uid()) = user_id` for `authenticated` users.
5. (Optional for email confirmation links) Go to **Authentication → URL Configuration** and add `http://localhost:3000/auth/callback` (and your production URL `https://your-domain.com/auth/callback`) under **Redirect URLs**.
   - Note: For instant sign-up during local development, you can disable **Confirm email** under **Authentication → Providers → Email**.

### 2. Install & Configure Environment Variables

```bash
# 1. Clone the repository
git clone https://github.com/<your-username>/Nutrition-Tracking-App.git
cd Nutrition-Tracking-App

# 2. Install dependencies
npm install

# 3. Create your local environment file
cp .env.example .env.local
```

Open `.env.local` and fill in your credentials (find Supabase URL and anon/publishable key under **Project Settings → API**):

```dotenv
GEMINI_API_KEY=your_actual_gemini_api_key
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_or_publishable_key
```

> **Note:** Set `NEXT_PUBLIC_SUPABASE_URL` to your bare Project URL (`https://your-project-ref.supabase.co`, **without** `/rest/v1`—copying the Data API URL causes `Invalid path specified in request URL`). `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is also supported as a fallback if you prefer Supabase's newer publishable key naming. Never prefix `GEMINI_API_KEY` with `NEXT_PUBLIC_`.

### 3. Running Locally

```bash
npm run dev
```

Visit `http://localhost:3000` (unauthenticated visitors are redirected automatically to `/login`).

### Production Check

```bash
npx tsc --noEmit
npm run lint
npm run build
npm start
```

---

## Testing Core Workflows

### Authentication & Protected Routes

- Visit `/` while signed out → redirects to `/login`.
- Create an account (or sign in) with email + password on `/login`.
- Send an unauthenticated request to `/api/analyze-food` → returns HTTP `401` JSON:

```bash
curl -i -X POST http://localhost:3000/api/analyze-food
```

### Method A — Barcode Scanner & Dual-Unit Serving Sizes

1. Open **Build a Meal → Barcode**.
2. Scan with your camera or use a quick-test barcode:
   - `0030000010402` — Quaker Old Fashioned Oats (`servingQuantityGrams: 40`)
   - `7394376616228` — Oatly Barista Edition Oat Drink (`servingQuantityGrams: 100`)
   - `3017620422003` — Nutella (no `serving_quantity` returned — lets you set weight/piece manually)
3. Toggle between **Grams (`g`)** and **Pieces (`pcs`)**, adjust the count or editable **Weight per piece (g)**, and add it to **Current Meal**.

```bash
curl -s http://localhost:3000/api/barcode/0030000010402 | jq '.product | {productName, servingSize, servingQuantityGrams}'
```

### Method B — AI Food Photo Estimator (with Countable Items)

1. Ensure `GEMINI_API_KEY` is configured and you are signed in.
2. Open **Build a Meal → AI Photo**, upload or snap a meal photo (e.g., 2 eggs, 2 toast slices, and avocado), and click **Analyze with Gemini AI**.
3. Countable items arrive in `pieces` mode with `estimated_grams_per_piece`, while bulk items arrive in `g` mode.
4. Use the **`g` | `pcs`** toggle, quantity stepper, or inline `Weight/pc` editor on any row to adjust portions (e.g., `2 eggs → 3 eggs`) and watch all macros recalculate in real time.

Expected response shape from `POST /api/analyze-food`:

```json
{
  "items": [
    {
      "name": "Fried egg",
      "unit": "pieces",
      "quantity": 2,
      "estimated_grams_per_piece": 50,
      "estimated_grams": 100,
      "calories": 184,
      "protein_g": 12.6,
      "carbs_g": 0.8,
      "fat_g": 14.2,
      "confidence_note": "Two medium fried eggs visible; includes ~4g light pan oil."
    }
  ]
}
```

### Date Picker & Saved / Recent Meals

1. Use the calendar **Date Picker** (or `<` / `>` / `Today` buttons) at the top of the dashboard to view, add, or delete meals for any past date (`logged_date`).
2. Click **Build a Meal → Saved** (or **Recent** on the dashboard) to search previous meals stored in Supabase:
   - **Log Again** creates a new copy on the currently selected date.
   - **Load to Edit** copies all ingredients (preserving `g` / `pieces` quantities and `grams_per_piece`) into the **Current Meal** staging list.

---

## Security Notes

- **Server-Only API Keys:** `GEMINI_API_KEY` is read exclusively in `src/lib/gemini.ts` and is never exposed to client bundles.
- **Session-Protected AI Endpoint:** `POST /api/analyze-food` checks `supabase.auth.getUser()` before reading uploads or invoking Gemini, returning HTTP `401` to unauthenticated callers.
- **Row Level Security:** Both `public.user_goals` and `public.meals` enforce per-user RLS policies matching `(select auth.uid()) = user_id`.
- **Safe Redirects & Cookie Forwarding:** `/auth/callback` and `/login` validate `next` parameters to allow only same-origin relative paths, and `src/lib/supabase/proxy.ts` preserves Supabase auth cookies and anti-caching headers on every response.
- **Git Secret Hygiene:** `.gitignore` excludes `.env*` while keeping `!.env.example`. Always verify `git status` before pushing.
- **Nutritional Disclaimer:** AI photo estimates are approximations intended for convenient personal tracking—always verify portions and allergies against exact labels when precision matters.
