"""aaw-editions.py on tiny synthetic edition zips: the new format with its own
manuscripts, the older one with a master manuscript, the share crop for each
layout, nested and duplicated sources, checksums, damaged zips, holds, cast and
speaker aliases, dialogue separators, markdown, the review gate, track themes,
parts, the output-folder guards and --check. Lines quoted from the owner's 1600
master manuscript (AAW-002, 027, 046, 065, 139, 200, 773, 976, 1491) are the
fixtures for the defects they once tripped."""

import contextlib
import csv
import hashlib
import importlib.util
import io
import json
import os
import re
import shutil
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

_spec = importlib.util.spec_from_file_location("aaw_editions", HERE.parent / "aaw-editions.py")
aaw = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(aaw)

REPO = HERE.parent.parent
CAST_FILE = REPO / "src" / "lib" / "vip" / "cast.generated.ts"

THEMES = {"_about": "test", "M17": ["T12", "T05"], "D14": ["T12"], "M18": ["T10"],
          "Z01 · Full Label Track": ["T03"]}

# Layouts as the real zips cut them: (strip w, h, ratio, [(left, top, right, bottom)])
GRID = (1254, 1254, "1:1", [(0, 0, 618, 617), (638, 0, 1254, 617), (0, 637, 618, 1254), (638, 637, 1254, 1254)])
WIDE = (1672, 941, "16:9", [(0, 0, 1672, 941)])
PAIR = (1448, 1086, "4:3", [(0, 0, 717, 1086), (732, 0, 1448, 1086)])

NOTE_BODY = (
    "Parallel tests can intermittently fail even when the code is unchanged. Two jobs writing "
    "to one fixture can overwrite each other’s inputs, so a retry solves the timing rather "
    "than the cause."
)
NOTE_TRY = (
    "Reproduce one flaky test with two jobs in parallel, then rerun with separate fixture "
    "namespaces and compare the outcomes."
)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def art(eid, p, salt=""):
    return b"\x89PNG\r\n\x1a\n" + f"{eid}-P{p}{salt}".encode()


def manuscript(eid, title, track, cast, panels, note):
    """A new-format per-edition manuscript, image prompt included (it must be ignored)."""
    lines = [f"# {eid} — {title}", "",
             f"Track: {track} | Vertical: V2 · Series B | Format: x | Cast: {cast}", "",
             "## Storyboard Script", ""]
    for i, (staging, dialogue) in enumerate(panels, 1):
        lines += [f"Panel {i} (Beat): {staging} | Dialogue: {dialogue}", ""]
    lines += ["## Tuesday Field Note", "", note, "", "## Image Generation Prompt", "",
              "Exact panel staging and lettering: Panel 1 (Setup): WRONG. Dialogue: Amr: \"wrong\"", ""]
    return "\n".join(lines)


class Edition:
    def __init__(self, n, title="A Title", layout=GRID, salt="", note=None, ms=None, bad_sha=None,
                 missing=None):
        self.n, self.title, self.layout, self.salt = n, title, layout, salt
        self.eid = f"AAW-{n:03d}"
        self.note = note if note is not None else (
            f"# {self.eid} — {title}\n\n## Tuesday Field Note\n\n{NOTE_BODY} Try this week: {NOTE_TRY}\n")
        self.ms = ms
        self.bad_sha = bad_sha  # panel number whose listed sha is wrong
        self.missing = missing  # panel number whose file is left out


def build_zip(path, editions, new_format=True, prefix="", extra=None, stamp=None):
    """
    A zip like the owner's: csvs at prefix, panels/, strips/, field_notes/[, manuscript/].
    stamp, a (Y, M, D, h, m, s) tuple, dates every member; without it they're dated now.
    """
    ed_cols = ["edition_id", "title", "panel_count", "strip_width", "strip_height", "manuscript_ratio",
               "strip_file", "field_note_file", "strip_sha256"] + (["manuscript_file"] if new_format else [])
    ed_rows, pn_rows, files = [], [], {}
    for e in editions:
        w, h, ratio, boxes = e.layout
        strip = b"STRIP" + e.eid.encode() + e.salt.encode()
        files[f"strips/{e.eid}.png"] = strip
        files[f"field_notes/{e.eid}.md"] = e.note.encode("utf-8")
        row = [e.eid, e.title, str(len(boxes)), str(w), str(h), ratio, f"strips/{e.eid}.png",
               f"field_notes/{e.eid}.md", sha(strip)]
        if new_format:
            if e.ms is not None:
                files[f"manuscript/{e.eid}.md"] = e.ms.encode("utf-8")
                row.append(f"manuscript/{e.eid}.md")
            else:
                row.append("")
        ed_rows.append(row)
        for p, (l, t, r, b) in enumerate(boxes, 1):
            data = art(e.eid, p, e.salt)
            name = f"panels/{e.eid}/{e.eid}-P{p:02d}.png"
            if p != e.missing:
                files[name] = data
            digest = "0" * 64 if p == e.bad_sha else sha(data)
            pn_rows.append([e.eid, str(p), name, str(l), str(t), str(r), str(b), str(r - l), str(b - t), digest])

    def table(cols, rows):
        out = io.StringIO()
        w = csv.writer(out, lineterminator="\n")
        w.writerow(cols)
        w.writerows(rows)
        return out.getvalue().encode("utf-8")

    with zipfile.ZipFile(path, "w") as z:
        def put(name, data):
            z.writestr(zipfile.ZipInfo(name, date_time=stamp) if stamp else name, data)

        put(prefix + "edition_index.csv", table(ed_cols, ed_rows))
        put(prefix + "panel_index.csv", table(
            ["edition_id", "panel", "file", "left", "top", "right", "bottom", "width", "height", "sha256"], pn_rows))
        for name, data in files.items():
            put(prefix + name, data)
        for name, data in (extra or {}).items():
            put(name, data)
    return path


def damage(path, marker):
    """Flips the last byte of marker inside a stored zip, so that member fails its CRC check."""
    raw = bytearray(path.read_bytes())
    at = raw.index(marker) + len(marker) - 1
    raw[at] ^= 0x01
    path.write_bytes(bytes(raw))


def text_fields(episode):
    """Every free-text value an episode carries into stories.json."""
    yield episode["working_title"]
    yield episode["lesson"]
    yield episode.get("try_action", "")
    for panel in episode["panels"]:
        yield panel["visual"]
        for d in panel["dialogue"]:
            yield d["speaker"]
            yield d["line"]


