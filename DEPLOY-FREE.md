# Put Wupzi online for free (Render + MongoDB Atlas + Google Drive)

## 1. Push the code to GitHub
Copy these files over your project folder, then:

    git add -A
    git status          # .env must NOT be listed
    git commit -m "Free hosting on Render, no approval step"
    git push

## 2. Google Drive (file storage)
Use a separate Google account made only for Wupzi. Customers' documents will be stored in it.

1. Open console.cloud.google.com, signed in to that account, and create a project named `Wupzi`.
2. Search for **Google Drive API** and click **Enable**.
3. Open **Google Auth Platform** (the consent screen) > **Get started**. App name `Wupzi`, your email, audience **External**.
4. Under **Audience**, click **Publish app** so it shows **In production**.
   In Testing mode the connection stops working after 7 days.
5. Under **Clients** > **Create client**, choose **Desktop app**. Copy the Client ID and Client secret.
6. Add them to `server/.env`:

       GOOGLE_CLIENT_ID=...
       GOOGLE_CLIENT_SECRET=...

7. In the `server` folder run `npm run google-token`, open the printed link and allow access.
   It saves `GOOGLE_REFRESH_TOKEN` in `server/.env`.
8. Run `npm run dev`. It should print `File storage: Google Drive`.

Files appear in a Drive folder called **Wupzi files**. Do not move or rename files inside it.

## 3. MongoDB Atlas (database)
1. **Network Access > Add IP Address > Allow access from anywhere** (Render's free plan has no fixed IP).
2. Use a long, new database password.
3. Copy the connection string and put the database name in it:
   `mongodb+srv://USER:PASSWORD@cluster.mongodb.net/wupzi?authSource=admin`

## 4. Render (the app)
1. Sign in at render.com with GitHub.
2. **New > Blueprint**, pick your repository. Render reads `render.yaml`.
3. Fill in:

   | Name | Value |
   |---|---|
   | MONGO_URI | the string from step 3 |
   | GOOGLE_CLIENT_ID | same as in `server/.env` |
   | GOOGLE_CLIENT_SECRET | same as in `server/.env` |
   | GOOGLE_REFRESH_TOKEN | same as in `server/.env` |
   | ADMIN_EMAIL | your email |

4. **Apply**, and wait for the deploy to finish.

## 5. Admin login
- **Same Atlas database as before:** your current admin login keeps working.
  Change it under **Account** in the admin panel. ADMIN_PASSWORD is ignored.
- **New database:** the ID is ADMIN_EMAIL. Find the generated password under
  Render > your service > **Environment** > ADMIN_PASSWORD. You must change it at first login.

## 6. Check it works
Open `https://YOUR-APP.onrender.com`, register a test shop, open its QR link on a phone,
send a file, download it from the dashboard, then delete the order.
Reprint any old QR poster: the address has changed.

## Limits of the free setup
- The app sleeps after 15 minutes without visitors. The next visit takes about a minute.
  Expired files are deleted when it wakes.
- No password reset emails. Use **Reset password** next to a shop in the admin panel,
  after making sure the request really comes from the owner.
- No virus scanning. Do not enable macros in files from customers.
- Uploads stop at 1 GB per shop and 9 GB in total.
