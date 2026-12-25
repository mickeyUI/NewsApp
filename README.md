# ZenaOne (NewsApp)

![Expo](https://img.shields.io/badge/Expo-54-000020?logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-0.81-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Auth_%26_Firestore-FFCA28?logo=firebase&logoColor=black)

A cross-platform mobile news application (**ZenaOne**) built with React Native, Expo, TypeScript, and Firebase — featuring breaking news carousels, personalized feeds, bookmarks, search, push notifications, and smooth authentication.

---

## Features

- **Breaking News Carousel** — Highlighted carousel for top stories right on the home feed (`BreakingNewsCarousel`).
- **Article Reader & Feed** — Clean news cards (`PostCard`), skeleton loading states (`SkeletonLoader`), and dedicated post view (`PostView`).
- **Authentication** — Email/link authentication and **Google Sign-In** powered by Firebase Auth.
- **Personalization & Bookmarks** — Save articles locally/with Firestore sync (`SavedScreen`, `savedPosts.ts`) and personalize the feed (`userPersonalization.ts`).
- **Search & Discovery** — Dedicated search screen (`Search.tsx`).
- **Push Notifications** — Firebase Cloud Messaging + Expo Notifications integration with notification history storage (`NotificationsScreen`).
- **Onboarding & Animated Splash** — Lottie-powered splash animation and first-run onboarding flow.
- **Analytics** — Event tracking via Firebase Analytics.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Mobile Framework** | Expo 54, React Native 0.81, React 19, TypeScript 5.9 |
| **Navigation** | React Navigation (Native Stack & Bottom Tabs) |
| **Backend & Services** | Firebase Auth, Cloud Firestore, Analytics, Cloud Messaging (`@react-native-firebase/*`, `firebase`) |
| **UI & Media** | `lucide-react-native`, `lottie-react-native`, `expo-linear-gradient`, Google Fonts (`Inter`, `Manrope`) |
| **Auth & Storage** | `@react-native-google-signin/google-signin`, AsyncStorage |
| **Build & Hosting** | EAS Build (`eas.json`), Firebase Hosting config |

---

## Project Structure

```text
NewsApp/
└── App/
    ├── assets/                 # Logos, splash artwork, and Lottie animation
    ├── components/             # BreakingNewsCarousel, PostCard, SkeletonLoader, ForegroundBanner
    ├── config/                 # firebaseConfig.js and shared types
    ├── hooks/                  # Auth routing, Firestore ops, saved posts, notifications, analytics
    ├── navigation/             # Navigation route types
    ├── screens/                # Home, PostView, Search, Saved, Notifications, Profile, Auth, Onboarding
    ├── public/                 # Firebase Hosting static files
    ├── App.tsx                 # App entry component
    ├── app.json                # Expo configuration (Android package: com.mickey.NewsApp)
    ├── eas.json                # EAS Build profiles
    ├── firebase.json           # Firebase project config
    └── package.json
```

---

## Getting Started

### Prerequisites

- Node.js 20+ and npm
- Expo CLI / EAS CLI (optional, for builds)
- A Firebase project configured for Authentication, Firestore, Messaging, and Analytics
- `google-services.json` for Android builds (configured via `GOOGLE_SERVICES_BASE64` during EAS pre-install)

### Installation

```bash
git clone https://github.com/mickeyUI/NewsApp.git
cd NewsApp/App
npm install
```

### Run Locally

```bash
# Start Expo dev server
npm start

# Run on Android
npm run android

# Run on iOS
npm run ios

# Run on Web
npm run web
```

> **Note:** Native Firebase (`@react-native-firebase/*`) and Google Sign-In require a development build or native run (`expo run:android` / `expo run:ios`) rather than standard Expo Go.

---

## Scripts

| Command | Description |
|---|---|
| `npm start` | Start the Expo development server |
| `npm run android` | Build and run the Android app |
| `npm run ios` | Build and run the iOS app |
| `npm run web` | Start the Expo web target |
| `npm run eas-build-pre-install` | Decodes `GOOGLE_SERVICES_BASE64` into `google-services.json` |

---

## License

License not yet specified.