def run(argv):
    """main's exit code and what it printed."""
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = aaw.main(argv)
    return code, out.getvalue()


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="aaw-test-"))
        self.themes = self.tmp / "themes.json"
        self.themes.write_text(json.dumps(THEMES), encoding="utf-8")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def out(self, name="out"):
        return self.tmp / name

    def write(self, sources, *extra, out=None):
        out = out or self.out()
        argv = []
        for s in sources:
            argv += ["--source", str(s)]
        argv += ["--out", str(out), "--themes", str(self.themes), *extra]
        code, printed = run(argv)
        report = json.loads((out / "report.json").read_text(encoding="utf-8"))
        return code, printed, report

    def stories(self, part="part-01", out=None):
        path = (out or self.out()) / part / "editorial" / "stories.json"
        return {e["episode_id"]: e for e in json.loads(path.read_text(encoding="utf-8"))["episodes"]}


class NewFormat(Base):
    def setUp(self):
        super().setUp()
        ms = manuscript(
            "AAW-1634", "One Tray, Two Builds", "M17 · CI/CD Flaky Tests & Merge-Queue Gridlock",
            "Dependable Beaver, Sticky, Mystery Guest",
            [("Beaver’s screen shows two lanes.", "None"),
             ("The triangle drops in.", 'Parrot: “One tray?” Raccoon: "Two builds."'),
             ("A red cross appears.", 'Narrator: "Meanwhile…"'),
             ("Two trays, two checks.", "Beaver: “Separate “fixtures” fixed it.”")],
            "ignored, the zip's field note wins")
        build_zip(self.tmp / "Weekly_AAW-1634_AAW-1637.zip", [
            Edition(1634, "One Tray, Two Builds", GRID, ms=ms),
            Edition(1637, "Yesterday’s Switch", WIDE, ms=manuscript(
                "AAW-1637", "Yesterday’s Switch", "M18 · Feature Flags & Zombie Toggles",
                "Customer Voice Parrot, Requirement Chameleon",
                [("Parrot holds a screenshot.", 'Customer Voice Parrot: "Sent yesterday." '
                  'Requirement Chameleon: "Today’s switch has an alibi."')], "note")),
        ])
        self.code, self.printed, self.report = self.write([self.tmp / "Weekly_AAW-1634_AAW-1637.zip"])
        self.eps = self.stories()

    def test_episode_fields_and_exact_art(self):
        self.assertEqual(self.code, 0)
        ep = self.eps["AAW-1634"]
        self.assertEqual(ep["production_number"], 1634)
        self.assertEqual(ep["working_title"], "One Tray, Two Builds")
        self.assertEqual(ep["lesson"], NOTE_BODY)
        self.assertEqual(ep["try_action"], NOTE_TRY)
        self.assertEqual(ep["squad_question"], "")
        self.assertTrue(ep["auto_corner"])
        self.assertEqual(ep["art_files"], [f"art/AAW-1634-P{p:02d}.png" for p in range(1, 5)])
        for p, name in enumerate(ep["art_files"], 1):
            self.assertEqual((self.out() / "part-01" / name).read_bytes(), art("AAW-1634", p))
        self.assertEqual(ep["strip"], {"width": 1254, "height": 1254, "ratio": "1:1"})
        self.assertEqual(ep["panels"][1]["box"], {"x": 638, "y": 0, "width": 616, "height": 617})
        self.assertEqual(ep["panels"][0]["visual"], "Beaver’s screen shows two lanes.")
        self.assertEqual(ep["panels"][0]["dialogue"], [])
        self.assertEqual(ep["panels"][0]["embedded_text"], [])

    def test_an_unknown_speaker_leaves_the_edition_unreviewed(self):
        # contract-reviewed-ignores-dialogue-problems: "Narrator" isn't one of the cast.
        self.assertFalse(self.eps["AAW-1634"]["reviewed"])
        self.assertTrue(self.eps["AAW-1637"]["reviewed"])
        self.assertEqual(self.report["unreviewed"],
                         [{"episode_id": "AAW-1634", "reason": "speaker not in the cast: Narrator (P3)"}])
        self.assertEqual(self.report["counts"]["reviewed"], 1)

    def test_geometry_is_x_y_width_height_in_whole_strip_pixels(self):
        for ep in self.eps.values():
            for shape in [ep["share_crop"]] + [p["box"] for p in ep["panels"]]:
                self.assertEqual(sorted(shape), ["height", "width", "x", "y"])
                self.assertTrue(all(type(v) is int for v in shape.values()), shape)
        boxes = [p["box"] for p in self.eps["AAW-1634"]["panels"]]
        self.assertEqual(boxes[3], {"x": 638, "y": 637, "width": 616, "height": 617})

    def test_grid_share_crop_is_the_top_row(self):
        # P1+P2 span 1254 x 617, wider than 1200:630, so it narrows, centred.
        self.assertEqual(self.eps["AAW-1634"]["share_crop"], {"x": 40, "y": 0, "width": 1175, "height": 617})

    def test_wide_single_panel_crop(self):
        self.assertEqual(self.eps["AAW-1637"]["share_crop"], {"x": 0, "y": 16, "width": 1672, "height": 878})
        self.assertEqual(self.eps["AAW-1637"]["strip"]["ratio"], "16:9")

    def test_speakers_cast_and_aliases(self):
        ep = self.eps["AAW-1634"]
        self.assertEqual(ep["cast_names"], ["Dependable Beaver", "Agile Sticky"])
        self.assertIn("Mystery Guest", self.report["unknown_cast"])
        self.assertEqual(ep["panels"][1]["dialogue"], [
            {"speaker": "Customer Voice Parrot", "line": "One tray?"},
            {"speaker": "Automation Raccoon", "line": "Two builds."},
        ])
        self.assertEqual(ep["panels"][2]["dialogue"], [{"speaker": "Narrator", "line": "Meanwhile…"}])
        self.assertIn("Narrator", self.report["unknown_speakers"])
        # Inner quotes of the other kind survive.
        self.assertEqual(ep["panels"][3]["dialogue"][0]["line"], "Separate “fixtures” fixed it.")
        two = self.eps["AAW-1637"]["panels"][0]["dialogue"]
        self.assertEqual([d["speaker"] for d in two], ["Customer Voice Parrot", "Requirement Chameleon"])
        self.assertEqual(two[1]["line"], "Today’s switch has an alibi.")

    def test_themes_from_the_track_code(self):
        self.assertEqual(self.eps["AAW-1634"]["theme_ids"], ["T12", "T05"])
        self.assertEqual(self.eps["AAW-1637"]["theme_ids"], ["T10"])
        self.assertEqual(self.report["unmapped_tracks"], {})

    def test_report_files(self):
        self.assertTrue((self.out() / "report.md").is_file())
        self.assertEqual(self.report["counts"]["by_layout"], {"1-panel 16:9": 1, "4-panel 1:1": 1})
        self.assertFalse((self.out() / ".work").exists())


