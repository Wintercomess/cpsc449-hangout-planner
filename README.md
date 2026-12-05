# cpsc449-hangout-planner

CPSC 449 (Web Backend Engineering) group project: a group hangout planner built with Node.js, Express and MongoDB.

Planning a hangout in a group chat gets messy. In this app a friend group creates a group, invites people with a code, votes on dates and places, splits expenses, and claims tasks (who drives, who brings food). Every change shows up for everyone in the group right away, without refreshing.

**Live app:** https://cpsc449-hangout-planner.onrender.com/

**Team:** Jairo Santos, William Wang, Quoc Nguyen

> The app runs on Render's free plan, which sleeps after 15 minutes without traffic. The first request after that can take about 50 seconds while it wakes up.

## Features

- **Accounts:** register and log in with email and password (bcrypt-hashed passwords, JWT login tokens)
- **Groups:** create a group, join with an invite code, edit or delete the group (owner), leave a group, remove members (owner)
- **Roles per group:** owner, organizer and member, checked on the server for every request
- **Hangout voting:** propose date and place options, vote (one vote per category), finalize with the top votes, delete a hangout
- **Place search:** search for real places with LocationIQ while creating a hangout. Nearby places come first if the browser shares its location. Every place links to Google Maps
- **Tasks:** organizers create tasks, members claim them
- **Expenses:** add expenses and see each person's even share of the cost
- **AI itinerary:** Gemini writes a day plan for a destination, using Wikivoyage guide notes
- **Real-time updates:** votes, tasks, expenses, members and group changes update on every open page through Socket.IO

## Tech stack

| Part | Technology |
|---|---|
| Backend | Node.js 20+, Express 5 |
| Database | MongoDB Atlas, Mongoose |
| Auth | JWT (`jsonwebtoken`), bcrypt |
| Real-time | Socket.IO |
| Frontend | Plain HTML, CSS and JavaScript in `public/`, served by Express |
| Hosting | Render (backend + frontend), MongoDB Atlas (database) |

## Getting started (local)

Requires Node.js 20 or newer.

```bash
git clone https://github.com/Wintercomess/cpsc449-hangout-planner.git
cd cpsc449-hangout-planner
npm install
cp .env.example .env        # Windows PowerShell: copy .env.example .env
```

Fill in `.env` (ask in the group chat for the shared values, never commit `.env`):

| Variable | Required | What it is |
|---|---|---|
| `MONGODB_URI` | yes | MongoDB Atlas connection string |
| `JWT_SECRET` | yes | Any long random string, used to sign login tokens |
| `JWT_EXPIRES_IN` | no | How long a login lasts, default `2h` |
| `LOCATIONIQ_API_KEY` | for place search | LocationIQ access token |
| `GEMINI_API_KEY` | for AI itineraries | Google Gemini API key |
| `GEMINI_MODEL` | no | Gemini model, default `gemini-2.5-flash` |
| `PORT` | no | Default `3000` |

In MongoDB Atlas, **Network Access** must allow your IP address (or `0.0.0.0/0`), otherwise the server can't connect.

Then start the server:

```bash
npm run dev     # restarts automatically when you save a file
# or
npm start
```

You should see `MongoDB connected` and `Server running on http://localhost:3000`. Open http://localhost:3000/ to use the app, or check `GET http://localhost:3000/api/health`:

```json
{ "status": "ok", "db": "connected", "uptime": 3 }
```

## Project structure

```
src/
  server.js          loads .env, connects to MongoDB, starts Express + Socket.IO
  app.js             Express app: middleware, static frontend, routes under /api
  socket.js          Socket.IO setup and emitToGroup() for real-time events
  config/db.js       MongoDB connection
  routes/            URL -> controller mapping (all mounted under /api)
  controllers/       request handlers: read req, call models/services, send res
  services/
    itinerary.service.js   Gemini itinerary generation
    wikivoyage.service.js  Wikivoyage destination guides (summary + places)
  models/            Mongoose schemas
    User.js          account (name, email, bcrypt passwordHash)
    Group.js         group + members with per-group role and invite code
    Idea.js          hangout date/place options and their votes
    Task.js          tasks people claim
    Expense.js       expenses and who paid
  middleware/
    auth.middleware.js       requireAuth: checks the JWT (401 if missing or invalid)
    groupRbac.middleware.js  requireGroupRole: checks the user's role in the group (403)
    errorHandler.js, notFound.js
public/              frontend (plain HTML/CSS/JS)
  index.html         sign in / create account
  groups.html        my groups, create group, join with invite code
  group.html         one group: hangouts, tasks, expenses, members
```

