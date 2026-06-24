# راهنمای استقرار و معماری تولید پلتفرم Fast Mobile
این مستند حاوی راهنمای جامع برای راه‌اندازی، کانفیگ متغیرهای محیطی و استقرار زیرساخت‌های ابری پلتفرم **Fast Mobile** در محیط تولید (Production) است.

---

## ۱. ساختار کامل مونو‌ریپو پروژه (Monorepo Directory Structure)

```text
fast-mobile-monorepo/
├── Dockerfile                  # فایل بیلد کانتینر برای استقرار در Google Cloud Run
├── package.json                # وابستگی‌ها و اسکریپت‌های پروژه اصلی
├── tsconfig.json               # تنظیمات تایپ‌اسکریپت برای کل مونو‌ریپو
├── vite.config.ts              # پیکربندی بیلد فرانت‌اند برای Vite
├── index.html                  # بدنه اصلی نرم‌افزار تک‌صفحه‌ای (SPA)
├── .env.example                # راهنمای متغیرهای محیطی تولید
│
├── src/                        # کدهای بخش کلاینت (Telegram Mini App)
│   ├── main.tsx                # نقطه ورود اصلی ری‌اکت
│   ├── App.tsx                 # کامپوننت روت و ناوبری اپلیکیشن
│   ├── index.css               # استایل‌های سراسری با Tailwind CSS و متغیرهای تلگرام
│   ├── types.ts                # تعاریف تایپ‌های داده (TS Interfaces)
│   │
│   ├── components/             # اجزای رابط کاربری
│   │   ├── HomeDashboard.tsx   # منوی اصلی و پنل دک بازیکن
│   │   ├── ProfileSetup.tsx    # اتصال تگ کلش رویال
│   │   ├── MatchmakingScreen.tsx # لابی جستجو، اتصال P2P و ثبت نتایج
│   │   ├── BottomNav.tsx       # ناوبری شناور زیرین هماهنگ با تم موبایل
│   │   └── TelegramBotSim.tsx  # شبیه‌ساز چت و وب‌هوک ربات تلگرام در محیط توسعه
│   │
│   └── lib/
│       └── firebase.ts         # کلاینت کانفیگ SDK فایربیس (Auth / Realtime DB)
│
└── server.ts                   # سرور بک‌اند اصلی (Express + grammY + Firebase Admin SDK)
```

---

## ۲. راه‌اندازی فرانت‌اند و کلاینت فایربیس (Firebase Client SDK)

برای ذخیره‌سازی وضعیت آنلاین بازیکنان و ثبت زنده در صف انتظار مچمیکینگ، فایل کانفیگ کلاینت در مسیر `/src/lib/firebase.ts` قرار می‌گیرد:

```typescript
import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getDatabase } from "firebase/database";

const firebaseConfig = {
  apiKey: "AIzaSyAsXXXXXXXXXXXXXX_XXXXXXX",
  authDomain: "fast-mobile-p2p.firebaseapp.com",
  databaseURL: "https://fast-mobile-p2p-default-rtdb.firebaseio.com",
  projectId: "fast-mobile-p2p",
  storageBucket: "fast-mobile-p2p.appspot.com",
  messagingSenderId: "98765432101",
  appId: "1:98765432101:web:xxxxxxxxxxxx"
};

// مقداردهی اولیه فایربیس
const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
export const rtdb = getDatabase(app);
```

---

## ۳. پیاده‌سازی بک‌اند با Firebase Admin SDK و ربات تلگرام (grammY)

کد یکپارچه بک‌اند در `server.ts` از وب‌هوک تلگرام و متدهای تایید کلش رویال استفاده می‌کند. در ادامه بخش لود سرویس ادمین فایربیس به صورت ایمن پیاده‌سازی شده است:

```typescript
import admin from "firebase-admin";

// لود ایمن کلید خصوصی و اعتبارنامه‌های فایربیس از متغیرهای محیطی
if (process.env.FIREBASE_PROJECT_ID) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    }),
    databaseURL: process.env.FIREBASE_DATABASE_URL
  });
  console.log("Firebase Admin SDK initialized successfully!");
}
```

---

## ۴. استقرار روی Google Cloud Run (بک‌اند و وب‌هوک)