MASTER = """# Master

## How to

```
## AAW-976 — [Crisp Title]
* **Panel 1 (Setup):** placeholder | **Dialogue:** X: "y"
```

### **AAW-29 — Assurance Badger**

Visual lock: not an edition.

## **AAW-976 — Total Transparency**

* **Pillar:** D14 · Regulated Fintech, Risk & Audit \\| **Format:** 4-Panel (1:1) \\| **Cast:** HiPPO, Spider

### **Storyboard Script**

* **Panel 1 (Setup):** HiPPO pounds a binder. \\| **Dialogue:** HiPPO: "Log everything\\! Auditors love it."
* **Panel 2 (Escalation):** Spider traces red string. \\| **Dialogue:** Dependency Spider: "Plain text? Really\\?"
* **Panel 3 (Turn):** HiPPO waves it off. \\| **Dialogue:** None (silent).
* **Panel 4 (Sting):** A red notice glows. \\| **Dialogue:** Spider: "They found everything."

### **Tuesday Field Note**

Ignored: the zip has one.

## **AAW-1017 — Technically Thursday**

* **Track:** Z99 · Nobody Mapped This \\| **Cast:** Deadline Rabbit, Ahwa Cup

### **Storyboard Script**

* **Panel 1 (Setup):** Rabbit hovers over DEPLOY. \\| **Dialogue:** Rabbit: "Two minutes left\\!"
* **Panel 2 (Sting):** The Cup steams. \\| **Dialogue:** Ahwa: "You ambushed Sunday."

### **Tuesday Field Note**

From the master \\_ only. A headquarters-only rule creates a rush. **Try this week:** Align release cutoffs with coverage.

## **AAW-1018 — Frozen**

* **Pillar:** Z01 · Full Label Track \\| **Cast:** Captain Blocker Ox

### **Storyboard Script**

* **Panel 1 (Setup):** Ox frowns. \\| **Dialogue:** None
* **Panel 2 (Turn):** Ox stamps. \\| **Dialogue:** None
"""


class OldFormat(Base):
    def setUp(self):
        super().setUp()
        old_note = ("# AAW-976 · Total Transparency\n\nBroad mandates collide with privacy laws. "
                    "**Try this week:** Audit one logging pipeline.  \n")
        build_zip(self.tmp / "Weekly_2026-12-04_Part_32.zip", [
            Edition(976, "Total Transparency", GRID, note=old_note),
            Edition(1017, "Technically Thursday", PAIR, note=""),
            Edition(1018, "Frozen", GRID, note="Short note. Try this week: act."),
        ], new_format=False)
        # AAW-1017's field note file is empty, so its note comes from the master.
        self.master = self.tmp / "master.md"
        self.master.write_text(MASTER, encoding="utf-8")
        self.code, _, self.report = self.write(
            [self.tmp / "Weekly_2026-12-04_Part_32.zip"], "--manuscript", str(self.master))
        self.eps = self.stories()

    def test_bold_try_line_split(self):
        ep = self.eps["AAW-976"]
        self.assertEqual(ep["lesson"], "Broad mandates collide with privacy laws.")
        self.assertEqual(ep["try_action"], "Audit one logging pipeline.")

    def test_master_manuscript_fills_cast_track_and_storyboard(self):
        ep = self.eps["AAW-976"]
        self.assertEqual(ep["cast_names"], ["HiPPO", "Dependency Spider"])
        self.assertEqual(ep["theme_ids"], ["T12"])
        self.assertTrue(ep["reviewed"])
        self.assertEqual(ep["panels"][0]["visual"], "HiPPO pounds a binder.")
        self.assertEqual(ep["panels"][0]["dialogue"], [{"speaker": "HiPPO", "line": "Log everything! Auditors love it."}])
        self.assertEqual(ep["panels"][1]["dialogue"][0]["line"], "Plain text? Really?")
        self.assertEqual(ep["panels"][2]["dialogue"], [])
        self.assertEqual(ep["panels"][3]["dialogue"], [{"speaker": "Dependency Spider", "line": "They found everything."}])
        self.assertEqual(self.report["counts"]["manuscript_from"]["master"], 3)

    def test_field_note_falls_back_to_the_master(self):
        ep = self.eps["AAW-1017"]
        self.assertEqual(ep["lesson"], "From the master _ only. A headquarters-only rule creates a rush.")
        self.assertEqual(ep["try_action"], "Align release cutoffs with coverage.")
        self.assertEqual(ep["cast_names"], ["Deadline Rabbit", "Ahwa Cup"])
        self.assertEqual(ep["panels"][1]["dialogue"], [{"speaker": "Ahwa Cup", "line": "You ambushed Sunday."}])

    def test_two_panel_crop(self):
        self.assertEqual(self.eps["AAW-1017"]["share_crop"], {"x": 0, "y": 82, "width": 1448, "height": 760})

    def test_unmapped_track_and_full_label_key(self):
        self.assertEqual(self.eps["AAW-1017"]["theme_ids"], [])
        self.assertEqual(self.report["unmapped_tracks"]["Z99 · Nobody Mapped This"]["count"], 1)
        self.assertEqual(self.eps["AAW-1018"]["theme_ids"], ["T03"])

    def test_panel_count_mismatch_is_unreviewed_and_warned(self):
        self.assertFalse(self.eps["AAW-1018"]["reviewed"])
        self.assertEqual(self.report["panel_count_mismatches"],
                         [{"episode_id": "AAW-1018", "storyboard_panels": 2, "panel_count": 4}])
        self.assertIn({"episode_id": "AAW-1018", "words": 6}, self.report["warnings"]["note_words"])
        self.assertEqual(self.code, 0)  # warnings don't fail


# Dialogue lines from the 1600 master, as its storyboards write them.
AAW_027_P4 = 'Amr: "When do we actually build anything?" / Meeting Monkey: "Q3!"'
AAW_046_P1 = ('Dependable Beaver: "Roughly two to six weeks, depending on the legacy API." / Deadline Rabbit: '
              '"Locking two weeks on the executive roadmap!" / HiPPO: "Thrilled to announce we go live next Friday!"')
AAW_065_P4 = ('Firefighter Fox: "Same crash is back! I\'m restarting prod." | Rubber Duck Analyst: '
              '"Great—add a purple node for recurrence!"')
AAW_139_P1 = ('* **Panel 1 (Single-Panel Sting):** Wide 16:9 shot of a cavernous modern quarterly planning '
              'auditorium. | **Dialogue:** Capacity Camel: "He ignored my Slack for three weeks, then approved four '
              'blockers in sixty seconds!" | **Dialogue:** Dinosaur: "Big-room planning is my only quiet time all '
              'quarter—nobody books 1:1s over it."')
