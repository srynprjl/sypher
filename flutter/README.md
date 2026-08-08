# Sypher Flutter client

Material 3 mobile/desktop client for the Sypher backend — the *same* REST API
and WebSocket protocol as the web app, so there is nothing server-side to
change.

## Run it

```bash
cd flutter
flutter pub get

# Local dev backend:
flutter run --dart-define=API_BASE=http://localhost:3001

# Or your deployed backend:
flutter run --dart-define=API_BASE=https://api.yourdomain.com
```

> **Web backend note:** the web app is a Vite SPA — you need the Node API
> running (`npm start` in the repo root) for the app to do anything. Android
> emulators reach `http://10.0.2.2:3001` instead of `localhost`.

## Structure

```
lib/
  main.dart                 entry + session restore
  config.dart               API_BASE / WS URL (--dart-define)
  theme.dart                Material 3 ember theme
  api/api_client.dart       REST client + tiny cookie jar (session + CSRF)
  services/socket_service.dart  /ws client (reconnect + typed events)
  pages/
    login_page.dart         login / register (one account system)
    home_page.dart          sidebar servers + channels
    chat_page.dart          messages + composer, realtime via the socket
```

## How it connects

- **Auth** — identical flow to the web: `POST /api/auth/login|register` sets the
  session cookie; `X-CSRF-Token` is echoed from the `sypher_csrf` cookie on
  state-changing requests. `ApiClient` handles both with a small in-memory jar.
- **Servers** — `GET /api/servers` (sidebar, synced for accounts) and
  `GET /api/servers/:id` (channels).
- **Realtime** — `SypherSocket` joins a channel over `/ws` and the chat page
  applies `message:new/update/delete` events to the list, mirroring the web
  app's TanStack cache writes.
- **Identity** — guests get an `X-Guest-Id` header; log in to sync servers
  across devices and create your own.

## Next steps (easy wins)

- [ ] Persist the guest id + session cookie with `shared_preferences`
- [ ] Invite links: parse `sypher://s/<id>` deep links (web uses `/s/:id`)
- [ ] Emoji/GIF/upload composer — `POST /api/upload` is already server-side ready
- [ ] Voice rooms — the WS already relays `voice:signal`; add the WebRTC mesh
      (package: `flutter_webrtc`) for a native voice experience
- [ ] Pull-to-refresh + infinite scroll for older messages (`?before=<id>`)
