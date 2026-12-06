# CampusPulse frontend

React + Vite frontend for CampusPulse. All API requests use the hosted service at `https://tanshu.onrender.com` by default. The local `backend` folder is not part of the frontend setup.

## Run locally

```sh
npm install
npm run dev
```

To override the API origin, copy `.env.example` to `.env.local` and set `VITE_API_BASE_URL`.

## Connected API routes

- `GET /api/events` — event discovery and counts
- `GET /api/events/{id}` — selected event details
- `POST /api/registrations` — save a spot with `{ "user_id": "…", "event_id": "…" }`
- `GET /api/me/registrations?user_id=…` — attendee’s saved spots
- `GET /api/events/{id}/registrations` — attendee list in Organizer view

There is no sign-in or authentication flow. The user ID field is passed as a plain API identifier and kept in this browser’s local storage. Enter an ID already known to the event service to view its registrations or create a registration.