AAW_773_P1 = ('* **Single Panel (Diagram Satire):** Full-bleed editorial flowchart titled `FINTECH $0.01 LEDGER '
              'RECONCILIATION WORKFLOW` filling the wall: Box 1 `VARIANCE: $0.01` arrows to Box 2 '
              '`DUAL-CONTROL APPROVAL (2 SIGN-OFFS)`. | **Dialogue:** Scope Creep Cat: "Just one more committee '
              'sign-off before we write off the penny." Capacity Camel: "The audit trail now costs eighteen thousand '
              'dollars per cent."')


class ReviewGate(Base):
    """reviewed is true only when the storyboard and every panel's dialogue were read in full."""

    def setUp(self):
        super().setUp()

        def ed(n, panels, layout=WIDE, heading=None):
            eid = f"AAW-{n:03d}"
            return Edition(n, f"Edition {n}", layout, ms=manuscript(
                heading or eid, f"Edition {n}", "M17 · x", "Amr", panels, "note"))

        three = [("Amr types.", "None"), ("Monkey waves.", "None"), ("A calendar.", "None")]
        build_zip(self.tmp / "w.zip", [
            ed(21, [("Fox runs in.", "Fox shouts “Fire!”")]),  # no colon: not a pair
            ed(22, [("A caption.", 'Narrator: "Meanwhile…"')]),
            ed(27, three + [("Amr points.", AAW_027_P4)], GRID),
            ed(46, [("Three zones.", AAW_046_P1)]),
            ed(65, three + [("A red alert.", AAW_065_P4)], GRID),
            ed(66, [("Two speak.", 'Amr: "Hi." "Fox": "Yo."')]),  # a quoted name: the pairs run together
            ed(67, [("Amr leaves.", 'Amr: "Bye." He slams the door.')]),  # words outside any pair
            ed(50, [("Someone else's.", 'Amr: "Hi."')], heading="AAW-051"),
        ])
        self.code, _, self.report = self.write([self.tmp / "w.zip"])
        self.eps = self.stories()
        self.why = {u["episode_id"]: u["reason"] for u in self.report["unreviewed"]}

    def test_separated_pairs_are_read_and_reviewed(self):
        self.assertEqual(self.eps["AAW-027"]["panels"][3]["dialogue"], [
            {"speaker": "Amr", "line": "When do we actually build anything?"},
            {"speaker": "Meeting Monkey", "line": "Q3!"},
        ])
        self.assertEqual([d["speaker"] for d in self.eps["AAW-046"]["panels"][0]["dialogue"]],
                         ["Dependable Beaver", "Deadline Rabbit", "HiPPO"])
        self.assertEqual(self.eps["AAW-065"]["panels"][3]["dialogue"], [
            {"speaker": "Firefighter Fox", "line": "Same crash is back! I'm restarting prod."},
            {"speaker": "Rubber Duck Analyst", "line": "Great—add a purple node for recurrence!"},
        ])
        for n in ("AAW-027", "AAW-046", "AAW-065"):
            self.assertTrue(self.eps[n]["reviewed"], n)
            self.assertNotIn(n, self.why)
        self.assertEqual(self.report["unknown_speakers"].keys(), {"Narrator"})

    def test_unparsed_dialogue_and_unknown_speakers_leave_it_unreviewed(self):
        self.assertFalse(self.eps["AAW-021"]["reviewed"])
        self.assertEqual(self.eps["AAW-021"]["panels"][0]["dialogue"], [])
        self.assertEqual(self.why["AAW-021"], "dialogue not read in full in panel 1")
        self.assertFalse(self.eps["AAW-022"]["reviewed"])
        self.assertEqual(self.why["AAW-022"], "speaker not in the cast: Narrator (P1)")
        unparsed = {(d["episode_id"], d["panel"]) for d in self.report["unparsed_dialogue"]}
        self.assertEqual(unparsed, {("AAW-021", 1), ("AAW-066", 1), ("AAW-067", 1)})
        self.assertEqual(self.code, 0)  # not reviewed is a warning, not an error

    def test_a_swallowed_pair_or_stray_words_leave_it_unreviewed(self):
        self.assertFalse(self.eps["AAW-066"]["reviewed"])
        self.assertEqual(self.why["AAW-066"], "dialogue not read in full in panel 1")
        self.assertFalse(self.eps["AAW-067"]["reviewed"])
        self.assertEqual(self.eps["AAW-067"]["panels"][0]["dialogue"], [{"speaker": "Amr", "line": "Bye."}])

    def test_a_manuscript_file_headed_for_another_edition(self):
        # parsing-mismatched-manuscript-edition-silently-used
        self.assertFalse(self.eps["AAW-050"]["reviewed"])
        self.assertTrue(self.why["AAW-050"].startswith("its manuscript file is headed AAW-051, not AAW-050"))
        self.assertIn("AAW-050: its manuscript file has no AAW-050 section; its first section, AAW-051's, was used",
                      self.report["warnings"]["other"])
        self.assertIn("AAW-050: its manuscript file is headed AAW-051", (self.out() / "report.md").read_text("utf-8"))


class Markdown(Base):
    """No markdown reaches a text field in stories.json, and no word is lost unwrapping it."""

    def setUp(self):
        super().setUp()
        note = ("# AAW-200 — Mandatory Joy Update\n\n## Tuesday Field Note\n\n"
                "Improvements designed *for* makers without input *from* makers add admin, and nobody "
                "should paste production `.env` files. _Really._ **Try this week:** Standardize all shared "
                "trackers, exports, and filenames on `YYYY-MM-DD` format.\n")
        ms = manuscript("AAW-200", "x", "M17 · x", "HiPPO, Amr", [
            ("HiPPO pounds a heavy hand on a fintech audit binder labeled `REGULATOR READINESS` while a "
             "terminal reads `TEMP_FIX_IAM: ALLOW *:* // REMOVE TOMORROW`.",
             '**HiPPO**: "Log *everything*! Run `make audit`."'),
            ("A monitor shows `approve_pr`, `merge_main`, and `edit_ci_tests`.", "None"),
            ("Amr reads a *very* long_file_name.", '_Amr_: "That costs 5 \\* 3 hours."'),
            ("The board reads `DONE`, `DONE` and `NOT DONE`.", "None"),
        ], "ignored")
        build_zip(self.tmp / "w.zip", [Edition(200, "Mandatory *Joy* `Update`", GRID, note=note, ms=ms)])
        self.code, _, self.report = self.write([self.tmp / "w.zip"])
        self.ep = self.stories()["AAW-200"]

    def test_inline_code_emphasis_and_bold_are_unwrapped(self):
        ep = self.ep
        self.assertEqual(ep["working_title"], "Mandatory Joy Update")
        self.assertEqual(ep["lesson"], "Improvements designed for makers without input from makers add admin, and "
                                       "nobody should paste production .env files. Really.")
        self.assertEqual(ep["try_action"], "Standardize all shared trackers, exports, and filenames on YYYY-MM-DD format.")
        p = ep["panels"]
        self.assertEqual(p[0]["visual"], "HiPPO pounds a heavy hand on a fintech audit binder labeled REGULATOR "
                                         "READINESS while a terminal reads TEMP_FIX_IAM: ALLOW *:* // REMOVE TOMORROW.")
        self.assertEqual(p[0]["dialogue"], [{"speaker": "HiPPO", "line": "Log everything! Run make audit."}])
        self.assertEqual(p[1]["visual"], "A monitor shows approve_pr, merge_main, and edit_ci_tests.")
        self.assertEqual(p[2]["visual"], "Amr reads a very long_file_name.")
        self.assertEqual(p[2]["dialogue"], [{"speaker": "Amr", "line": "That costs 5 * 3 hours."}])  # escaped
        self.assertEqual(p[3]["visual"], "The board reads DONE, DONE and NOT DONE.")
        self.assertTrue(ep["reviewed"])

    def test_no_markup_left_in_any_text_field(self):
        markup = re.compile(r"`|\*\*|__|(?<![\w*])\*(?=\S)[^*]*\S\*(?![\w*])|(?<!\w)_(?=\S)[^_]*\S_(?!\w)")
        for text in text_fields(self.ep):
            # "ALLOW *:*" was inside a code span: content, kept as written.
            self.assertIsNone(markup.search(text.replace("*:*", "")), text)


