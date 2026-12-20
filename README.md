<p align="center">
  <img src="docs/banner.png" alt="Koode: a snake boat and a houseboat on the Kerala backwaters at sunset, framed by coconut palms" width="100%">
</p>

# Koode 🌴

**Share a cab from the airport or station with someone going your way.** Made for Kerala. 🛶

Rides start from Kochi airport, Ernakulam Junction and Thrissur railway station, and go to 28 areas from Palakkad to
Alappuzha.

Koode (കൂടെ, Malayalam for "together") matches travellers in Kerala who arrive at around the same time and are
heading in the same direction. They meet, take one cab, and split the fare fairly by distance.

## Features

- **Matching by route.** Riders are paired when their arrival times are close and sharing adds at most 15 minutes to
  the trip.
- **Fair fare split.** Enter the total fare and Koode works out each person's share from real road distances. The
  airport fee and any toll both riders pass are halved; a toll only one rider passes is theirs.
- **Private by default.** Phone numbers are shared only when both riders agree.
- **Built for real journeys.** Change your time after a delay, chat, find each other at the right terminal, and see
  your ride without internet.
- **Safety.** Women-only matching, trip sharing, one-tap 112, ratings, report and block.
- **Opens Uber** with the destination filled in.

Koode connects riders and does not handle payments. Fares shown before a ride are estimates.

## Tech stack

| Part | Built with |
| --- | --- |
| Mobile app | React Native, Expo, TypeScript |
| Server | Node.js with no third-party packages |
| Database | SQLite |
| Road distances | OpenStreetMap data through OSRM |
| Notifications | Expo push service |

## Getting started

**Requirements:** Node.js 22.13 or newer, and [Expo Go](https://expo.dev/go) on a phone on the same Wi-Fi network.

Start the server with sample riders:

```sh
cd server
npm run demo
```

Start the app in a second terminal:

```sh
cd app
npm install
npx expo start
```

Scan the QR code with Expo Go on Android or the Camera app on iPhone. In development, login codes are printed in the
server terminal. Use `npm start` instead of `npm run demo` to run without sample riders.

## Configuration

| Setting | Used by | Purpose |
| --- | --- | --- |
| `PORT` | Server | Port to listen on (default `4000`) |
| `DB_FILE` | Server | Path to the database file (default `koode.db`) |
| `OSRM_URL` | Server | Optional routing server for places without a saved distance |
| `EXPO_PUBLIC_API_URL` | App | Address of the hosted server |

The SMS provider for login codes is set in `server/sms.js` and is required when `NODE_ENV=production`. Push
notifications need an Expo project with Firebase credentials. Places, tolls and supported countries are in
`server/places.js`; run `npm run roads` in `server/` after changing places.

## Building for Android

```sh
cd app
npx eas-cli@latest build -p android --profile preview
```

Set `EXPO_PUBLIC_API_URL` for the build so that the installed app can reach your server.

## Tests

```sh
cd server && npm test
cd app && npm run check
```

## Project structure

```
app/               Mobile app
  src/             Screens, shared components and API client
  src/demo/        Browser demo that runs without a server
docs/              Images for this page
server/            API, matching and fare logic
  app.js           API routes
  logic.js         Matching and fare split
  places.js        Airports, stations, areas and tolls
  roads.js         Saved road distances
```

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database
License. Routing by [OSRM](https://project-osrm.org).
