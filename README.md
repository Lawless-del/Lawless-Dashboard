# Lawless Dashboard

A fullscreen desktop dashboard built to run on a PC and show on a TV. It comes with a clock, weather, a weather radar, stock market, crypto, gas prices, sports scores, a photo frame, Spotify, Home Assistant, a calendar with countdowns, network health, server stats from Portainer, a verse of the day, a lofi radio player, a world radio browser, a flight radar, a space & sky panel, and a SolarWinds Service Desk ticket queue. Everything is set in one file, `config.json`, and the screen reloads itself when you save it.

![Dashboard preview](docs/preview.png)

## Download (no setup)

Get the file for your computer from the [latest release](../../releases/latest):

| Computer | File | How to start it |
| --- | --- | --- |
| Windows | `Lawless-Dashboard-<version>-portable.exe` | Run it. Nothing to install. |
| Linux | `Lawless-Dashboard-<version>-linux-x86_64.AppImage` | Make it executable (`chmod +x`, or Properties › Allow executing) and run it. Updates itself, like the Windows .exe. |
| Linux (Debian, Ubuntu, Mint) | `Lawless-Dashboard-<version>-linux-amd64.deb` | `sudo apt install ./Lawless-Dashboard-<version>-linux-amd64.deb`, then open it from the app menu. |
| Mac with Apple chip (M1 and later) | `Lawless-Dashboard-<version>-mac-arm64.dmg` | Open it and drag the app to Applications. See the note below for the first start. |
| Mac with Intel chip | `Lawless-Dashboard-<version>-mac-x64.dmg` | Same as above. |

On Ubuntu, the .deb is the easiest. If the AppImage won't start there, install FUSE 2 (`sudo apt install libfuse2t64` on Ubuntu 24.04, `libfuse2` on older ones); on Ubuntu 24.04 and newer it may also need to be started with `--no-sandbox`.

Press **Ctrl+,** (**Cmd+,** on a Mac) to open its `config.json`, edit, and save. The packaged app keeps that file in:

