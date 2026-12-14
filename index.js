import fetch from 'node-fetch';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const API_URL = 'https://portal.sw.nat.gov.tw/APGQ/GC331!downLoad?formBean.downLoadFile=CURRENT_JSON';
const HISTORY_URL = 'https://portal.sw.nat.gov.tw/APGQ/GC331!downLoad?formBean.downLoadFile=HISTORY_TXT';
const FETCH_TIMEOUT_MS = 20_000;
const CURRENT_FILE = path.join(__dirname, 'gc331_current.json');
const HISTORIES_DIR = path.join(__dirname, 'histories');

async function ensureHistoriesDir() {
  try {
    await fs.access(HISTORIES_DIR);
  } catch {
    await fs.mkdir(HISTORIES_DIR, { recursive: true });
  }
}

function formatRate(rawInt) {
  const s = (rawInt / 100000).toString();
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
}

function parseHistoryTxt(text) {
  const periods = new Map();

  for (const line of text.trim().split(/\r?\n/)) {
    const m = line.match(/^([A-Z]{3})(\d{3})(\d{2})(\d)(\d{8})(\d{8})$/);
    if (!m) continue;

    const [, code, rocYear, mm, period, sellRaw, buyRaw] = m;
    const adYear = parseInt(rocYear, 10) + 1911;
    const periodNum = parseInt(period, 10);
    const startDay = periodNum === 1 ? '01' : periodNum === 2 ? '11' : '21';
    const endDay =
      periodNum === 1
        ? '10'
        : periodNum === 2
          ? '20'
          : String(new Date(adYear, parseInt(mm, 10), 0).getDate()).padStart(2, '0');

    const start = `${adYear}${mm}${startDay}`;
    const end = `${adYear}${mm}${endDay}`;

    if (!periods.has(start)) {
      periods.set(start, { start, end, items: [] });
    }
    periods.get(start).items.push({
      code,
      buyValue: formatRate(parseInt(buyRaw, 10)),
      sellValue: formatRate(parseInt(sellRaw, 10)),
    });
  }

  for (const entry of periods.values()) {
    entry.items.sort((a, b) => a.code.localeCompare(b.code));
  }

  return Array.from(periods.values()).sort((a, b) => a.start.localeCompare(b.start));
}

async function readCurrentStart() {
  try {
    const existing = JSON.parse(await fs.readFile(CURRENT_FILE, 'utf8'));
    return existing.start ?? null;
  } catch {
    return null;
  }
}

async function fetchCurrentJson() {
  console.log('Fetching GC331 data from CURRENT_JSON...');
  const response = await fetch(API_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });

  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }

  const data = await response.json();

  if (!data.start) {
    throw new Error('Invalid data format: missing start field');
  }

  return data;
}

async function fetchFromHistoryTxt() {
  console.log('Falling back to HISTORY_TXT...');
  const response = await fetch(HISTORY_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });

  if (!response.ok) {
    throw new Error(`HISTORY_TXT HTTP error! status: ${response.status}`);
  }

  const text = await response.text();
  const periods = parseHistoryTxt(text);

  if (periods.length === 0) {
    throw new Error('No valid period data found in HISTORY_TXT');
  }

  return periods[periods.length - 1];
}

async function fetchGC331Data() {
  let data;
  try {
    data = await fetchCurrentJson();
  } catch (primaryError) {
    console.error('Error fetching CURRENT_JSON:', primaryError.message);
    data = await fetchFromHistoryTxt();
  }

  console.log(`Fetched data for period: ${data.start} to ${data.end}`);

  // Save to current file, but never replace newer current data with an older period
  // (HISTORY_TXT fallback may lag behind CURRENT_JSON).
  const existingStart = await readCurrentStart();
  if (existingStart && data.start < existingStart) {
    console.log(`Skipping current file update: fetched ${data.start} is older than existing ${existingStart}`);
  } else {
    await fs.writeFile(CURRENT_FILE, JSON.stringify(data, null, '\t') + '\n', 'utf8');
    console.log(`Saved current data to ${CURRENT_FILE}`);
  }

  // Save to histories folder
  await ensureHistoriesDir();
  const historyFile = path.join(HISTORIES_DIR, `${data.start}.json`);

  // Check if file already exists to avoid overwriting
  try {
    await fs.access(historyFile);
    console.log(`History file ${historyFile} already exists, skipping...`);
  } catch {
    await fs.writeFile(historyFile, JSON.stringify(data, null, '\t') + '\n', 'utf8');
    console.log(`Saved history data to ${historyFile}`);
  }

  return data;
}

// Main execution
fetchGC331Data()
  .then(() => {
    console.log('Done!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('Failed to fetch GC331 data:', error);
    process.exit(1);
  });

