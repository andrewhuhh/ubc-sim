## Unreleased

### Added
- A game clock: a day is 20 real minutes, a season is 8 days, and the weather is a seeded schedule drawn from each season's odds, with thunderstorms, fog banks, heat waves, cold snaps and snowstorms.

### Changed
- Time, weather and seasons no longer follow real life; fishing, shop prices, mushrooms, trees, the sky and the phone all read the game clock, and tides turn every hour.
- The server takes the hour and weather from its own clock, so the Open-Meteo lookup and the client's weather claims on casts, sales and foraging are gone.
- The Sky options (time and weather) are removed from the menu; `?time=` and `?weather=` on localhost still override the sky for development.