## Authentication and roles

1. `POST /api/auth/register` or `POST /api/auth/login` returns a JWT.
2. The frontend stores it and sends `Authorization: Bearer <token>` with every request.
3. `requireAuth` checks the token and puts the user on `req.user` (401 if missing, invalid or expired).
4. For group routes, `requireGroupRole(...)` loads the group, looks up the user's role in `Group.members[].role`, and allows or blocks the request (403 if not a member or the role isn't allowed).

Roles belong to a user's **membership in a group**, not to the account, so someone can be the owner of one group and a member of another. Whoever creates a group becomes its owner. People who join with the invite code start as members, and the owner can make them organizers.

| Action | member | organizer | owner |
|---|:-:|:-:|:-:|
| View the group, suggest options, vote | ✅ | ✅ | ✅ |
| Claim tasks, add expenses | ✅ | ✅ | ✅ |
| Leave the group | ✅ | ✅ | ❌ (delete it instead) |
| Finalize votes, delete hangouts | ❌ | ✅ | ✅ |
| Create/delete tasks, edit/delete expenses | ❌ | ✅ | ✅ |
| Generate an AI itinerary | ❌ | ✅ | ✅ |
| Edit or delete the group | ❌ | ❌ | ✅ |
| Change roles, remove members | ❌ | ❌ | ✅ |

## API reference

All routes are under `/api`. 🔒 = needs `Authorization: Bearer <token>`.

**Auth**

| Method | Route | Who |
|---|---|---|
| POST | `/auth/register` | anyone |
| POST | `/auth/login` | anyone |
| GET | `/auth/me` | 🔒 logged in |

**Groups and members**

| Method | Route | Who |
|---|---|---|
| POST | `/groups` | 🔒 logged in (becomes owner) |
| GET | `/groups` | 🔒 logged in (only your groups) |
| GET | `/groups/:id` | 🔒 member+ |
| PATCH | `/groups/:id` | 🔒 owner |
| DELETE | `/groups/:id` | 🔒 owner (also deletes its hangouts, tasks and expenses) |
| POST | `/groups/join` `{ inviteCode }` | 🔒 logged in |
| GET | `/groups/:groupId/members` | 🔒 member+ |
| PATCH | `/groups/:groupId/members/:userId` `{ role }` | 🔒 owner |
| DELETE | `/groups/:groupId/members/:userId` | 🔒 owner |
| POST | `/groups/:groupId/leave` | 🔒 organizer or member |

**Hangouts and voting**

| Method | Route | Who |
|---|---|---|
| POST | `/groups/:id/ideas` `{ hangoutTitle, category, value }` | 🔒 member+ |
| GET | `/groups/:id/ideas` | 🔒 member+ |
| POST | `/groups/:id/vote` `{ ideaId }` | 🔒 member+ |
| POST | `/groups/:id/finalize` `{ hangoutTitle }` | 🔒 organizer+ |
| DELETE | `/groups/:id/hangouts/:title` | 🔒 organizer+ |

**Tasks and expenses**

| Method | Route | Who |
|---|---|---|
| POST | `/groups/:id/tasks` | 🔒 organizer+ |
| GET | `/groups/:id/tasks` | 🔒 member+ |
| PATCH | `/groups/:id/tasks/:taskId` | 🔒 member+ (claim) |
| DELETE | `/groups/:id/tasks/:taskId` | 🔒 organizer+ |
| POST | `/groups/:id/expenses` | 🔒 member+ |
| GET | `/groups/:id/expenses` | 🔒 member+ |
| PATCH | `/groups/:id/expenses/:expenseId` | 🔒 organizer+ |
| DELETE | `/groups/:id/expenses/:expenseId` | 🔒 organizer+ |

**External API routes**

| Method | Route | Who |
|---|---|---|
| GET | `/location/search?q=&lat=&lon=` | 🔒 logged in |
| POST | `/itineraries/groups/:groupId` | 🔒 organizer+ |
| GET | `/guides/search?q=` and `/guides?destination=` | anyone |
| GET | `/health` | anyone |

## External APIs