- Windows: `%APPDATA%\lawless-dashboard\`
- Linux: `~/.config/lawless-dashboard/`
- Mac: `~/Library/Application Support/lawless-dashboard/`

**First start on a Mac.** The Mac app isn't signed with a paid Apple Developer certificate, so macOS (Gatekeeper) says it "can't be checked for malicious software" and won't open it with a double-click the first time. To allow it once:

1. Double-click the app and press **Done** (or **OK**) on the warning.
2. Open **System Settings › Privacy & Security**, scroll down to the note about Lawless Dashboard, and press **Open Anyway**, then enter your password.

After that it opens normally. (On macOS 14 and older you can instead right-click the app, choose **Open**, then **Open**.) If it says the app "is damaged", run `xattr -cr "/Applications/Lawless Dashboard.app"` in Terminal once. The Mac app doesn't update itself: when Settings › Updates says there's a new version, download the new .dmg and drag it over the old one.

## Quick start from source

1. Install [Node.js](https://nodejs.org) (LTS version).
2. Windows: double-click `start-dashboard.bat`. Linux or Mac: run `./start-dashboard.sh` in a terminal. The first run installs dependencies and creates `config.json` from `config.example.json`.
3. Edit `config.json` and save. The dashboard updates right away.

Or from a terminal: `npm install` then `npm start`.

### Keys

| Key | Action |
| --- | --- |
| S | Open settings (turn widgets on/off, themes, text size) |
| E | Arrange widgets (drag to move, drag the corner to resize) |
| K | Karaoke mode: full-screen lyrics for what's playing on Spotify |
| Esc | Close settings, karaoke mode, or finish arranging |
| F11 | Toggle fullscreen |
| F5 or Ctrl+R | Reload |
| Ctrl+Q | Quit |
| Ctrl+, | Open config.json in your text editor |

On a Mac, Cmd works in place of Ctrl. Some Mac keyboards need **fn** held for F5, F11 and F12.
| F12 | Developer tools (to see errors) |

### Show it on the TV

Open Settings (press **S**) and pick your TV under **Screen**. The dashboard moves there right away and remembers it, and it goes back there if the TV is unplugged and plugged in again. **Identify screens** shows a big number on each one. (In `config.json` this is `display.monitorId`, or `display.monitor` for the screen number, `0` being the first.) If text is too small or too big from the couch, change the text size in Settings (or `display.scale`, for example `1.4`).

To start it when the computer starts:

- Windows: press Win+R, type `shell:startup`, and put a shortcut to the .exe (or to `start-dashboard.bat`) in that folder.
- Linux: add it under your desktop's Startup Applications, or put a `.desktop` file that runs the AppImage in `~/.config/autostart/`.
- Mac: System Settings › General › Login Items › **+**, and pick Lawless Dashboard.

## Touch screens

The dashboard works on a touch screen, such as a Surface mounted on a wall. Turn on **Settings › Display › Touch screen mode** (Auto turns it on by itself when the screen supports touch). In touch screen mode:

- Tap anywhere to bring up the **Settings** and **Arrange** buttons, so no keyboard is needed. They hide again after a few seconds. The wake-up tap only shows the buttons; it doesn't also press whatever is under your finger.
- **Press and hold** any widget for a moment to start arranging. Drag to move, drag an edge or corner to resize, and tap **Done** when finished.
- Buttons, switches and resize handles are bigger, and Home Assistant, Spotify and radio controls are sized for fingers.
- Tapping a scrolling list (Markets, Crypto, Sports, Home, Server) holds it still for 10 seconds.
- Pinch-zoom and long-press menus are turned off, so stray touches don't mess up the screen.

**Settings › Display** also has a **Full screen** switch and an **Exit** button, in place of F11 and Ctrl+Q.

## Voice control

Turn on **Settings › Voice control**, then say **"Hey Dashboard"** and a command. You can say it in one breath ("Hey Dashboard, night mode") or pause after "Hey Dashboard" until the mic icon lights up.

It only reacts to a clearly spoken "Hey Dashboard", so music, TV or the dashboard's own radio shouldn't wake it. If it ever misses you while music is loud, say the wake phrase and the command in one breath ("Hey Dashboard, pause"), which it trusts more than "Hey Dashboard" on its own.

Things you can say:

| Say | It does |
| --- | --- |
| what's the weather / weather briefing / weather report / forecast | Read the current weather and today's forecast aloud, with a card on screen |
| stop talking / be quiet | Stop the briefing |
| night mode / go to sleep / good night | Show the night clock now |
| wake up / good morning | Wake the screen |
| show weather / hide markets (any widget: clock, weather, markets, music, world radio, sports, radar, photos, crypto, gas prices, spotify, home, calendar, network, server, verse, chores, formula one...) | Turn a widget on or off |
| ocean theme / midnight theme / daylight theme ... | Switch theme |
| christmas theme / halloween theme / live weather / seasonal themes / theme packs off | Theme packs |
| start karaoke mode / karaoke mode / show lyrics | Full-screen lyrics for the Spotify song |
| stop karaoke / hide lyrics | Close karaoke mode |
| play music / pause / next song / previous song | Spotify if it's playing, otherwise the Lofi radio |
| turn on the lamp / turn off the lamp / lamp on / lamp off | Your Home Assistant lamp (see below) |
| bigger text / smaller text | Text size |
| open settings / close settings / reload | |

**Lamp:** with Home Assistant connected, pick the lamp under **Settings › Voice control › Lamp**. Left on Automatic, it switches the lights and switches with "lamp" in their name (only the ones on your Home widget, if any are there).

**Weather briefing:** it uses the voices built into the computer (only ones that run on it), so nothing is sent anywhere. Windows and Mac have voices already. On Linux, install speech-dispatcher and a voice, for example `sudo apt install speech-dispatcher espeak-ng`; without them the briefing shows on screen only. Pick the voice or press **Try it** under Settings › Voice control. The phone remote has a Weather briefing button too, and that works even with voice control off.

Privacy:

- It's **off by default**. While it's on, a small mic icon shows in the bottom-left corner. Turning it off closes the microphone.
- Speech is recognized **on this PC** with [Vosk](https://alphacephei.com/vosk/), an offline speech recognizer. No audio is recorded, saved or sent anywhere.
- The first time you turn it on, it downloads the English speech model (about 40 MB) once, and checks it against a known fingerprint. It's saved in `voice-model/` next to config.json.
- Listening runs in a separate hidden window that can only report the words it heard. The dashboard page itself never gets the microphone.
- If Windows blocks the mic, allow desktop apps under Windows Settings › Privacy & security › Microphone.
- On a Mac, the first time you turn it on macOS asks to let Lawless Dashboard use the microphone. If you said no, allow it under System Settings › Privacy & Security › Microphone, then turn voice control off and on.

## Theme packs and live weather

Under **Settings › Theme › Theme packs**:

- **By date** (the default) switches to a holiday or seasonal look on its own, with a light animated effect over the screen:
  New Year's (fireworks), Valentine's (hearts), St. Patrick's (clovers), Spring (petals), Summer (fireflies), Fourth of July (fireworks), Fall (leaves), Halloween (bats), Thanksgiving week (leaves), Christmas (snow) and Winter (snow). Your own theme comes back between them.
- **Live weather** follows the weather where you are (your location in Settings) and the time of day. The colors change for dawn, day, dusk and night, and the screen shows rain, drizzle, lightning, snow, fog, clouds, sunshine or stars to match. It checks the weather every 10 minutes.
- **Off** keeps your theme all year.
- Tap a pack to keep it on whatever the date. Tap it again to go back to By date.
- Picking one of the regular themes turns packs off, so the theme you picked shows.
- The effects never block taps. They pause in night mode, and when **Moving background** is off.
- The phone remote can switch packs too.

## Low power mode

For laptops and tablets (a Surface, say) that run warm. **Settings › Display › Low power mode**:

- **Off** (the default) shows everything as designed.
- **On battery** switches to low power only while the device is unplugged. Desktop PCs always count as plugged in.
- **On** always uses low power.

Low power keeps the background still, draws theme pack and weather effects 15 times a second with half as many flakes and drops (at the same speed), skips the glass blur behind menus and the looping radar sweep.

Even with it off, the dashboard is built to go easy on the graphics chip: the soft background glow is drawn as a gradient instead of a live blur, scrolling lists are moved by the graphics side at the screen's own refresh rate (no work for the page), theme effects share one 30 frames a second clock, and nothing draws while the night view is up.

If Settings › Display shows a warning that graphics acceleration is off, Windows isn't letting the app use the graphics chip (an old or blocked graphics driver, or a Remote Desktop session). Then the CPU draws every frame and motion gets choppy on any app. Updating the graphics driver fixes it; Low power mode helps in the meantime.

## Night mode

Turn on **Settings › Display › Night mode** and pick the hours (10 PM to 6 AM by default). During those hours the dashboard fades to a big, dimmed clock on black, so a TV or wall screen doesn't light up the room. **Brightness** sets how bright the clock is.

- Tap the screen, move the mouse or press a key to see the full dashboard. It goes back to the clock after a minute without use.
- The tap that wakes it only wakes it, so it won't press a button by accident.
- The clock moves a little each minute so the screen doesn't burn in.
- **Try it** shows the night view right away.
- Night mode doesn't stop automatic updates. They still install between 3 and 5 AM.

## Formula 1

Add the **Formula 1** widget in Settings › Widgets. It shows:

- The next race with a countdown, and the next session (practice, sprint, qualifying) in your PC's time zone. During a session it shows LIVE.
- **Last race** results, **Drivers** and **Teams** standings, with team colors. Tap a tab to switch; it also rotates every 15 seconds (turn that off, or pick the starting view, under the widget's Options).
- After the last race of the year, it counts down to next season's opener.

Data comes from the free [Jolpica F1 API](https://github.com/jolpica/jolpica-f1) (the successor to Ergast), with no key needed. It's cached so the dashboard stays well under the API's limits.

## Chores and to-do lists

Add the **Chores & To-do** widget in Settings › Widgets. Tap an item to check it off. **+ Add** adds an item right on the dashboard, and **Clear checked** removes finished ones.

- It starts with two lists, Chores and To-do. Switch lists with the tabs at the top of the widget. Add more lists, pick which one shows, or hide checked items under the widget's **Options**.
- Chores can repeat **daily** or **weekly**. A checked chore comes back unchecked the next day (weekly ones on Sunday).
- If Home Assistant is connected, its to-do lists (Shopping List, Local To-do, Google Tasks and so on) show up too, marked HA. Changes go straight to Home Assistant. This needs Home Assistant 2024.8 or newer.
- The easiest way to edit is the **phone remote**: add items, tap the text to edit it, tap the circle to check it, tap **Once / Daily / Weekly** to change how a chore repeats, and × to remove it.
- Your lists are saved in `todo-lists.json` next to config.json (on this PC only, never in the repo).

## Notepad

Add the **Notepad** widget in Settings › Widgets, then draw on it from the phone remote's **Notepad** section. Your lines show up on the screen live, while your finger is still moving, so it works for quick notes ("Milk!", "Back at 6"), doodles, or a tic-tac-toe game.

![Notepad widget](docs/notepad-1.19.png)

- Pick from 8 colors (white follows the theme's text color), an eraser, and 4 pen sizes. **Undo** takes away the last line; **Clear** (tap twice) wipes the page.
- **Full screen** on the phone gives you the whole screen to draw on. Turn the phone sideways for a wide widget.
- The page takes the shape of the widget on the TV, so what you draw on the phone lands in the same spot. Resize the widget while the page is blank to change its shape.
- On a touch screen (or with a mouse) you can draw right on the widget too. Move the mouse or touch the widget to show the pens.
- Several phones can draw at once, and each sees the others' lines within a second or two.
- The drawing is saved in `notepad.json` next to config.json (on this PC only), so it's still there after a restart.

<img src="docs/notepad-phone-1.19.png" alt="Notepad on the phone remote" width="320">

## Phone remote

Change the dashboard from your phone's browser: draw on the notepad, add, edit and check off chores and to-do items, turn widgets on and off, pick a theme, change the text size, and switch night mode (or show the night view or wake the screen right now).

1. On the dashboard, open **Settings › Phone remote** and turn it on. The first time, Windows asks whether to let Lawless Dashboard through the firewall: allow it on **private networks** only. A Mac asks whether to accept incoming network connections (press **Allow**) and, on newer macOS, to find devices on the local network (also **Allow**). Linux usually doesn't ask; if you've turned on a firewall such as ufw, allow port 8790 from your home network (`sudo ufw allow from 192.168.0.0/16 to any port 8790`).
2. Press **Pair a phone**. A QR code and a 6-digit PIN show for 5 minutes.
3. On a phone on the same Wi-Fi, scan the code (or open the address shown and type the PIN).

How it stays safe:

- It's off until you turn it on, and it only answers devices on your local network.
- Each phone has to be paired on the dashboard itself. Five wrong PINs close pairing.
- Each paired phone gets its own key. Only a scrambled copy (hash) is saved, under `secrets.remote` in config.json. Remove a phone in Settings, or press **Unpair this phone** on the phone.
- The phone page can only do the things listed above (and edit your chore and to-do lists and the notepad). It never sees config.json, API keys or tokens.
- It uses port 8790. To use another, set `"remote": { "port": 8791 }` in config.json.

## Updates

The portable `.exe` updates itself. When it starts, and every 6 hours while it runs, it checks the releases repo on GitHub for a newer version. When it starts, it downloads the new `.exe` next to itself, closes, swaps the files with a small helper (so Windows never blocks it) and restarts (a small "Updating" note shows in the corner). If an update turns up while it's running, it downloads in the background and installs between 3 and 5 AM so the TV isn't interrupted. **Settings › Updates** shows the version, has **Check now** / **Update now**, and a switch to turn automatic updates off.

The Linux AppImage updates itself the same way (Linux lets a running file be replaced, so it just swaps the file and restarts). The Windows zip, the Linux .deb, the Mac app and running from source only show that a newer version is available.

Updates come from this public repo's GitHub releases (`updateRepo` in `package.json`), so no token is needed or stored. To ship an update, publish a release with a higher version tag (for example `v1.8.1`) that includes the `Lawless-Dashboard-<version>-portable.exe` file. Publishing the release starts the **Build Linux and Mac** GitHub Action, which builds the Linux and Mac files on GitHub's machines and adds them to the same release a few minutes later (see the Actions tab). The tag has to match the `version` in `package.json`.

## Arrange widgets

Press **E**, or move the mouse and click **Arrange** in the bottom-right corner.

- **Move:** drag a widget. Widgets in the way slide over to make room.
- **Resize:** drag any edge or corner. Growing into a neighbor shrinks it from that side (it never goes below half a cell), or pushes it into free space.
- **Fine control:** widgets snap to quarter cells by default. Change the step under Settings > Display > **Snap to** (whole, ½, ¼ or ⅛ cell), or hold **Shift** while dragging for the finest step.
- A badge shows the size as you drag, for example **2½ × 1¼** cells. Blue means it fits; red means it doesn't.

The new layout is saved to `config.json` right away. Press **E** or **Esc** when you're done.

## Settings menu

Press **S**, or move the mouse and click the gear icon.

- **Location:** search for your city once, and Weather, Weather Radar, Gas Prices, Flight Radar and Space & Sky all use it. Switch between °F and °C here too.
- **Screen:** choose which monitor the dashboard shows on.
- **Widgets:** switch each widget on or off. A widget you turn on goes back to its old spot, or the first free space. Widgets marked **New** aren't in your `config.json` yet; switching one on adds it. Widgets with an **Options** button have their own settings: sports teams, crypto coins, the photo folder, the radar map area, the gas price state, which Home Assistant entities to show, calendar days and countdowns, the network speed test schedule and devices to watch, and the Bible translation.
- **Spotify:** paste your Spotify Client ID and press Connect. See [Spotify](#spotify) below.
- **Home Assistant:** enter your Home Assistant address and an access token. See [Home Assistant](#home-assistant) below.
- **Calendar:** add your Google Calendar (or any iCal) links. See [Calendar](#calendar) below.
- **Portainer:** enter your Portainer address, an access token and the environment name. See [Server stats](#server-stats) below.
- **Theme:** pick one of 8 color themes (Midnight, Aurora, Sunset, Ocean, Ember, Grape, Graphite, Daylight), or choose your own accent colors.
- **Display:** text size, grid columns and rows (add a row to make room for more widgets), snap step for arranging, whether the background slowly moves, and [Low power mode](#low-power-mode).

Everything you change is saved to `config.json`. To add your own theme, edit `renderer/themes.js`.

## Layout in config.json

The screen is a grid. `grid.columns` and `grid.rows` set its size, and each widget has a `position`:

```json
{ "type": "weather", "position": { "col": 3, "row": 1, "colSpan": 2, "rowSpan": 1 }, "refreshSeconds": 600, "options": { ... } }
```

Move a widget by changing `col` and `row`, make it bigger with `colSpan` and `rowSpan` (fractions down to eighths work, such as `2.5` or `1.25`), hide it with `"enabled": false`, and rename its header with `"title"`. The Arrange mode and Settings menu write these same values for you.

`display.preset` picks the color theme. You can also set `accent`, `accent2` and `background` colors directly, `theme: "light"` for light cards, `animatedBackground: false` to keep the background still, and `performance: "low"` or `"auto"` for [Low power mode](#low-power-mode) (always, or on battery).

## Widgets

### Clock
Options: `hour12`, `showSeconds`, `showDate`, `timeZone` (for example `"America/Chicago"`).

### Location
Set it in Settings. In `config.json` it's the top-level `location` (`name`, plus `latitude` and `longitude`) and `units` (`"imperial"` or `"metric"`). A widget can still have its own `location` in its options to show a different place; setting the location in Settings clears those so everything follows one place.

### Weather
Uses [Open-Meteo](https://open-meteo.com), so no API key is needed.
Options: `days` (forecast days), and optionally its own `location` (a city name such as `"Austin, TX"`, or `latitude` and `longitude`), `units` and `label`.

### Stocks
Uses Yahoo Finance by default, with no key. Indexes use a `^` prefix: `^GSPC` (S&P 500), `^IXIC` (Nasdaq), `^DJI` (Dow).

If you track more symbols than fit in the widget, the list scrolls slowly in a loop so every row comes around. Hover the mouse over it to pause.

If Yahoo stops working, get a free key at [finnhub.io](https://finnhub.io) and put it in `secrets.stocks.finnhubApiKey`. Finnhub's free plan has no index quotes or sparklines, so use ETFs such as `SPY` and `QQQ` instead.

### Lofi radio
Plays free internet radio with no account or keys. It shows the current song when the station provides it.

The default stations are from [SomaFM](https://somafm.com), a free, listener-supported radio service:
- **Fluid**: instrumental hip-hop and lofi beats
- **Groove Salad**: chilled downtempo
- **Drone Zone**: ambient, for focus

Controls: **Space** plays or pauses, **← / →** change station, **↑ / ↓** change volume. There are on-screen buttons too. The app remembers your last station and volume.

Options:
- `stations`: add or remove stations. Each one needs a `name` and a stream `url`, and can have a `description` and a `nowPlayingUrl` (SomaFM's song list format) to show the current song.
- `localFolder`: a folder of your own music files (mp3, ogg, m4a, flac). They show up as a "My music" channel first. This is a good place for Creative Commons lofi tracks you download, for example from the [Free Music Archive](https://freemusicarchive.org) or [Pixabay Music](https://pixabay.com/music/search/lofi/).
- `volume` (0 to 1) and `autoplay` (true or false).

### World radio
Live radio from anywhere in the world, like Radio Garden. Stations come from [Radio Browser](https://www.radio-browser.info), a free, open, community-run directory of about 50,000 stations, so no account or key is needed.

- Pick a country from the list, or **Worldwide**.
- Type a genre (jazz, lofi, classical, news) or part of a station name, and press Enter or **Search**.
- Click a station to play it. Press ☆ to save it, and pick **★ Favorites** in the list to see your saved stations.

The app remembers your country, search, favorites and last station. Starting one player pauses the other, so the lofi player and world radio never play over each other.

Options: `country` (2-letter code such as `US`, `JP`, `BR`, or blank for worldwide) and `genre` set what it shows the first time. `autoplay: true` resumes the last station on start, and `volume` is 0 to 1.

Some stations in the directory go offline. If one doesn't play, pick another.

### Flight radar
Planes near you on a radar, with the closest ones listed by callsign, altitude, speed and distance. Data comes from the [OpenSky Network](https://opensky-network.org), a free, community-run network of aircraft receivers. Between updates the planes keep moving along their heading, so the radar stays smooth.

Options: `radiusKm` (default 60), and optionally its own `location` and `units` (`"imperial"` for feet and knots, or `"metric"`), `labels` (how many planes get a name on the radar, default 4) and `showGround`.

Without an account OpenSky allows about 400 updates a day, so the widget refreshes every 4 minutes. For faster updates, create a free OpenSky account, add an API client under your account page, put its `clientId` and `clientSecret` in `secrets.opensky`, and set the widget's `refreshSeconds` to `60`.

Coverage depends on volunteers' receivers, so rural areas may show fewer planes than you see in the sky.

### Space & sky
- **NASA Astronomy Picture of the Day** as the background, with its title.
- **Moon phase**, how much is lit, and days until the full moon (calculated on your PC).
- **Sunrise, sunset** and hours of daylight ([Open-Meteo](https://open-meteo.com)).
- **ISS passes:** the next times the International Space Station goes over you, how high it gets and which way it moves. It's calculated from the station's published orbit ([CelesTrak](https://celestrak.org)). "Look up" means it passes after dark, which is the best time to see it.

Options: `showPicture` (true), `minElevation` (lowest pass to count, default 10°).

NASA's shared `DEMO_KEY` is used by default. If the picture stops loading, get a free key at [api.nasa.gov](https://api.nasa.gov) and put it in `secrets.nasa.apiKey`.

### Sports
Live scores, the last result, the next game, and the record and standing for each team you follow, from ESPN's public scoreboard (no key). Pick teams in **Settings › Widgets › Sports › Options**: choose a league (NFL, NBA, MLB, NHL, WNBA, MLS, Premier League, college football and basketball), then a team. A red dot shows games in progress. If there are more teams than fit, the list scrolls.

### Weather radar
An animated radar loop of the last two hours plus a short forecast, centered on your Settings location. Radar images come from [RainViewer](https://www.rainviewer.com) and the map from CARTO and OpenStreetMap, with no key. **Options** sets the map area: Local, Wide or Region.

### Photo frame
A slideshow of the pictures in a folder on the PC, with a slow pan and zoom and a soft crossfade. Pick the folder in **Settings › Widgets › Photo Frame › Options**, and set how long each photo stays up and whether to shuffle. Pictures in subfolders are included (the subfolder's name shows as a caption), and new pictures are picked up every 10 minutes. Portrait photos on a wide frame are shown whole over a blurred copy instead of being cropped. The dashboard can only read pictures inside the folder you choose.

### Crypto
Prices, 24-hour change and a two-day sparkline from [CoinGecko](https://www.coingecko.com), no key. Add or remove coins and change the currency under **Options**.

### Gas prices
Today's average price for regular, mid-grade, premium and diesel in your state, with the change since last week and last year, from AAA. The state comes from your Settings location; **Options** lets you pick another one. US only.

### Spotify
Shows what's playing on your Spotify account (on any device), with album art, a progress bar, and play/pause and skip buttons. Skip and pause need Spotify Premium.

Set up once, all inside the app:
1. Go to [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) and create an app (any name).
2. Add the Redirect URI `http://127.0.0.1:8888/callback` (Settings has a Copy button), tick **Web API**, and save.
3. Copy the app's **Client ID**, open **Settings › Spotify** in the dashboard, paste it, and press **Save**.
4. Press **Connect to Spotify**. Your browser opens to sign in. When it says connected, go back to the dashboard.

