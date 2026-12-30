# Contributing to Trialspread

Start with a result you can check. A small, independently worked example can be as useful as a code change.

## Try the notebook

- [Open the simulated spring data](https://markcnathan.github.io/trialspread/). Compare your own calculation for the 150 g load with the table. Select its chart row and check the input line numbers.
- Try the [ruler activity](docs/zero-offset.md). If the instructions are confusing, describe the first step you had to guess and a clearer alternative.
- With the keyboard or a screen reader, choose a group, read its individual values, then close it. Does focus return to the row you chose?

Check [existing issues](https://github.com/MarkCNathan/trialspread/issues) before opening a report. Include the browser, what you expected, what happened, and the smallest **simulated** table that shows it. Leave out names, student records, private spreadsheets and copyrighted lab handouts. Avoid speculation about other people’s testing setups.

## Change the code

The calculation and CSV logic live in `stats.js`. The browser interface uses `page.html`, `style.css` and `app.js`. The build generates a portable HTML file with no external scripts or fonts. Keep generated files out of pull requests.

1. Use the [setup commands](README.md#build-and-verify). No sign-in is needed to build locally.
2. Prefer one user-visible problem per change. Add a failing example in `test/stats.test.js` for a calculation fix. Show the independent expected result and units.
3. Run `npm test`. For numeric or export changes run `python3 checks/reference.py` too. This compares the JavaScript results against Python fractions, statistics and a separate CSV reader.
4. For interface changes run `npm run build` and `npm run test:browser`. Set `CHROME_PATH` if you have a custom Chrome executable. With Playwright WebKit already installed, `ENGINE=webkit npm run test:browser` runs the same checks there.

In your pull request, explain what changed, how you checked it, any limitations and any AI assistance. Only contribute work you can share under the [MIT license](LICENSE).