class Sources(Base):
    def test_nested_part_zip_with_csvs_in_a_subfolder(self):
        inner = build_zip(self.tmp / "Part_07.zip", [Edition(5), Edition(6, layout=WIDE)], prefix="batch/one/")
        outer = self.tmp / "Consolidated_2026-12-10.zip"
        with zipfile.ZipFile(outer, "w") as z:
            z.write(inner, "parts/Part_07.zip")
        build_zip(self.tmp / "direct.zip", [Edition(7)])
        with zipfile.ZipFile(outer, "a") as z, zipfile.ZipFile(self.tmp / "direct.zip") as d:
            for name in d.namelist():
                z.writestr("direct/" + name, d.read(name))
        code, _, report = self.write([outer])
        self.assertEqual(code, 0)
        self.assertEqual(sorted(self.stories()), ["AAW-005", "AAW-006", "AAW-007"])
        labels = [s["label"] for s in report["sources"]]
        self.assertIn("Consolidated_2026-12-10.zip > parts/Part_07.zip > batch/one", labels)

    def test_duplicate_later_dated_source_wins(self):
        newer = build_zip(self.tmp / "Weekly_2026-12-04_Part_02.zip", [Edition(10, salt="new")])
        older = build_zip(self.tmp / "Weekly_2026-12-01_Part_09.zip", [Edition(10, salt="old"), Edition(11)])
        undated = build_zip(self.tmp / "Weekly_undated.zip", [Edition(10, salt="undated")],
                            stamp=(2026, 11, 30, 9, 0, 0))
        # Given newest first: the date decides, not the order.
        code, _, report = self.write([newer, older, undated])
        self.assertEqual(code, 0)
        ep = self.stories()["AAW-010"]
        self.assertEqual((self.out() / "part-01" / ep["art_files"][0]).read_bytes(), art("AAW-010", 1, "new"))
        dup = report["duplicates"][0]
        self.assertEqual(dup["episode_id"], "AAW-010")
        self.assertEqual(dup["winner"], "Weekly_2026-12-04_Part_02.zip")
        self.assertEqual(dup["decided_by"], "date")
        self.assertEqual(len(dup["copies"]), 3)
        self.assertTrue(dup["art_differs"])
        undated_src = next(s for s in report["sources"] if s["label"] == "Weekly_undated.zip")
        self.assertEqual((undated_src["date"], undated_src["dated_by"]), ("2026-11-30", "newest file"))

    def test_same_date_higher_part_wins_then_order(self):
        a = build_zip(self.tmp / "W_2026-12-04_Part_33.zip", [Edition(3, salt="33")])
        b = build_zip(self.tmp / "W_2026-12-04_Part_32.zip", [Edition(3, salt="32")])
        self.write([a, b])
        self.assertEqual(self.report_winner(), "W_2026-12-04_Part_33.zip")

    def report_winner(self, key="winner"):
        return json.loads((self.out() / "report.json").read_text(encoding="utf-8"))["duplicates"][0][key]

    def winning_art(self, eid):
        ep = self.stories()[eid]
        return (self.out() / "part-01" / ep["art_files"][0]).read_bytes()

    def test_an_undated_zip_is_dated_by_its_newest_file_not_ranked_oldest(self):
        # robustness-latest-source-misranked, case 1: the real AAW-1634_AAW-1638 zip has no
        # date in its name, yet its files (2026-12-05) are newer than Part_32's (2026-12-04).
        dated = build_zip(self.tmp / "Weekly_2026-12-04_Part_32.zip", [Edition(976, salt="old")],
                          stamp=(2026, 12, 4, 12, 8, 0))
        undated = build_zip(self.tmp / "Weekly_Illustrated_AAW-976_fix.zip", [Edition(976, salt="fixed")],
                            stamp=(2026, 12, 5, 21, 6, 0))
        code, _, _ = self.write([undated, dated])
        self.assertEqual(code, 0)
        self.assertEqual(self.winning_art("AAW-976"), art("AAW-976", 1, "fixed"))
        self.assertEqual(self.report_winner("decided_by"), "date")

    def test_a_browser_redownload_with_newer_files_wins_in_a_folder_source(self):
        # Case 2: "X (1).zip" sorts before "X.zip", so the scan order alone picked the original.
        folder = self.tmp / "downloads"
        folder.mkdir()
        build_zip(folder / "Weekly_2026-12-04_Part_32.zip", [Edition(976, salt="old")],
                  stamp=(2026, 12, 4, 12, 8, 0))
        build_zip(folder / "Weekly_2026-12-04_Part_32 (1).zip", [Edition(976, salt="fixed")],
                  stamp=(2026, 12, 6, 9, 30, 0))
        code, _, report = self.write([folder])
        self.assertEqual(code, 0)
        self.assertEqual(self.winning_art("AAW-976"), art("AAW-976", 1, "fixed"))
        self.assertEqual(report["duplicates"][0]["winner"], "downloads > Weekly_2026-12-04_Part_32 (1).zip")
        self.assertEqual(report["duplicates"][0]["decided_by"], "newest file time")

    def test_a_dated_parent_folder_doesnt_date_an_undated_zip_inside_it(self):
        # Case 3: the folder's 2026-12-14 used to make a stale undated copy the newest.
        folder = self.tmp / "AAW downloads 2026-12-14"
        folder.mkdir()
        build_zip(folder / "old_undated_copy.zip", [Edition(5, salt="stale")], stamp=(2026, 12, 1, 8, 0, 0))
        build_zip(folder / "Weekly_2026-12-10_Part_50.zip", [Edition(5, salt="current")],
                  stamp=(2026, 12, 10, 8, 0, 0))
        code, _, _ = self.write([folder])
        self.assertEqual(code, 0)
        self.assertEqual(self.winning_art("AAW-005"), art("AAW-005", 1, "current"))

    def test_differing_copies_nothing_tells_apart_are_an_error(self):
        folder = self.tmp / "downloads"
        folder.mkdir()
        stamp = (2026, 12, 4, 12, 8, 0)
        build_zip(folder / "Weekly_2026-12-04_Part_32.zip", [Edition(976, salt="a")], stamp=stamp)
        build_zip(folder / "Weekly_2026-12-04_Part_32 (1).zip", [Edition(976, salt="b")], stamp=stamp)
        code, printed, report = self.write([folder])
        self.assertEqual(code, 1)
        self.assertEqual(report["duplicates"][0]["decided_by"], "scan order")
        self.assertEqual(len(report["ambiguous_duplicates"]), 1)
        self.assertTrue(report["ambiguous_duplicates"][0].startswith("AAW-976: "))
        self.assertIn("errors", printed)

    def test_on_a_full_tie_a_later_source_option_wins(self):
        stamp = (2026, 12, 4, 12, 8, 0)
        a = build_zip(self.tmp / "a.zip", [Edition(7, salt="a")], stamp=stamp)
        b = build_zip(self.tmp / "b.zip", [Edition(7, salt="b")], stamp=stamp)
        code, _, report = self.write([b, a])
        self.assertEqual(code, 0)
        self.assertEqual(self.winning_art("AAW-007"), art("AAW-007", 1, "a"))
        self.assertEqual(report["duplicates"][0]["decided_by"], "order given")
        self.assertEqual(report["ambiguous_duplicates"], [])

    def test_a_damaged_member_skips_only_its_edition(self):
        # robustness-damaged-member-aborts-whole-run: a bad CRC used to end the run with a traceback.
        z = build_zip(self.tmp / "w.zip", [Edition(1), Edition(2), Edition(3), Edition(4)])
        damage(z, art("AAW-002", 1))  # a panel
        damage(z, b"STRIPAAW-003")  # a strip
        damage(z, NOTE_TRY.encode("utf-8"))  # AAW-001's field note: the first copy of the text
        code, printed, report = self.write([z])
        self.assertEqual(code, 1)
        self.assertEqual(sorted(self.stories()), ["AAW-004"])
        skipped = {s["episode_id"]: " ".join(s["problems"]) for s in report["skipped"]}
        self.assertEqual(sorted(skipped), ["AAW-001", "AAW-002", "AAW-003"])
        self.assertIn("unreadable file panels/AAW-002/AAW-002-P01.png", skipped["AAW-002"])
        self.assertIn("unreadable file strips/AAW-003.png", skipped["AAW-003"])
        self.assertIn("unreadable file field_notes/AAW-001.md", skipped["AAW-001"])
        self.assertTrue((self.out() / "report.md").is_file())
        code, printed = run(["--check", "--source", str(z), "--themes", str(self.themes)])
        self.assertEqual(code, 1)
        self.assertIn("unreadable file panels/AAW-002/AAW-002-P01.png", printed)

    def test_a_damaged_inner_zip_is_a_source_problem(self):
        inner = build_zip(self.tmp / "Part_07.zip", [Edition(5)])
        outer = self.tmp / "Consolidated.zip"
        with zipfile.ZipFile(outer, "w") as z:
            z.write(inner, "parts/Part_07.zip")
        build_zip(self.tmp / "ok.zip", [Edition(6)])
        damage(outer, art("AAW-005", 2))
        code, _, report = self.write([outer, self.tmp / "ok.zip"])
        self.assertEqual(code, 1)
        self.assertEqual(sorted(self.stories()), ["AAW-006"])
        self.assertIn("Consolidated.zip > parts/Part_07.zip: can't be read", report["source_problems"][0])

    def test_a_hold_matching_no_edition_fails_the_run(self):
        # robustness-hold-typo-passes-silently: AAW-3350 was meant to be AAW-335.
        z = build_zip(self.tmp / "w.zip", [Edition(n) for n in (334, 335, 336)])
        code, printed, report = self.write([z], "--hold", "AAW-3350")
        self.assertEqual(code, 1)
        self.assertEqual(report["held_not_found"], ["AAW-3350"])
        self.assertIn("--hold matched no edition in the sources: AAW-3350", printed)
        code, printed = run(["--check", "--source", str(z), "--themes", str(self.themes), "--hold", "AAW-3350"])
        self.assertEqual(code, 1)
        self.assertIn("AAW-3350", printed)

    def test_sha_mismatch_and_missing_file_are_skipped_with_an_error(self):
        z = build_zip(self.tmp / "w.zip", [Edition(1), Edition(2, bad_sha=3), Edition(4, missing=2)])
        code, printed, report = self.write([z])
        self.assertEqual(code, 1)
        self.assertEqual(sorted(self.stories()), ["AAW-001"])
        skipped = {s["episode_id"]: s["problems"] for s in report["skipped"]}
        self.assertIn("sha256 mismatch for panels/AAW-002/AAW-002-P03.png", skipped["AAW-002"])
        self.assertIn("missing file panels/AAW-004/AAW-004-P02.png", skipped["AAW-004"])
        self.assertEqual(report["sha_mismatches"][0]["episode_id"], "AAW-002")
        self.assertIn("errors", printed)

    def test_hold_and_range(self):
        z = build_zip(self.tmp / "w.zip", [Edition(n) for n in (1, 2, 3, 335, 400)])
        code, _, report = self.write([z], "--hold", "AAW-335", "--hold", "2", "--to", "399")
        self.assertEqual(code, 0)
        self.assertEqual(sorted(self.stories()), ["AAW-001", "AAW-003"])
        self.assertEqual(report["held"], ["AAW-002", "AAW-335"])
        self.assertEqual(report["counts"]["in_range"], 4)

    def test_a_held_edition_with_bad_art_doesnt_fail_the_run(self):
        z = build_zip(self.tmp / "w.zip", [Edition(1), Edition(2, bad_sha=1)])
        code, _, report = self.write([z], "--hold", "AAW-002")
        self.assertEqual(code, 0)
        self.assertEqual(report["skipped"], [])

    def test_parts_split_at_part_size(self):
        z = build_zip(self.tmp / "w.zip", [Edition(n) for n in (5, 1, 4, 2, 3)])
        _, _, report = self.write([z], "--part-size", "2")
        self.assertEqual([p["folder"] for p in report["parts"]], ["part-01", "part-02", "part-03"])
        self.assertEqual(sorted(self.stories("part-01")), ["AAW-001", "AAW-002"])
        self.assertEqual(sorted(self.stories("part-03")), ["AAW-005"])
        self.assertTrue((self.out() / "part-03" / "art" / "AAW-005-P04.png").is_file())
        self.assertFalse((self.out() / "part-01" / "art" / "AAW-003-P01.png").exists())

    def test_a_folder_source(self):
        z = build_zip(self.tmp / "w.zip", [Edition(8)], prefix="inner/")
        folder = self.tmp / "unzipped"
        with zipfile.ZipFile(z) as zf:
            zf.extractall(folder)
        code, _, _ = self.write([folder])
        self.assertEqual(code, 0)
        self.assertEqual(list(self.stories()), ["AAW-008"])


