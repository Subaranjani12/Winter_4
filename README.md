# Blanket Run

Helps volunteers move donated blankets and jackets from collection points to shelters.

## Team Winter 4

- Subaranjani
- Sowmiya
- Savitha
- Dharshini

**Stack:** React (Vite) on AWS Amplify, AWS Lambda (Node.js 22), Amazon DynamoDB

```
React app (Amplify)  -->  Lambda Function URL  -->  DynamoDB table "BlanketRun"
```

## Part 1: Run it on your laptop (2 minutes, no AWS needed)

Install Node.js 22 from https://nodejs.org, then:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. It starts in demo mode with sample data.

## Part 2: Put it on AWS (about 30 minutes)

Use the **same region for everything**. Mumbai (ap-south-1) is a good choice.

### Step 1: Create the database
1. AWS Console > **DynamoDB** > **Create table**
2. Table name: `BlanketRun`
3. Partition key: `id`, type **String**
4. Leave the rest as is > **Create table**

### Step 2: Create the backend
1. **Lambda** > **Create function** > **Author from scratch**
2. Name: `blanket-run-api`, Runtime: **Node.js 22.x** > **Create function**
3. In the **Code** tab, open `index.mjs`, delete everything, paste all of `backend/index.mjs` > **Deploy**
4. **Configuration > General configuration > Edit** > Timeout: `10` seconds > Save

### Step 3: Let Lambda use the database
1. **Configuration > Permissions** > click the role name (opens IAM)
2. **Add permissions > Create inline policy > JSON**, paste:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["dynamodb:Scan", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem"],
    "Resource": "arn:aws:dynamodb:*:*:table/BlanketRun"
  }]
}
```

3. Name it `blanket-run-db` > **Create policy**

### Step 4: Get a public API link
1. Back in Lambda: **Configuration > Function URL > Create function URL**
2. Auth type: **NONE**
3. Open **Additional settings**, tick **Configure cross-origin resource sharing (CORS)**
   - Allow origin: `*`
   - Allow headers: `content-type`
   - Allow methods: `GET`, `POST`
4. **Save**, then copy the URL (looks like `https://xxxx.lambda-url.ap-south-1.on.aws/`)
5. Open it in a browser. If you see `[]`, the backend works.

### Step 5: Connect the frontend
Open `frontend/dist/config.js` and paste your URL:

```js
window.API_URL = "https://xxxx.lambda-url.ap-south-1.on.aws/";
```

No rebuild needed. (If you run `npm run build` later, put the URL in `frontend/public/config.js` too,
because a build overwrites `dist`.)

### Step 6: Put the website online
1. Open the `frontend/dist` folder, select **everything inside it**, and compress to a zip.
   `index.html` must be at the top level of the zip.
2. **AWS Amplify** > **Create new app** > **Deploy without Git**
3. Upload the zip > **Save and deploy**
4. Open the link Amplify gives you. The "Demo mode" label should be gone.

## If something goes wrong

| Problem | Fix |
|---|---|
| Still says "Demo mode" | `config.js` wasn't edited before zipping (Step 5) |
| "Failed to fetch" | CORS is not set on the Function URL (Step 4.3) |
| "Server error" | Check Step 3, table name, and region. Details are in Lambda > Monitor > CloudWatch logs |
| Function URL says Forbidden | Auth type must be NONE |
| Blank page on Amplify | You zipped the `dist` folder itself. Zip the files inside it |

## How the hard part is solved

**Two volunteers claim the same bundle.** A claim is one DynamoDB transaction that
(1) reduces stock only if enough is available, (2) reduces the shelter's open need only if
enough is still open, and (3) creates the pickup. All three happen or none do, so the
second volunteer gets "Someone else just updated this" and stock never goes negative.

**A shelter's needs change mid-route.** The open count moves by the same amount as the new
total. If it drops below what's already claimed, the pickup shows a warning so the
volunteer can check before driving.

## Cost and safety
- This is tiny usage, but check your AWS free tier/credits and set a budget alert.
- The Function URL is public with no login, which is fine for a demo. Don't enter real
  phone numbers or addresses, and delete the Lambda, table and Amplify app after judging.

## 2-minute demo script
1. Problem (15s): "Donations pile up in one place while a shelter nearby has nothing."
2. Add 10 blankets and a request for 30.
3. Open the site in **two tabs**. In both, open the claim form for all 10. Confirm in tab 1, then tab 2.
   Tab 2 is refused. *This is your best moment.*
4. In the shelter card, **Change need** to 4. Show the warning on the pickup.
5. **Mark delivered** and show the counters update.
6. Close with the architecture: Amplify, Lambda, DynamoDB transactions.
"# Winter_4" 
