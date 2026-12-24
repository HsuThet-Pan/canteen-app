# Canteen bottle rewards (prototype)

## Deploy on Vercel
Unzip, then either:
- Run `npx vercel` inside the `canteen-app` folder and follow the prompts, or
- Push the folder to GitHub and import the repository in Vercel (framework preset: Other, no build command).

## Demo logins
- Student: STU-001, STU-002 or STU-003, password student123
- Admin: admin, password admin123

## Limitations
- All data is stored in each browser. Two devices do not share balances or history.
- Sign-in is for demonstration only and is not secure. The admin password is in app.js.
- The admin device can scan an order from another phone only if that student's account exists on it. Points are updated on the admin device only.
- Camera scanning needs HTTPS (Vercel provides it). QR libraries load from a CDN, so internet is required.

## For a real system
Add a server with a shared database (for example Supabase or Firebase), server-side sign-in and roles, and server-side checks on every points change.
