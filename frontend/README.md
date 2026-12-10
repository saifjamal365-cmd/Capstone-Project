# Front end

The NEXTSTEP website: the pages people see and use. Built with **Next.js 16 (React 19) + TypeScript + Tailwind CSS 4**,
in the HTU look (red `#e8343f`, near-square corners, Source Sans 3).

## Where things are

```
frontend/
├── src/
│   ├── app/                    PAGES — each folder is a web address
│   │   ├── (auth)/               sign-in pages: /login, /signup, /forgot-password, /reset-password
│   │   ├── onboarding/           first-time setup after sign-up (/onboarding)
│   │   ├── (main)/               the app after signing in (shared top bar + side menu in layout.tsx)
│   │   │   ├── page.tsx            home feed  (/)
│   │   │   ├── people/             search people and companies
│   │   │   ├── profile/            view a profile (/profile/[id]) and edit yours (/profile/edit)
│   │   │   ├── mentors/            smart mentor suggestions
│   │   │   ├── messages/           private chat
│   │   │   ├── questions/          Q&A
│   │   │   ├── events/             events calendar
│   │   │   ├── referrals/          job referrals
│   │   │   ├── resources/          shared files and links
│   │   │   ├── progress/           my progress timeline
│   │   │   ├── notifications/      notifications
│   │   │   ├── settings/           password, theme, privacy, delete account
│   │   │   └── admin/              admin dashboard (admins only)
│   │   ├── auth/confirm/         handles the links in sign-up and password emails
│   │   ├── suspended/            shown to suspended accounts
│   │   ├── not-found.tsx         404 page
│   │   └── layout.tsx            the outer page shell (fonts, theme)
│   │
│   ├── components/             BUILDING BLOCKS reused on many pages (post card, icons, buttons, charts …)
│   ├── lib/                    HELPERS: reading data (data.ts, qa.ts, events.ts), types, formatting
│   │   └── supabase/             the connection to the database (server.ts and client.ts)
│   ├── actions/                shared server actions (edit your content, report content)
│   └── proxy.ts                runs before every page: sends signed-out people to /login
│
├── public/                     images served as they are
├── .env.example                settings to copy into .env.local (database URL and key)
└── package.json                packages and commands
```

### Two kinds of code in this folder

| File | Runs in | Job |
|---|---|---|
| `page.tsx`, `layout.tsx` | the server, then the browser | build the page |
| files starting with `"use client"` | the browser | buttons, forms, theme switch, live updates |
| `actions.ts` (next to a page) | the server only | save something: post, send message, edit profile … |

The `actions.ts` files are a thin layer: they pass the request to the database in `../backend/supabase/`,
and the database decides if it is allowed. So the real back end is the database, not this folder.

## Commands

```bash
npm install        # first time only
npm run dev        # start at http://localhost:3000 (the database must be running: see ../backend)
npm run build      # check that everything builds for production
npm run lint       # check code style
```

Local test logins (local database only) are listed in `.env.example`.
