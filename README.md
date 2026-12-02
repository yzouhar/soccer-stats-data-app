# Soccerats

Soccerats brings European football fixtures, results, and tables together with a searchable player and team archive.

## Run locally

Use Node.js 22 or later.

```sh
cd backend
npm ci
npm start
```

Open [localhost:3000](http://localhost:3000) and create an account. The overview and match centre work as soon as the server can reach OpenLigaDB. SQLite creates the local account and saved-match databases on first run. Existing saved matches in the archive database are copied into the new saved-match database automatically.

### Optional historical archive

Download the [European Soccer Database](https://www.kaggle.com/datasets/hugomathien/soccer) and extract `database.sqlite` into `backend/database/`. Restart the app to enable Players, Teams, Compare, and Statistics. This archive covers the 2008/09–2015/16 seasons and includes player and team attributes from EA Sports FIFA. Finishing and playmaking figures are FIFA ratings.

### Current statistics

The match centre shows results from the past 14 days, fixtures for the next seven days, and current-season standings for the Premier League, Bundesliga, and Champions League league phase. [OpenLigaDB](https://www.openligadb.de/) provides community-maintained match data under the [Open Database License](https://www.openligadb.de/lizenz). Kickoffs and scores reflect the provider's latest available reports. The app labels results awaiting confirmation and can show cached data during a temporary interruption.

### Tests

Run `npm test` from `backend/`.
