# Would more repeats fix this reading?

**Five minutes** · [Open Trialspread](https://markcnathan.github.io/trialspread/) or use your downloaded HTML file. No equipment is needed. All measurements here are simulated.

Two teams measure the same 50.0 mm reference block. Each makes three independent readings. Team 2 uses a ruler with a damaged end. Can you spot the problem by comparing the spread alone?

## Predict

If the damage adds exactly 2.0 mm to every length, which of these change — the mean, the range, the sample SD or the standard error of the mean?

## Test

Select **Clear**. Enter `Team` and `Length (mm)` as the column labels. Copy these two columns and select **Compare readings**.

```text
1  49.8
2  51.8
1  50.0
2  52.0
1  50.2
2  52.2
```

1. Select team 2 in the chart. Which line has the largest positive difference, and by how much?
2. Compare the rows in **Group statistics**. Which ruler is more repeatable in this sample?
3. A classmate says taking 30 more readings will solve team 2’s problem. What check would you do first?

<details>
<summary>Compare your reasoning with the worked answer</summary>

Line 6 is 52.2 mm, or +0.2 mm above team 2’s mean. Each group has differences of −0.2, 0 and +0.2 mm. Their ranges are both 0.4 mm and their sample SDs are both √[(0.04 + 0 + 0.04) / 2] = 0.2 mm. For three independent readings, the SE is about 0.115 mm in each group.

The means are 50.0 and 52.0 mm. Subtracting each group’s own mean removes a constant shift from every plotted difference. That is why the two dot patterns line up. The repeatability estimates here are the same.

Check each ruler against the reference and inspect where the measurement starts. Measure between two intact marks and subtract the starting reading. Taking more independent repeats can reduce random variation in a mean while leaving a constant offset intact. The readings alone cannot establish the cause of the offset.

</details>

## Change one thing

Replace the last reading with 52.8 mm. Predict which group will now have a larger range. Recalculate and inspect line 6. Think of one physical reason to repeat that measurement before deciding whether to exclude it.
