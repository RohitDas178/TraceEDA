'use strict';

const process = require('process');

const repeats = Number(process.env.BENCHMARK_REPEATS || 5);
const benchmarkSets = [
  { name: 'Iris Fisher', rows: 150, columns: 5 },
  { name: 'Titanic Survival', rows: 891, columns: 12 },
  { name: 'California Housing', rows: 20640, columns: 9 },
  { name: 'Synthetic E-Commerce', rows: 50000, columns: 15 }
];

function makeDataset(rowCount, columnCount) {
  const rows = [];
  for (let i = 0; i < rowCount; i++) {
    const row = { id: i };
    for (let c = 1; c < columnCount; c++) {
      row[`feature_${c}`] = (i * (c + 1)) % 10000;
    }
    rows.push(row);
  }
  return rows;
}

function makeJoinPartner(rows) {
  return rows.map(row => ({
    id: row.id,
    benchmark_lookup: `lookup_${row.id % 1000}`
  }));
}

function rowsToCsv(rows) {
  const columns = Object.keys(rows[0]);
  const lines = [columns.join(',')];
  for (const row of rows) {
    lines.push(columns.map(column => String(row[column])).join(','));
  }
  return lines.join('\n');
}

function parseCsv(csv) {
  const lines = csv.split('\n');
  const columns = lines[0].split(',');
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(',');
    const row = {};
    columns.forEach((column, index) => {
      row[column] = values[index];
    });
    rows.push(row);
  }
  return rows;
}

function join(left, right) {
  const index = new Map();
  for (const row of right) index.set(row.id, row);

  const output = [];
  for (const row of left) {
    const match = index.get(row.id);
    if (match) output.push({ ...row, ...match });
  }
  return output;
}

function cleanAndProfile(rows) {
  const seen = new Set();
  const output = [];
  let missing = 0;

  for (const row of rows) {
    const key = JSON.stringify(row);
    if (!seen.has(key)) {
      seen.add(key);
      output.push(row);
    }
    for (const value of Object.values(row)) {
      if (value == null || value === '') missing++;
    }
  }

  return { rows: output.length, missing };
}

function measure(operation) {
  const start = process.hrtime.bigint();
  const result = operation();
  const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
  return { elapsedMs, result };
}

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, index)];
}

function summarize(samples) {
  return {
    minMs: percentile(samples, 0),
    medianMs: percentile(samples, 50),
    p95Ms: percentile(samples, 95),
    maxMs: percentile(samples, 100)
  };
}

function benchmarkOperation(operation) {
  for (let i = 0; i < repeats + 1; i++) operation();

  const samples = [];
  for (let i = 0; i < repeats; i++) {
    samples.push(measure(operation).elapsedMs);
  }
  return summarize(samples);
}

console.log(`Table 2 benchmark: ${repeats} measured repeat(s) after 1 warm-up`);
console.log('dataset,rows,columns,operation,minMs,medianMs,p95Ms,maxMs');

for (const benchmarkSet of benchmarkSets) {
  const rows = makeDataset(benchmarkSet.rows, benchmarkSet.columns);
  const joinPartner = makeJoinPartner(rows);
  const csv = rowsToCsv(rows);
  const operations = {
    parse: () => parseCsv(csv),
    join: () => join(rows, joinPartner),
    'clean_profile': () => cleanAndProfile(rows)
  };

  for (const [operationName, operation] of Object.entries(operations)) {
    const summary = benchmarkOperation(operation);
    console.log([
      benchmarkSet.name,
      benchmarkSet.rows,
      benchmarkSet.columns,
      operationName,
      summary.minMs.toFixed(2),
      summary.medianMs.toFixed(2),
      summary.p95Ms.toFixed(2),
      summary.maxMs.toFixed(2)
    ].join(','));
  }
}

console.log('');
console.log('Join partner: generated 1-to-1 companion table with columns id,benchmark_lookup.');