class Guards(Base):
    def setUp(self):
        super().setUp()
        self.zip = build_zip(self.tmp / "w.zip", [Edition(1)])

    def test_refuses_an_output_folder_inside_the_repository(self):
        inside = REPO / "aaw-test-output-should-not-exist"
        with self.assertRaises(SystemExit) as cm:
            run(["--source", str(self.zip), "--out", str(inside), "--themes", str(self.themes)])
        self.assertIn("inside the repository", str(cm.exception.code))
        self.assertFalse(inside.exists())

    def test_refuses_an_output_folder_in_any_other_git_working_tree(self):
        # robustness-repo-guard-misses-main-checkout: run from a worktree, the main checkout
        # (a .git folder) or another worktree (a .git file) was accepted.
        for kind in ("folder", "file"):
            checkout = self.tmp / f"checkout-{kind}"
            checkout.mkdir()
            if kind == "folder":
                (checkout / ".git").mkdir()
            else:
                (checkout / ".git").write_text("gitdir: ../elsewhere/.git/worktrees/x\n", encoding="utf-8")
            out = checkout / "public" / "aaw"
            with self.assertRaises(SystemExit) as cm:
                run(["--source", str(self.zip), "--out", str(out), "--themes", str(self.themes)])
            self.assertIn(f"inside a git working tree ({checkout.resolve()})", str(cm.exception.code))
            self.assertFalse((checkout / "public").exists())

    def test_refuses_a_non_empty_output_folder(self):
        out = self.out()
        out.mkdir()
        (out / "keep.txt").write_text("x")
        with self.assertRaises(SystemExit) as cm:
            run(["--source", str(self.zip), "--out", str(out), "--themes", str(self.themes)])
        self.assertIn("isn't empty", str(cm.exception.code))
        self.assertEqual(os.listdir(out), ["keep.txt"])

    def test_check_writes_nothing(self):
        before = sorted(p.name for p in self.tmp.iterdir())
        temp_before = set(os.listdir(tempfile.gettempdir()))
        code, printed = run(["--check", "--source", str(self.zip), "--themes", str(self.themes)])
        self.assertEqual(code, 0)
        self.assertIn("Ready to write: 1", printed)
        self.assertEqual(sorted(p.name for p in self.tmp.iterdir()), before)
        leftover = [n for n in set(os.listdir(tempfile.gettempdir())) - temp_before if n.startswith("aaw-editions-")]
        self.assertEqual(leftover, [])

    def test_check_with_out_and_unknown_options_are_refused(self):
        with self.assertRaises(SystemExit) as cm:
            run(["--check", "--source", str(self.zip), "--out", str(self.out())])
        self.assertIn("takes no --out", str(cm.exception.code))
        with self.assertRaises(SystemExit) as cm:
            run(["--check", "--source", str(self.zip), "--frobnicate"])
        self.assertIn("Unknown option --frobnicate", str(cm.exception.code))
        with self.assertRaises(SystemExit):
            run(["--check", "--source", str(self.zip), "--part"])  # no abbreviations
        with self.assertRaises(SystemExit):
            run(["--source", str(self.zip), "--out", str(self.out()), "--part-size", "401"])
        self.assertFalse(self.out().exists())


