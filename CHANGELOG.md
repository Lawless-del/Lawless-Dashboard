# Changelog

## 2.0.0 (stable)

Lawless Dashboard 2.0 rolls everything since 1.0 into one stable release, plus these fixes from the last round of testing:

- **Touch screens:** tapping a widget now acts on the first tap, instead of the first tap only waking the dock.
- **Voice control:** "Hey Dashboard, turn the lamp on / off" switches your Home Assistant lamp. Pick which light it controls in Settings › Voice.
- **Home tiles:** the lamp and thermostat no longer flick back to their old state for a moment after you tap them.

Also in 2.0, from the 1.x releases:

- Notepad widget: draw on the phone remote and it shows up live on the TV (1.19).
- Karaoke mode: Spotify lyrics lit up line by line (1.18).
- Voice control no longer wakes up from music playing in the room (1.17).
- Linux (AppImage, .deb) and Mac (.dmg) versions, built automatically when a release is published.
- Low power mode and smoother, cooler running on tablets like the Surface.
- Weather briefing by voice, Formula 1, chores and to-do lists, night mode, theme packs with live weather, the phone remote, Home Assistant, flight radar, space & sky, world radio and lofi radio.

Updating: the Windows .exe and the Linux AppImage pick up 2.0 on their own from Settings › Updates. On a Mac, download the new .dmg and drag it over the old app. Your `config.json` and layout carry over unchanged.