سرویس Google Cloud Run پلتفرمی تمام‌ابری با قابلیت **Scale-to-Zero** است که به بهترین شکل با نوسانات کاربران مینی‌اپ همگام می‌شود.

### ۱. بیلد و پوش کانتینر به Google Artifact Registry:
```bash
# ایجاد ریپازیتوری در کانتینر رجیستری گوگل کلاد
gcloud artifacts repositories create fastmobile-repo \
    --repository-format=docker \
    --location=us-east1

# ساخت ایمیج داکر با استفاده از داکرفایل موجود در ریشه پروژه
docker build -t us-east1-docker.pkg.dev/[PROJECT_ID]/fastmobile-repo/backend-service:latest .

# پوش به سرورهای گوگل کلاد
docker push us-east1-docker.pkg.dev/[PROJECT_ID]/fastmobile-repo/backend-service:latest
```

### ۲. استقرار روی Cloud Run:
```bash
gcloud run deploy fastmobile-backend \
    --image=us-east1-docker.pkg.dev/[PROJECT_ID]/fastmobile-repo/backend-service:latest \
    --platform=managed \
    --region=us-east1 \
    --allow-unauthenticated \
    --port=3000 \
    --set-env-vars="NODE_ENV=production,TELEGRAM_BOT_TOKEN=your_token,CLASH_ROYALE_API_KEY=your_key,FIREBASE_PROJECT_ID=your_id"
```

---

## ۵. استقرار فرانت‌‌اند و بک‌باند یکپارچه روی Google Cloud Run (`https://fast-mobile-203348753782.us-east1.run.app`)

در معماری یکپارچه (Full-Stack Containerized)، نیازی به استفاده از هاست‌های مجزا مانند Cloudflare Pages نیست. فست موبایل طوری مهندسی شده است که هم فایل‌های استاتیک فرانت‌اند (React/Vite) و هم سرویس بک‌اند (Express/Node.js) را درون یک کانتینر واحد و روی پورت ۳۰۰۰ اجرا کند. 

مزیت این مدل:
- حذف مشکلات CORS به دلیل یکسان بودن دامنه کلاینت و سرور.
- عدم نیاز به تنظیمات پیچیده Cloudflare Pages یا آپلودهای سنگین روی Wrangler.
- کاهش تاخیر در ارتباط Mini App با APIهای مچمیکینگ.

### روند اجرای یکپارچه در کانتینر:
۱. هنگامی که دستور بیلد در داکرفایل اجرا می‌شود (`npm run build`)، دو کار همزمان انجام می‌گیرد:
   - فایل‌های استاتیک کلاینت در پوشه `dist/` ساخته می‌شوند.
   - کدهای سرور توسط `esbuild` کامپایل و فشرده شده و فایل خروجی در `dist/server.cjs` ذخیره می‌گردد.
۲. در محیط تولید، سرور Express استاتیک‌فایل‌های درون `dist/` را به عنوان فرانت‌‌اند مینی‌اپ سرور می‌کند و روت‌های `/api/*` را هم مدیریت می‌نماید.

بنابراین، با استقرار پروژه روی آدرس فعال شما یعنی:
`https://fast-mobile-203348753782.us-east1.run.app`
فرانت‌اند و بک‌اند با پایداری حداکثری و به صورت کاملاً هماهنگ به خدمت‌رسانی ادامه خواهند داد.

---

## ۶. فعال‌سازی وب‌هوک تلگرام (Telegram Webhook Binding)

پس از استقرار بک‌اند روی گوگل کلادران و دریافت آدرس سرویس (مثال: `https://fastmobile-backend-xxxxx.run.app`)، دستور زیر را در ترمینال یا مرورگر خود وارد کنید تا ربات سیگنال‌های وب‌هوک را مستقیماً به کانتینر ارسال کند:

```bash
curl -X POST "https://api.telegram.org/bot[YOUR_TELEGRAM_BOT_TOKEN]/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url": "https://fastmobile-backend-xxxxx.run.app/api/bot-webhook"}'
```

با این تنظیمات، هر زمان دکمه بازی فشرده شود، مچمیکینگ در بستر وب‌هوک و Realtime Database فایربیس به صورت آنی هماهنگ خواهد شد.
