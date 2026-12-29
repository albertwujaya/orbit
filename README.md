# Orbit

See your balance over a month, a year or its full history, from a CSV of transactions. Everything runs in the browser and the file is never uploaded.

```sh
npm install
npm run dev     # local site
npm test        # money, date and CSV rules
npm run build   # static site in dist/
```

## CSV format

```csv
date,description,amount,account
2026-12-01,Rent,-1350.00,Checking
2026-12-25,Salary,"3,310.00",Checking
```

- `date` is `YYYY-MM-DD`. A minus means money going out. `account` is optional.
- Dollars are written `-1,234.50` and rupiah `-1.234.500` or `Rp 1.234.500,00`. Orbit recognises the currency on import, and the USD / IDR switch changes how amounts are read. It never converts between them.
- Columns are separated by commas or semicolons. Every row needs the same number of values as the first row.
- Balances start at zero, so add an "Opening balance" row for each account.
- A transfer needs two rows, one out and one in.
- If any row is unclear, the whole file is refused with the row number. Skipping it would show a wrong balance.