class Parsing(unittest.TestCase):
    def test_canonical_cast_matches_cast_generated_ts(self):
        names = re.findall(r'^\s*name: "([^"]+)"', CAST_FILE.read_text(encoding="utf-8"), re.M)
        self.assertEqual(len(names), 30)
        self.assertEqual(sorted(aaw.CAST), sorted(names))
        self.assertEqual(len(set(aaw.CAST)), 30)

    def test_aliases(self):
        self.assertEqual(aaw.canonical("Parrot"), "Customer Voice Parrot")
        self.assertEqual(aaw.canonical("Raccoon"), "Automation Raccoon")
        self.assertEqual(aaw.canonical("Sticky"), "Agile Sticky")
        self.assertEqual(aaw.canonical("hippo"), "HiPPO")
        self.assertEqual(aaw.canonical("Amr (off-panel)"), "Amr")
        self.assertEqual(aaw.canonical("Ninja"), "Amr")
        self.assertIsNone(aaw.canonical("Narrator"))

    def test_dialogue_forms(self):
        self.assertEqual(aaw.parse_dialogue("None"), ([], False))
        self.assertEqual(aaw.parse_dialogue("None (silent panel)."), ([], False))
        self.assertEqual(aaw.parse_dialogue('Amr: "Hi." Fox: “Yo.”'),
                         ([("Amr", "Hi."), ("Fox", "Yo.")], False))
        self.assertEqual(aaw.parse_dialogue('Amr (whispering): "Hi."'), ([("Amr (whispering)", "Hi.")], False))
        self.assertEqual(aaw.parse_dialogue("Everyone gasps"), ([], True))
        self.assertEqual(aaw.parse_dialogue('Amr: "Hi." Fox: "Yo."'), ([("Amr", "Hi."), ("Fox", "Yo.")], False))
        self.assertEqual(aaw.parse_dialogue('Amr: "Hi" (smiling).'), ([("Amr", "Hi")], False))

    def test_pipe_separated_pairs_are_split(self):
        # parsing-pipe-separated-dialogue-swallowed (AAW-065 P4): the second pair ran into the first line.
        self.assertEqual(aaw.parse_dialogue(AAW_065_P4), ([
            ("Firefighter Fox", "Same crash is back! I'm restarting prod."),
            ("Rubber Duck Analyst", "Great—add a purple node for recurrence!"),
        ], False))

    def test_a_second_dialogue_label_splits_too(self):
        # AAW-139 P1: '" | Dialogue: Dinosaur: "' was left inside Capacity Camel's line.
        board = aaw.read_storyboard([AAW_139_P1])
        self.assertEqual(board[1]["staging"], "Wide 16:9 shot of a cavernous modern quarterly planning auditorium.")
        lines, missed = aaw.parse_dialogue(board[1]["dialogue"])
        self.assertFalse(missed)
        self.assertEqual([s for s, _ in lines], ["Capacity Camel", "Dinosaur"])
        self.assertEqual(lines[1][1], "Big-room planning is my only quiet time all quarter—nobody books 1:1s over it.")

    def test_slash_separated_pairs_keep_no_slash(self):
        # parsing-slash-separated-speaker-kept-with-slash / contract-slash-speaker (AAW-027 P4, AAW-046 P1).
        self.assertEqual(aaw.parse_dialogue(AAW_027_P4), ([
            ("Amr", "When do we actually build anything?"), ("Meeting Monkey", "Q3!")], False))
        lines, missed = aaw.parse_dialogue(AAW_046_P1)
        self.assertFalse(missed)
        self.assertEqual([s for s, _ in lines], ["Dependable Beaver", "Deadline Rabbit", "HiPPO"])
        # AAW-002 P1: a colon inside the line doesn't split it.
        lines, _ = aaw.parse_dialogue('Bot 1 (caption): "Amr\'s AI Bot: Syncing status." / '
                                      'Bot 2 (caption): "Raccoon\'s AI Bot: Logging blockers."')
        self.assertEqual(lines, [("Bot 1 (caption)", "Amr's AI Bot: Syncing status."),
                                 ("Bot 2 (caption)", "Raccoon's AI Bot: Logging blockers.")])
        self.assertEqual(aaw.canonical("/ Meeting Monkey"), "Meeting Monkey")
        self.assertEqual(aaw.canonical("| HiPPO"), "HiPPO")

    def test_no_speaker_starts_with_a_separator(self):
        for text in (AAW_027_P4, AAW_046_P1, AAW_065_P4, 'A: "x" |B: "y"', 'A: "x"/ B: "y"', 'A: "x" // B: "y"',
                     'A: "x" | | B: "y"', 'A: "x" | Dialogue: B: "y"', 'A: “x” / B: “y”'):
            lines, _ = aaw.parse_dialogue(text)
            self.assertGreaterEqual(len(lines), 2, text)
            for speaker, _ in lines:
                self.assertFalse(speaker.startswith(("/", "|")) or "|" in speaker, (text, speaker))

    def test_a_swallowed_pair_is_flagged(self):
        lines, missed = aaw.parse_dialogue('Amr: "Hi." "Fox": "Yo."')
        self.assertEqual((len(lines), missed), (1, True))
        lines, missed = aaw.parse_dialogue('Amr: "Bye." He slams the door.')
        self.assertEqual((lines, missed), ([("Amr", "Bye.")], True))

    def test_single_panel_storyboard_line(self):
        # parsing-single-panel-storyboard-lines-dropped (AAW-773).
        board = aaw.read_storyboard([AAW_773_P1])
        self.assertEqual(sorted(board), [1])
        self.assertEqual(board[1]["role"], "Diagram Satire")
        self.assertEqual(board[1]["staging"], "Full-bleed editorial flowchart titled FINTECH $0.01 LEDGER "
                                              "RECONCILIATION WORKFLOW filling the wall: Box 1 VARIANCE: $0.01 "
                                              "arrows to Box 2 DUAL-CONTROL APPROVAL (2 SIGN-OFFS).")
        lines, missed = aaw.parse_dialogue(board[1]["dialogue"])
        self.assertFalse(missed)
        self.assertEqual([s for s, _ in lines], ["Scope Creep Cat", "Capacity Camel"])
        self.assertEqual(sorted(aaw.read_storyboard(["- Single-Panel: A wide shot."])), [1])
        # A sentence starting "Single panel" isn't a storyboard line.
        self.assertEqual(aaw.read_storyboard(["Single panel shots work best here."]), {})

    def test_plain_unwraps_markdown_and_keeps_every_word(self):
        # parsing-inline-code-backticks-left-in-visual (AAW-976 P1), parsing-note-emphasis-and-code-left-in-lesson-try
        # (AAW-200, AAW-1491), contract-markdown-in-public-text.
        cases = {
            "binder labeled `REGULATOR READINESS` while": "binder labeled REGULATOR READINESS while",
            "Improvements designed *for* makers without input *from* makers": (
                "Improvements designed for makers without input from makers"),
            "Standardize ... on `YYYY-MM-DD` format.": "Standardize ... on YYYY-MM-DD format.",
            "flags `approve_pr`, `merge_main`, and `edit_ci_tests`": "flags approve_pr, merge_main, and edit_ci_tests",
            "reading `TEMP_FIX_IAM: ALLOW *:* // REMOVE TOMORROW`.": "reading TEMP_FIX_IAM: ALLOW *:* // REMOVE TOMORROW.",
            "a footnote `*ON Q4 ROADMAP`": "a footnote *ON Q4 ROADMAP",
            "**Panel 1 (Setup):** _quietly_ **and** ***loudly***": "Panel 1 (Setup): quietly and loudly",
            "__strong__ and snake_case_name": "strong and snake_case_name",
            "*POP\\!* and 5 \\* 3 and \\_x\\_": "POP! and 5 * 3 and _x_",
            "an unpaired `backtick": "an unpaired backtick",
            "5 * 3 * 2 stays": "5 * 3 * 2 stays",
        }
        for text, want in cases.items():
            self.assertEqual(aaw.plain(text), want, text)

    def test_note_split_variants(self):
        for text in ("Body. Try this week: Do it.", "Body. **Try this week:** Do it.  ",
                     "Body. try THIS week: Do it."):
            self.assertEqual(aaw.split_note(aaw.clean_note(text)), ("Body.", "Do it."))
        self.assertEqual(aaw.split_note("Only a body."), ("Only a body.", None))

    def test_share_crop_matches_the_site_for_a_single_tall_panel(self):
        crop = aaw.share_crop([{"left": 0, "top": 0, "right": 1000, "bottom": 1000}])
        self.assertEqual(crop, {"x": 0, "y": 119, "width": 1000, "height": 525})

    def test_shipped_themes_file_loads_and_covers_the_m_tracks(self):
        themes = aaw.Themes(aaw.DEFAULT_THEMES)
        for n in range(1, 49):
            self.assertIsNotNone(themes.lookup(f"M{n:02d} · anything"), f"M{n:02d}")
        for n in range(1, 17):
            self.assertIsNotNone(themes.lookup(f"D{n:02d} · anything"), f"D{n:02d}")
        self.assertEqual(themes.lookup("M17 · CI/CD Flaky Tests & Merge-Queue Gridlock"), ["T12", "T05"])


if __name__ == "__main__":
    unittest.main()
