---
name: csv-operations
description: Inspect, parse, clean, transform, join and validate CSV/TSV files without corrupting them. Use for any comma-, tab- or pipe-separated data task, for profiling an unfamiliar export, for Excel-safe round-trips, and for streaming files too large to load.
---

# CSV operations

CSV looks simple and is not: there is no schema, no encoding declaration, no type system and no
quoting standard that everyone follows. Almost every "the data is wrong" bug is a parsing bug that a
five-second inspection would have caught. **Inspect before you transform, and verify after.**

## 1. Inspect first

Run these before writing any transformation. Use the shell tool with the real absolute path.

```bash
ls -lh data.csv                       # size tells you whether you can load it at all
file -i data.csv                      # encoding: utf-8, iso-8859-1, utf-16le, with/without BOM
head -c 3 data.csv | xxd              # EF BB BF = UTF-8 BOM, FF FE = UTF-16LE
head -3 data.csv                      # header + first rows, quoting, delimiter
wc -l data.csv                        # line count (only equals rows if no embedded newlines)
```

Then check the things `head` hides:

```bash
python3 - data.csv <<'PY'
import csv, sys, collections
path = sys.argv[1]
raw = open(path, "rb").read(65536).decode("utf-8-sig", errors="replace")
dialect = csv.Sniffer().sniff(raw, delimiters=",;\t|")
with open(path, newline="", encoding="utf-8-sig") as f:
    r = csv.reader(f, dialect)
    header = next(r)
    widths = collections.Counter(len(row) for row in r)
print("delimiter:", repr(dialect.delimiter), "quote:", repr(dialect.quotechar))
print("columns:", len(header), header)
print("row widths:", dict(widths))   # more than one width = ragged rows
PY
```

Answer these before continuing:

- Which delimiter, which quote character, is there a BOM, is the encoding UTF-8?
- Are there rows with a different field count (blank lines, trailing commas, embedded newlines)?
- Is there a header row at all, and is it unique?
- Do any files use `,` as the decimal separator (European exports)?
- Are dates `YYYY-MM-DD`, `DD/MM/YYYY` or Excel serial numbers?

## 2. Parsing rules that matter

- **Always open with `newline=""`** in Python's `csv` module. Without it, embedded newlines and
  CRLF files parse wrong.
- **Never split on `,`.** Quoted fields contain delimiters, newlines and doubled quotes (`""`).
- **Read with `utf-8-sig`** when the file has a BOM, otherwise the first column name silently starts
  with `\ufeff` and every lookup fails.
- **Treat every cell as a string first**, then cast deliberately. `pd.read_csv` turns `00123` into
  `123`, `3/4` into a date and `NA` into null — pass `dtype=str` and `keep_default_na=False` when
  exact values matter.
- **Preserve the original column order.** Downstream consumers often depend on position.
- **Decide row vs record width explicitly**: skip blank lines, reject ragged rows, or pad with nulls —
  but never let one ragged row shift the meaning of the others.

## 3. Big files

Loading a 2 GB CSV into pandas will exhaust memory on most machines. Check size first, then pick:

```python
# streaming, constant memory
import csv
with open(path, newline="", encoding="utf-8-sig") as f:
    for row in csv.DictReader(f):
        ...
```

```python
# chunked pandas
for chunk in pd.read_csv(path, dtype=str, chunksize=250_000):
    summarise(chunk)
```

```sql
-- duckdb is the fastest way to explore a large file without loading it
SELECT count(*) FROM read_csv_auto('data.csv');
SELECT * FROM read_csv_auto('data.csv') USING SAMPLE 20;
```

Write outputs incrementally too (append per chunk, or write to a temp file and rename at the end),
so a crash never leaves a half-written file that looks valid.

## 4. Cleaning checklist

Handle these, and record what you changed:

| Problem | Detection | Fix |
| --- | --- | --- |
| Duplicate rows | `df.duplicated().sum()` | drop with an explicit key, log the count |
| Whitespace / NBSP | `df.apply(lambda s: s.str.contains(r"^\s|\s$"))` | `.str.strip()` (also strip `\u00a0`) |
| Mixed types in a column | count non-numeric after cast | decide one represented type, report exceptions |
| Leading zeros lost | IDs like `007` | read as string, never as int |
| Dates in several formats | sample distinct formats | parse with an explicit format, fail loudly |
| Numbers with separators | `1,234.50`, `1.234,50` | strip separators, normalise decimal point |
| Nulls spelled differently | `NA`, `N/A`, `null`, `-`, `''` | map to a single empty value |
| Ragged rows | width histogram | fix source or pad, never silently drop |
| Stray BOM / zero-width chars | `\ufeff`, `\u200b` | strip on read |

## 5. Analysis recipes

```python
import pandas as pd
df = pd.read_csv(path, dtype=str, keep_default_na=False, encoding="utf-8-sig")
df["amount"] = pd.to_numeric(df["amount"].str.replace(",", "", regex=False), errors="raise")
summary = df.groupby("region", dropna=False).agg(rows=("id", "size"), total=("amount", "sum"))
```

```sql
-- joins and aggregates without pandas
SELECT a.id, b.name, a.amount
FROM read_csv_auto('orders.csv') a
LEFT JOIN read_csv_auto('customers.csv') b USING (customer_id);
```

Rules: aggregate on typed columns, print the row count before and after every join/filter, and
check that a `LEFT JOIN` did not multiply rows (compare counts and `count(distinct key)`).

## 6. Writing CSV that other tools can read

```python
df.to_csv(out, index=False, encoding="utf-8", lineterminator="\n", quoting=csv.QUOTE_MINIMAL)
```

- UTF-8 without BOM by default; add a BOM only when the consumer is Excel on Windows.
- `lineterminator="\n"`, not the platform default, so diffs stay stable.
- Quote minimally, but quote everything if a downstream parser is naive.
- Never reorder or rename columns unless the task says so.
- **Excel traps:** integers longer than 15 digits are truncated, leading zeros vanish, `=`, `+`,
  `-`, `@` starting cells become formulas, and dates may be reinterpreted. For anything that must
  survive Excel, write the column as text (`="007"` is a hack — prefer documenting the import as
  text) or ship an `.xlsx` with explicit cell types.

## 7. Verify before you claim success

1. Row count before and after every step; explain any difference.
2. Column count and header identical unless the task asked for a change.
3. Spot-check 3 known rows end to end.
4. Re-read the file you wrote with a fresh parser and compare a checksum of untouched columns.
5. State the numbers in your final answer: `1,204,551 rows in -> 1,198,002 after dedupe (6,549 dupes)`.

## Anti-patterns

- `df = pd.read_csv(path)` on data you have not inspected.
- Casting an ID column to int.
- Dropping rows to make a validation pass without saying so.
- Writing the output over the input.
- Reporting "done" without a row count.
