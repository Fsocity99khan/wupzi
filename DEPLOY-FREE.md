# Put Wupzi online for free (Render + MongoDB Atlas + Backblaze B2)

## 1. Push the code to GitHub
Copy these files over your project folder, then:

    git add -A
    git status          # .env must NOT be listed
    git commit -m "Free hosting on Render, no approval step"
    git push

## 2. Backblaze B2 (file storage)
1. Create an account at backblaze.com and open **B2 Cloud Storage**.
2. **Create a Bucket**: give it a unique name and set it to **Private**.
3. On the bucket, open **Lifecycle Settings** and choose **Keep only the last version**.
   Without this, deleted customer files stay stored.
4. Note the bucket's **Endpoint**, e.g. `s3.us-west-004.backblazeb2.com`.
5. **Application Keys > Add a New Application Key**, limited to this bucket, Read and Write.
   Copy the keyID and applicationKey now; the key is shown once.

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
   | S3_BUCKET | bucket name |
   | S3_ENDPOINT | `https://` + the endpoint from step 2 |
   | S3_REGION | the middle part of the endpoint, e.g. `us-west-004` |
   | S3_ACCESS_KEY_ID | keyID |
   | S3_SECRET_ACCESS_KEY | applicationKey |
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
