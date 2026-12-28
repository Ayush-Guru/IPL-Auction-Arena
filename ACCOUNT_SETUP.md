# Manager accounts

## Cloud profile table

Run the SQL in `supabase/migrations/202612280001_manager_profiles.sql` once in the connected Supabase project’s SQL Editor. The table stores each signed-in manager’s profile, completed campaigns and recent match history. Its row policies limit reads and changes to that manager’s own account.

## Google sign-in

In Supabase, open **Authentication → Sign In / Providers → Google** and enable Google. Add the Google OAuth client ID and secret there. Add the Supabase callback address shown on that provider page to the Google OAuth client’s authorized redirect URIs.

In Supabase’s redirect URL allow list, add the app origins players will use. For local work, this may include `http://localhost:3000` and the local preview origin. Add the deployed app origin before using Google sign-in on the live site.

## Local Supabase project

The app can use the existing project configuration in the realtime room code. To override it, copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the intended project. Use a publishable key only in the browser build.
