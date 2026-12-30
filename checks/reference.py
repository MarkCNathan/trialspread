"""Check Trialspread offline against Python's statistics and exact fractions.

Run python3 checks/reference.py from the project directory after the
app's npm dependencies have been installed. No files are generated. A different
checkout can be checked with --app, or a different JS runtime with --node.
"""

import argparse
import csv
import io
import json
import math
import random
import statistics
import subprocess
from decimal import Decimal, localcontext
from fractions import Fraction
from pathlib import Path


JS = r"""
import {analyze, asCsv} from './stats.js';
import {readFileSync} from 'node:fs';
const cases = JSON.parse(readFileSync(0, 'utf8'));
const labels = {setting: 'Voltage "V", DC', reading: 'Current (A)'};
const answers = [];
for (const {text, decimal} of cases) {
  try {
    const data = analyze(text, {decimal});
    answers.push({data, table: asCsv(data, labels), raw: asCsv(data, labels, true)});
  } catch (e) {
    answers.push({error: e.name, line: e.line, column: e.column, message: e.message});
  }
}
process.stdout.write(JSON.stringify(answers));
"""


def valid():
    yield "voltmeter", "2.0 0.42\n2.0 0.45\n3 0.64", "."
    yield "interleaved", "\ufeff .25\t5.\r\n\r\n3  -4.51\r25e-2\t+7\n  \n3.0  8\n000.2500 6", "."
    yield "decimal commas", "5,50\t,25e-2\n5,5  1,000E+1\n-0\t-0,00\n0,00 +1,5", ","
    yield "signs and ties", "-0 -0\n0 0\n+.0 .00\n-1 3.00\n-1.00 +03\n-1e0 3", "."
    yield "round means", "1 1\n1 2\n1 2\n2 -1\n2 -2\n2 -2\n3 -4\n3 -4\n3 -5", "."
    yield "first unrepresentable integer", (
        "9007199254740992 9007199254740992\n9007199254740993 9007199254740993\n"
        "9007199254740992.0 9007199254740993\n+9007199254740993. 9007199254740994"
    ), "."
    yield "precision and order limits", (
        "1.00000000000000000000000000001e40 1.00000000000000000000000000001e-40\n"
        "100000000000000000000000000001e11 1.00000000000000000000000000002e-40\n"
        "1.00000000000000000000000000002e40 -9.99999999999999999999999999999e40\n"
        "1.00000000000000000000000000002e40 9.99999999999999999999999999999e40"
    ), "."
    yield "tiny differences", (
        "1 100000000000000000000000000001\n1 100000000000000000000000000002\n"
        "2 1.00000000000000000000000000001\n2 1.00000000000000000000000000003"
    ), "."
    yield "extreme dynamic range", (
        "0 -9.99999999999999999999999999999e40\n0 9.99999999999999999999999999999e40\n"
        "0 1.11111111111111111111111111111e-40"
    ), "."
    yield "96 character cell", "1 " + "0" * 95 + "1", "."
    yield "250000 character input", "1 2" + " " * 249997, "."
    yield "100 distinct settings", "\n".join(f"{i} 0" for i in range(100)), "."
    yield "2500 readings", "\n".join(["1 -9.99e40", "1 9.99e40", "1 1e-40", "1 0"] * 625), "."
    # A small repeating mean after near-total cancellation at the largest order.
    yield "one unit over 2499", "\n".join(["1 1e40", "1 -1e40"] * 1249 + ["1 1e40"]), "."
    # Signed, permuted groups, with and without cancellation. No binary floats
    # participate in constructing the input or calculating the exact expectation.
    rng = random.Random(3042026)
    for trial in range(160):
        rows = []
        for group in range(1, 9):
            base = rng.randrange(-10**26, 10**26)
            exponent = rng.randint(-40, 10)
            for _ in range(rng.randint(1, 13)):
                x = rng.choice([str(group), f"+0{group}.00", f".{group}e1", f"{group}00e-2"])
                value = base + rng.randint(-500, 500)
                if group % 3 == 0 and rng.randrange(2):
                    value = -value
                if group == 4:
                    value = base
                if group == 5:
                    value = rng.randint(-999, 999)
                if group == 8:
                    value = 0
                rows.append(f"{x}{rng.choice(['  ', chr(9)])}{value}e{exponent:+}")
        rng.shuffle(rows)
        delimiter = rng.choice(["\n", "\r", "\r\n", "\n\n"])
        mark = rng.choice([".", ","])
        yield f"seeded sample {trial}", delimiter.join(rows).replace(".", mark), mark


def invalid():
    # Expected exception, physical source line and column (None for row errors).
    yield "empty", "  \n\n", ".", ("ReadingError", 1, None)
    yield "non-string", None, ".", ("TypeError", None, None)
    yield "bad option", "1 2", ";", ("RangeError", None, None)
    yield "decimal comma disabled", "1,2\t3", ".", ("ReadingError", 1, 1)
    yield "decimal comma enabled", "1,2\t3.1", ",", ("ReadingError", 1, 2)
    yield "bare tab", "1 2\n\t\n", ".", ("ReadingError", 2, 1)
    yield "missing first", "\t4", ".", ("ReadingError", 1, 1)
    yield "missing second", "1 2\r\n\r\n3\t", ".", ("ReadingError", 3, 2)
    yield "too few", "4", ".", ("ReadingError", 1, None)
    yield "too many", "1\t2\t3", ".", ("ReadingError", 1, None)
    yield "too many settings", "\n".join(f"{i} 0" for i in range(101)), ".", ("ReadingError", 101, 1)
    yield "too many readings", "1 0\n" * 2501, ".", ("RangeError", None, None)
    yield "too many characters", "1 2" + " " * 249998, ".", ("RangeError", None, None)
    for value in ["1e41", "-1e-41", "1e-999", "1e999", "NaN", "-Infinity", "1.2e", "0x10",
                  "1" * 31, "0" * 96 + "1", "=1+2", "1e2+3", "2,1", "1.0.1", "3/4", "-"]:
        for col in [1, 2]:
            pair = f"{value}\t2" if col == 1 else f"1\t{value}"
            yield f"bad column {col}: {value[:20]}", "\ufeff1 2\r\n \r\n" + pair, ".", ("ReadingError", 3, col)


