# Live Google Sheets Clinic OPD Token & Queue System

A white-label clinical OPD appointment and live token system built with Next.js, featuring:
- **Live Google Sheets Sync & Smart Anti-Collision Token Engine**: Automatically polls every 30 seconds and performs a live recheck before every booking so website bookings never collide with manual walk-in rows typed by the secretary in Google Sheets (`Math.max(highestTokenNo, totalTodayRows) + 1`).
- **Strict 7:00 AM – 9:00 AM IST Booking Window**: Enforced on both the client and backend (`Asia/Kolkata`) with live countdown timers before 7:00 AM IST, during the 7:00 AM – 9:00 AM IST open window, and after 9:00 AM IST.
- **Hamburger Menu (3-Lines) Google Admin Login & Lower-Side Floating `"Edit"` Button**: Regular visitors see zero admin UI. When an authorized doctor/admin signs in via Google at the bottom of the 3-lines navigation drawer, a minimalist lower-side floating **`Edit`** button (`#2F4841`) appears with the 6 essential clinic controls.

---

## 1. Environment Variables (`.env`)

Copy `.env.example` to `.env` and configure:

```env
VITE_APPS_SCRIPT_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
VITE_GOOGLE_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com
VITE_ADMIN_EMAILS=doctor@example.com,admin@example.com
```

---

## 2. How to Deploy `google-apps-script/Code.gs` in Your Google Sheet

1. Create or open your clinic's Google Sheet.
2. Click **Extensions** → **Apps Script**.
3. Copy the entire contents of [`google-apps-script/Code.gs`](./google-apps-script/Code.gs) and paste it into the Apps Script editor (`Code.gs`).
4. Update the `ADMIN_EMAILS` array at the top of `Code.gs` with the doctor/admin Gmail address(es):
   ```js
   var ADMIN_EMAILS = [
     'doctor@example.com',
     'admin@example.com'
   ];
   ```
5. Click **Deploy** → **New deployment**:
   - **Select type**: `Web app`
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
6. Click **Deploy**, authorize the script for your Google Sheet, and copy the generated **Web App URL** (`https://script.google.com/macros/s/.../exec`).
7. Paste that URL into `VITE_APPS_SCRIPT_URL` in your `.env` file.
8. On first request, the script automatically creates and formats the **`Settings`** and **`Appointments`** tabs if they do not exist yet.

---

## 3. Manual Secretary Walk-In Entries (Zero Token Collisions)

Your secretary can type walk-in or phone-call patients directly into the **`Appointments`** tab of the Google Sheet at any time:
- Whenever a patient books on the website, the backend acquires a `LockService.getScriptLock()`, scans all of today's IST (`Asia/Kolkata`) rows in `Appointments`, checks both `highestTokenNo` and `totalTodayRows`, and assigns:
  ```text
  assignedToken = Math.max(highestTokenNo, totalTodayRows) + 1
  ```
- Expected Appointment Time is recalculated dynamically from the assigned live token number:
  ```text
  Expected Time = OPD Start Time + ((assignedToken - 1) * (60 / Patients Per Hour))
  ```
