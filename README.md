# Taiwan GC331 Exchange Rate Fetcher

This project fetches Taiwan's monthly exchange rate data (GC331) from the official government API and stores it locally.

## Features

- Fetches exchange rate data from the Taiwan government API
- Saves current data to `gc331_current.json`
- Archives historical data to `histories/{start}.json`
- Automated refresh via GitHub Actions every six hours, with retries for delayed or unavailable data

## Setup

1. Install dependencies:
```bash
npm install
```

2. Run the fetcher:
```bash
npm start
```

## GitHub Actions

The workflow refreshes the official **current-period** JSON every six hours at
00:17, 06:17, 12:17, and 18:17 UTC (08:17, 14:17, 20:17, and 02:17 Taiwan time).
GitHub scheduled runs may be delayed. Failed fetches are retried up to three times,
and concurrent runs are serialized. Historical files retain their original values.

Consumers should poll for the history file matching the service date and retry
when it is unavailable; do not assume a future period is published on the 5th,
15th, or 25th. Those dates are not the schedule of this current-period feed.

You can also trigger it manually from the Actions tab in GitHub.

## Data Structure

The fetched JSON contains:
- `start`: Start date of the period (YYYYMMDD)
- `end`: End date of the period (YYYYMMDD)
- `items`: Array of exchange rates for various currencies
  - `code`: Currency code
  - `buyValue`: Buy rate
  - `sellValue`: Sell rate

## License

MIT