def close(value, expected):
    assert isinstance(value, (int, float)) and math.isfinite(value), value
    assert math.isclose(value, expected, rel_tol=1e-15, abs_tol=0), (value, expected)


def verify(case, result):
    _, text, mark, *error = case
    if error:
        observed = tuple(result.get(k) for k in ("error", "line", "column"))
        assert observed == error[0], (observed, error[0])
        return 0, 0
    assert "error" not in result, result
    # Parse only the known valid fixtures. No shared parser with the JS side.
    original = []
    expected = {}
    for line, row in enumerate(text.lstrip("\ufeff").splitlines(), 1):
        if not row.strip():
            continue
        setting, reading = row.replace(mark, ".").split()
        original.append((line, setting, reading))
        expected.setdefault(Fraction(setting), []).append(original[-1])
    data = result["data"]
    assert data["count"] == len(original)
    assert len(data["groups"]) == len(expected)
    assert len({g["key"] for g in data["groups"]}) == len(expected)
    assert [Fraction(g["setting"]) for g in data["groups"]] == list(expected)
    table = list(csv.reader(io.StringIO(result["table"], newline=""), strict=True))
    raw = list(csv.reader(io.StringIO(result["raw"], newline=""), strict=True))
    assert all(len(row) == 8 for row in table) and len(table) == len(expected) + 1
    assert all(len(row) == 4 for row in raw) and len(raw) == len(original) + 1
    assert 'Voltage "V", DC' in table[0][0] and table[0][0] == raw[0][1]
    differences = {}
    for group, rows, exported in zip(data["groups"], expected.values(), table[1:]):
        readings = [Fraction(r) for _, _, r in rows]
        mean = statistics.mean(readings)
        count = len(readings)
        assert group["count"] == count and group["setting"] == rows[0][1]
        assert Fraction(group["min"]) == min(readings)
        assert Fraction(group["max"]) == max(readings)
        assert Fraction(group["range"]) == max(readings) - min(readings)
        # A non-terminating mean rounds at 20 places beyond the smallest
        # decimal increment represented by the numerical values.
        with localcontext() as ctx:
            ctx.prec = 140
            place = min(Decimal(r).normalize().as_tuple().exponent for _, _, r in rows)
        tolerance = Fraction(10) ** (place - 20) / 2
        assert abs(Fraction(group["mean"]) - mean) <= tolerance, (group["mean"], mean, tolerance)
        keys = ("setting", "count", "mean", "min", "max", "range")
        assert exported[:6] == [str(group[k]) for k in keys]
        if count == 1:
            assert group["sd"] is group["se"] is None and exported[6:] == ["", ""]
        else:
            sd = statistics.stdev(readings)
            se = math.sqrt(statistics.variance(readings) / count)
            close(group["sd"], sd)
            close(group["se"], se)
            close(float(exported[6]), sd)
            close(float(exported[7]), se)
        assert len(group["entries"]) == count
        for e, row in zip(group["entries"], rows):
            assert (e["line"], e["rawSetting"], e["reading"]) == row
            differences[e["line"]] = Fraction(e["reading"]) - mean
            close(e["difference"], float(differences[e["line"]]))
    for (line, x, y), fields in zip(original, raw[1:]):
        assert fields[:3] == [str(line), x, y]
        close(float(fields[3]), float(differences[line]))
    return len(expected), len(original)


def main():
    if not __debug__:
        raise SystemExit("Run without -O so checks run.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--app", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--node", default="node")
    options = parser.parse_args()
    examples, rejected = list(valid()), list(invalid())
    rejected.extend([
        ("earlier range error", "1 1e41\n2 bad", ".", ("ReadingError", 1, 2)),
        ("earlier short value", "1 0,1\n\n1 1e-41\n\n2 bad", ",", ("ReadingError", 3, 2)),
        ("earlier excessive length", "0" * 97 + "\t1\nbad\t1", ".", ("ReadingError", 1, 1)),
    ])
    cases = examples + rejected
    payload = [{"text": c[1], "decimal": c[2]} for c in cases]
    proc = subprocess.run(
        [options.node, "--input-type=module", "-e", JS], cwd=options.app,
        input=json.dumps(payload), text=True, stdout=subprocess.PIPE, check=True, timeout=60,
    )
    results = json.loads(proc.stdout)
    assert len(results) == len(cases)
    groups = rows = 0
    for case, result in zip(cases, results):
        try:
            n, m = verify(case, result)
        except Exception:
            print("Failed:", case[0], repr(case[1])[:250])
            raise
        groups += n
        rows += m
    print(f"PASS: {len(examples)} datasets, {groups} groups, {rows} readings, both CSV formats.")
    print(f"PASS: {len(rejected)} invalid inputs gave the expected errors and source locations.")


if __name__ == "__main__":
    main()