No client secret is needed. The Client ID and sign-in token are saved in the `secrets` block of `config.json` on this PC and are never shown on screen.

#### Karaoke mode and the Lyrics widget
Shows the words of the song playing on Spotify, lit up line by line as they're sung. Open it full screen with **K**, the lyrics button on the Spotify widget, "Hey Dashboard, start karaoke mode", or the phone remote. Esc, K, a click or "Hey Dashboard, stop karaoke" closes it. The **Lyrics** widget (add it in Settings) shows the same thing in a tile; tap it to go full screen. Night mode waits while karaoke is open.

Lyrics come from [LRCLIB](https://lrclib.net), a free, open lyrics library; no account or key is needed. Only the song's title, artist, album and length are sent. Most popular songs have timed lyrics. Songs that only have untimed lyrics scroll along with the song, and songs it doesn't know show a note instead.

### Home Assistant
Smart-home status from [Home Assistant](https://www.home-assistant.io): thermostats, lights, switches, locks, doors and windows, garage doors, sensors and people. Tap a light, switch or fan to turn it on or off, and use **−** and **+** on a thermostat to change the set temperature. Locks, doors and alarms are shown only, never changed from the TV. Open doors and unlocked locks are outlined in red.

Set up, all inside the app:
1. In Home Assistant, open your profile, then **Security › Long-lived access tokens**, and create a token.
2. Open **Settings › Home Assistant** in the dashboard, enter the address (for example `http://homeassistant.local:8123`) and paste the token, then press **Connect**. The dashboard checks both before saving.
3. Turn on the **Home** widget. It shows your thermostats, locks, doors and lights automatically; use its **Options** to pick exactly which entities to show.

The token is saved in the `secrets` block of `config.json` on this PC and is never shown on screen or sent to the dashboard page.

### Calendar
Today's events and the next few days from Google Calendar (or any calendar with an iCal link), with what's happening now highlighted, plus countdowns to holidays and your own dates.

1. In Google Calendar on the web, open **Settings**, pick your calendar on the left, and under **Integrate calendar** copy the **Secret address in iCal format**.
2. In the dashboard, open **Settings › Calendar**, paste it, give it a name and color, and press **Add calendar**. Add as many calendars as you like.
3. Under **Widgets › Calendar › Options**, choose how many days to show, turn holiday countdowns on or off, and add your own countdowns (trips, birthdays) with an emoji.

The secret address works like a password for that calendar, so it's saved only in `config.json` on this PC. Repeating events, all-day events and moved meetings are handled. Events refresh every 5 minutes.

### Network
Whether the internet is up, ping, the latest download and upload speed (with a history line), how many devices are on your home network with their names, and up/down for devices you choose to watch. The speed test uses Cloudflare's speed test servers and runs every hour by default (about 10 MB down and 5 MB up each time); change it or turn it off under **Options**, or press **Test now**. Devices are found by a quick scan of your local network every 5 minutes. No accounts or keys.

### Server stats
CPU, memory and every container (with health and CPU and memory use) from a Docker environment in [Portainer](https://www.portainer.io), plus Home Assistant's version and how long it's been up.

1. In Portainer, open **My account › Access tokens** and add a token.
2. In the dashboard, open **Settings › Portainer**, enter the address (for example `https://portainer.lawless.media`), paste the token, and enter the environment name (`local`). Press **Connect**; the dashboard checks it before saving.

CPU and memory are what the containers use. If Home Assistant runs on the same machine and has the **System Monitor** integration, the whole machine's CPU and memory are shown instead. Home Assistant's uptime comes from its container (any container with "homeassistant" in its name or image), and its version from the Home Assistant connection in Settings.

### Verse of the day
A new Bible verse every day from OurManna (NIV), with labs.bible.org as a backup. Under **Options** you can switch to KJV, WEB, ASV or BBE. No key.

### SolarWinds Service Desk ticket queue
1. In Service Desk, open **Setup > Users**, pick the user the dashboard should act as (a read-only service account is best), and choose **Actions > Generate JSON Web Token**.
2. Paste the token into `secrets.solarwinds.apiToken`.
3. If your Service Desk is in the EU data center, set `region` to `"eu"`.

`secrets.solarwinds.query` controls which incidents are shown. It is the query string for the [incidents API](https://apidoc.samanage.com/#tag/Incident). The default shows the newest tickets that are New, Assigned, or Awaiting Input. Add filters such as `&assigned_to[]=<group id>` to show one team's queue.

## Keeping keys safe

API keys go only in the `secrets` block of `config.json`. That file is in `.gitignore`, so it never goes to GitHub, and the `secrets` block is never sent to the dashboard page itself. All network calls happen in the app's main process.

## Adding your own widget

1. Add a data function to `src/sources.js`:
   ```js
   async function quote(options, secrets) {
     const res = await fetch('https://api.example.com/quote');
     return res.json();
   }
   module.exports = { ..., quote };
   ```
2. Create `renderer/widgets/quote.js`. Files in that folder load automatically:
   ```js
   Dashboard.register('quote', {
     title: 'Quote of the day',
     source: 'quote',          // the function name from step 1
     refreshSeconds: 3600,
     render(body, data, ctx) {
       body.innerHTML = `<div class="status">${Dashboard.esc(data.text)}</div>`;
     },
   });
   ```
   Widgets with no data (like the clock) use `mount(body, ctx)` instead of `source` and `render`. A widget can use both, like the lofi player.
   If `mount` starts timers, audio or key listeners, stop them in `ctx.onCleanup(() => { ... })` so the widget can be switched off cleanly.
3. Add `{ "type": "quote", "position": { ... } }` to `widgets` in `config.json`.

Use `Dashboard.esc()` around any text that came from an API.

## Project layout

```
src/main.js          Electron window, keyboard shortcuts, IPC
src/config.js        Finds, loads and watches config.json
src/sources.js       Data fetchers (weather, stocks, Service Desk, lofi now playing, world radio)
src/flights.js       Flight radar data (OpenSky)
src/space.js         Sun, moon, ISS passes and NASA picture of the day
src/extras.js        Sports (ESPN), weather radar, crypto and gas prices
src/photos.js        Photo frame folder listing and picture access
src/spotify.js       Spotify sign-in and now playing
src/lyrics.js        Song lyrics from LRCLIB
src/homeassistant.js Home Assistant status and controls
src/calendar.js      Calendar feeds (iCal) and countdowns
src/network.js       Ping, speed test and local device scan
src/portainer.js     Server stats from Portainer
src/verse.js         Verse of the day
src/updater.js       Auto-update from GitHub Releases
src/remote.js        Phone remote server (local network, pairing)
src/todo.js          Chores and to-do lists (local file + Home Assistant)
src/notepad.js       Notepad drawing (saved in notepad.json, shared with the phone remote)
src/voice.js         Voice control: on/off, speech model download, hidden listener window
src/f1.js            Formula 1 data (Jolpica F1 API)
src/voice-preload.js Bridge for the listener window (phrases in, words out)
src/remote-page/     The page the phone opens
src/preload.js       Safe bridge between the page and the main process
renderer/            The page: grid, styles, widgets
renderer/layout.js   Drag and resize editor
renderer/settings.js Settings menu
renderer/night.js    Night mode (dimmed clock on a schedule)
renderer/remote.js   What the phone remote can see and do
renderer/widget-options.js  Per-widget options in Settings
renderer/themes.js   Color themes
renderer/packs.js    Theme packs (holidays, seasons, live weather) and their effects
renderer/motion.js   Background drift and equalizer bars, on the shared animation clock (Dashboard.tick in core.js)
renderer/voice.js    Voice commands: "Hey Dashboard" and what each phrase does
renderer/briefing.js Spoken weather briefing
renderer/karaoke.js  Karaoke mode (full-screen lyrics)
renderer/voice-listener.*  The hidden window that listens (Vosk, offline)
config.example.json  Template for config.json
start-dashboard.bat  Start from source on Windows (start-dashboard.sh on Linux and Mac)
build/after-pack.js  Gives the Mac app an ad-hoc signature while building
.github/workflows/   Builds the Linux and Mac versions for each release
```

## Building the apps

`npm run dist` creates a portable `.exe` and a zip in `dist/` (on Windows). The packaged app keeps its `config.json` in its data folder under `%APPDATA%` (press Ctrl+, to open it).

`npm run dist:linux` (on Linux) makes the AppImage and the .deb, and `npm run dist:mac` (on a Mac) makes the .dmg and .zip for Apple chip and Intel Macs. A Mac app can only be built on a Mac, which is why releases build Linux and Mac on GitHub Actions (`.github/workflows/build-linux-mac.yml`). To get test builds without a release, open the Actions tab, pick **Build Linux and Mac** and press **Run workflow**; the files show up as downloads on that run.
