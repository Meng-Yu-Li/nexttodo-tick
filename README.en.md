Tick: log the things you do now and then — washing your hair, charging the scooter, watering plants. One tap marks today, the list tells you how long since last time, and the calendar shows which days you did it.

## Use

- The big "Add" button goes straight to the form: name, note, tag — the last two are optional.
- The round button on each row marks today; tap it again to undo today.
- The second line is the last logged date ("Last 2026-12-15"); the text next to it is how long ago: today / yesterday / 4 d ago, with a real date once it is over a month (and a year when it differs).
- Forgot to log a day? "Log another day" picks one; on the calendar, tapping an empty day adds it and tapping a filled day removes it.
- Open an item for the gap since last time, the total count, the average interval, a month calendar with the days you did it filled in, and the last 8 entries.
- Tags are free text; the row of chips at the top filters by them.

Data lives in the plugin's own `nt.storage`, one key per item (`t:<id>`), with `dates` as `YYYY-MM-DD`, newest first.

## Develop

```sh
npm install
npx vite         # http://127.0.0.1:5180/preview.html with fake data
npm run build    # dist/plugin.zip
npm run check -- --strict
```
