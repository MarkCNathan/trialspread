# Trialspread

Which reading would you repeat? Paste two columns from a spreadsheet to compare measurements taken at the same setting. See each reading’s distance from its group mean, trace it back to the input line and export a table for your lab notebook.

**[Open Trialspread](https://markcnathan.github.io/trialspread/)** · **[Download one HTML file](https://github.com/MarkCNathan/trialspread/releases/latest/download/Trialspread.html)** · [Five-minute classroom activity](docs/zero-offset.md)

[![Trialspread showing simulated spring readings. The 150 g group has the widest spread, from 29.1 to 30.7 mm.](docs/spring.png)](https://markcnathan.github.io/trialspread/)

## Try three readings

1. Select **Clear**. Set **Setting** to `Voltage (V)` and **Measurement** to `Current (A)`.
2. Paste the simulated readings below. Select **Compare readings** or use Ctrl+Enter or Command+Enter in the data box.
3. Select the **2.0** chart row. Check the original line numbers, then choose **Export CSV** for either table.

```text
2.0  0.420
3.0  0.640
2.0  0.450
```

At 2 V, the mean current is 0.435 A. Lines 1 and 3 differ from it by −0.015 and +0.015 A. The range is 0.030 A. The sample standard deviation is about 0.0212 A, and the standard error of the mean is 0.015 A.

At 3 V there is only one reading. The dash means the sample standard deviation and standard error are unavailable. Both CSV fields stay blank. Try adding a second 3 V reading to see what changes.

## How it works

- Put the numeric setting first, then the measurement. Use the same units throughout and put their names in the fields above the data. Omit headings and thousands separators. Separate cells with a tab or spaces. Choose **Decimal commas** for entries such as `2,0  0,420`.
- The first occurrence sets the group order. Numerically identical settings such as `2`, `2.0` and `20e-1` share a group. There is no tolerance for grouping nearby values. Blank lines are skipped. An explicit empty tab-separated cell is an error.
- All rows of the plot share one horizontal scale. A negative difference puts the dot on the left. Dots can overlap. Choose a row with a click or Enter to see every value.
- The summary CSV contains one row per setting. The readings CSV keeps the source line numbers and original order. Both use decimal points. Import long numbers as text if your spreadsheet rounds them.
- Calculations run in the browser. The downloaded file works offline without a server or account. Export before reloading or closing the tab. The app has no persistent storage or analytics.

## What the numbers can tell you

The **range** is the maximum minus the minimum. **Sample SD** is the square root of the sum of squared deviations from the mean divided by *n − 1*. **SE** is SD divided by √n. The SE estimates uncertainty in a mean from independent repeats taken under the same conditions. A zero SD can also occur when an instrument rounds every reading to the same display.

Calibration, drift and resolution can matter even with many repeats. See NIST on [estimating uncertainty from measurements](https://physics.nist.gov/cuu/Uncertainty/typea.html) and [using information such as calibration reports](https://physics.nist.gov/cuu/Uncertainty/typeb.html).

Statistics in the overview are rounded to six significant digits. The group detail shows a higher-precision mean. The calculator groups and centres the decimal inputs with integers before computing deviations, SD and SE in floating point. Repeating means are rounded for export. Extra digits do not establish instrument precision.

The limits are 2,500 readings, 100 settings, 250,000 characters per paste and 96 characters per numeric cell after trimming. Nonzero values can have up to 30 significant digits after removing trailing zeros and a base-ten order from −40 to 40. A bad cell stops the calculation. Correct the highlighted line and try again.

## Build and verify

Use Node.js 20 or newer and npm. The optional cross-check uses Python 3.10+ and its standard library. Browser checks use an installed Chrome.

```sh
npm ci --ignore-scripts
npm test
npm run build
python3 checks/reference.py
npm run test:browser
```

Open `dist/Trialspread.html`. It is the same file as `dist/index.html`. The build bundles [Labpaste](https://github.com/MarkCNathan/labpaste) for numeric input validation and includes both MIT notices. For a straight-line model and residuals across different settings, see [Benchplot](https://github.com/MarkCNathan/benchplot).

[Contributions](CONTRIBUTING.md) and reproducible corrections are welcome. Developed and checked with OpenAI Codex assistance. [MIT license](LICENSE).