| API | Type | Used for | Key |
|---|---|---|---|
| LocationIQ Autocomplete | Public (free API key) | Place search when creating a hangout | `LOCATIONIQ_API_KEY` |
| Google Gemini | Private (API key, rate limited) | AI itinerary generation | `GEMINI_API_KEY` |
| Wikivoyage (MediaWiki API) | Public (no key) | Destination guides, also fed into Gemini | none |

### LocationIQ place search

`GET /api/location/search?q=claremont hills` returns up to 5 places. It uses LocationIQ Autocomplete, so partial names work. If the request includes `lat` and `lon` (the browser's location), up to 3 places within about 100 km come first, then worldwide results fill the rest. The frontend turns a result into a short label (`Main Beach Park, Laguna Beach, California`) and links every place option to Google Maps.

### Wikivoyage destination guides

`GET /api/guides/search?q=fullerton&limit=5` lists matching Wikivoyage articles (`title`, `snippet`, `url`).

`GET /api/guides?destination=Fullerton&types=see,do,eat,drink&limit=5` returns one destination guide:

```json
{
  "title": "Fullerton",
  "url": "https://en.wikivoyage.org/wiki/Fullerton",
  "summary": "Fullerton is an inland city in north Orange County...",
  "image": "https://thumb.wikimedia.org/...",
  "listings": {
    "see": [
      {
        "name": "Fullerton Arboretum",
        "description": "A collection of 4,000 plants from around the world on 26 acres...",
        "address": "1900 Associated Rd",
        "directions": "Yorba Linda exit off the 57 freeway",
        "hours": "8AM-4:30PM (extended hours in summer months)",
        "price": "Free - suggested $3 donation",
        "phone": "+1 714 278-3407",
        "url": "http://fullertonarboretum.org/",
        "coordinates": { "lat": 33.8872, "lng": -117.8828 }
      }
    ],
    "do": [], "eat": [], "drink": []
  },
  "guideSummary": "Wikivoyage guide for Fullerton: ...\nSee: Fullerton Arboretum, ...",
  "source": "Wikivoyage (CC BY-SA 4.0)"
}
```

- `types` (optional): any of `see, do, buy, eat, drink, sleep`. Default `see,do,eat,drink`.
- `limit` (optional): max places per type, 1-25, default 5.
- Destination names are matched with Wikivoyage search, so `los angeles` and `new york` work (disambiguation pages are skipped). Unknown places return `404`.
- Big cities such as Los Angeles and New York City put their places in district articles, so the main page can come back with empty `listings`. The summary is still returned.
- Responses are cached in memory for an hour.

The itinerary endpoint uses this automatically. If the request body has no `guideSummary`, it looks the destination up on Wikivoyage and passes the guide notes to Gemini. A failed lookup doesn't block the itinerary.

## Real-time updates (Socket.IO)

The server and the frontend share one Socket.IO connection. When a group page opens, it joins the room `group:<groupId>`. After every change, the server calls `emitToGroup()` and each open page reloads that part:

| Event | Sent when |
|---|---|
| `votes:updated` | an option is added, a vote is cast, or a hangout is deleted |
| `plan:finalized` | an organizer finalizes a hangout |
| `tasks:updated` | a task is created, claimed or deleted |
| `expenses:updated` | an expense is added, edited or deleted |
| `members:updated` | someone joins or a role changes |
| `members:removed` | someone leaves or is removed (the removed person is sent back to their groups) |
| `group:updated` / `group:deleted` | the owner edits or deletes the group |

To see it: open the same group in two browsers (for example a normal and an incognito window, logged in as different users) and vote in one.

## Deployment

The app is deployed on **Render** as a Web Service connected to this GitHub repo, so every push to `main` redeploys it.

- Build command: `npm install`
- Start command: `npm start`
- Environment variables: the same as `.env` above (set in Render's dashboard, not in the repo)
- MongoDB Atlas **Network Access** allows `0.0.0.0/0`, because Render's servers don't have fixed IP addresses

Express serves both the API (`/api/...`) and the frontend (`public/`), so the one Render URL is the whole app.

## Git workflow

Work on your own branch and open a pull request into `main`:

```bash
git checkout -b feature/groups-api
# ...make changes...
git add .
git commit -m "Add POST /api/groups"
git push -u origin feature/groups-api
```

Express 5 forwards errors thrown in `async` handlers to the error handler, so controllers don't need try/catch. Mongoose validation errors become `400`, bad ids become `400`, and duplicate keys become `409`.
