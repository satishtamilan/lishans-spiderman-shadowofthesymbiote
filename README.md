# Spider-Man: Shadow of the Symbiote (fan game)

A 3D open-world Spider-Man browser game built with Three.js. It has no build step and no asset files, so the whole folder is a static website.

## Play locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

(Or `npx serve .`.) Opening `index.html` directly from disk will not work, because browsers block ES modules on `file://`.

## Host online

Upload this folder as-is to any static host:

- **GitHub Pages**: push to a repo, then go to Settings → Pages → Deploy from branch → `/ (root)`.
- **Netlify / Cloudflare Pages / Vercel**: create a new site from the repo (or drag-and-drop the folder). Leave the build command empty and set the publish directory to `/`.
- **itch.io**: zip the folder, upload it as an HTML game, and tick "This file will be played in the browser".

## Features

- **Story**: six chapters (meteor crash, Sandman, black suit, New Goblin, bell tower, Venom), then free roam.
- **Spider allies**: Ghost-Spider, Miles Morales, and Spider-Man 2099 join during the story. Press G to call one.
- **Day/night cycle**: moving sun and moon, stars, lit windows, and street lamps. Time and day length are set in the pause menu.
- **Weather**: clear, cloudy, rain, thunderstorm, fog, and snow, either dynamic or locked. Roads get wet, roofs collect snow, and wind affects swinging. Rain weakens Sandman and thunder stuns Venom.
- **Crime system**: five crime types that spawn more often at night. Each of the four districts has a crime level that drops as you clean it up and rises when criminals escape. You earn XP and level up.
- **Movement**: web-swinging, web-zip, wall-crawling, combo combat, web shots, dodging, and spider-sense.
- **Phones and tablets**: touch controls appear automatically. A joystick on the left moves (push to the edge to sprint), dragging on the right looks around, and on-screen buttons handle jump/swing, punch, web, zip, dodge, pause, map, ally, and suit. Landscape is recommended, and graphics default to Low on phones.
- **Online co-op (2 players)**: from the title screen choose *Co-op Online*. One player hosts and shares the 5-letter room code; the other enters it and joins. Both players swing through the same city in free roam, with the same time, weather, crimes, and enemies. Players connect peer-to-peer (WebRTC through the free PeerJS cloud server). If a direct link can't be made, for example a phone and a computer behind a strict router, the game falls back to relaying through free public MQTT brokers (HiveMQ, EMQX). No game server is needed. Car-chase crimes are off in co-op, and the story stays single-player.

Progress is saved in the browser (localStorage).

## Controls

WASD move · Mouse look · Shift sprint · Space jump/hold to swing · E web-zip · Left click punch · F web shot · Q dodge · C let go of wall · G call ally · B symbiote suit · M map · Esc pause

Unofficial, non-commercial fan project. Spider-Man and related characters are property of Marvel.
