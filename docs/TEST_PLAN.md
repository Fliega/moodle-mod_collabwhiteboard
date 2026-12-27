# Test plan

Tester: ______  Date: ______  Plugin version: ______  Moodle: ______  PHP: ______  Database: ______  Browser: ______

Copy this file before you tick anything. The numbers of the cases stay the same; new cases get new numbers.

## Setup

- A test site with Moodle 5.0 to 5.3 on PostgreSQL or MariaDB, with cron running. Never use a production site: the script below
  creates accounts.
- *Site administration > Development > Debugging*: level DEVELOPER, messages displayed.
- Two browsers, or one normal and one private window, to work as two people at the same time.

```bash
php mod/collabwhiteboard/tests/fixtures/real_course.php --learners=60 --password='choose one'
```

In Moodle 5.1 and later the path starts with `public/`. The script prints the addresses and names. It is only in the
repository, not in the ZIP file of a release.

## Test data

`N` stands for the number of the course, for example `board1teacher` in the course BOARD1.

| What | Details |
|---|---|
| Course | "Design workshop A & B" with six groups |
| "Ideas for the exhibition" | Everyone edits, 3 votes for each person, complete with 1 item |
| "Feedback wall" | Everyone changes only the own items, private notes |
| "Anonymous questions" | Learners appear under an alias |
| "Studio boards" | Separate groups, one board for each |
| "Plan of the term" | View only |
| "Empty board" | Nothing on it |
| `boardNteacher` | Teacher who edits |
| `boardNtutor` | Teacher who does not edit, member of the first group |
| `boardNnogroup` | Teacher who does not edit, in no group |
| `boardN1`, `boardN7` ... | Learners of the first group; `boardN2`, `boardN8` ... of the second |
| The last learner | Has not drawn anything (`boardN60`) |

Each learner has a note, a shape, a line between them, a stroke of the pen, and a comment with a reply. The texts hold several lines, `p<0.05`,
`A & B`, Arabic, Chinese and Cyrillic letters, and emojis.

## Automatic tests

From the folder of Moodle:

| What | Command | Passed when |
|---|---|---|
| Unit tests | `vendor/bin/phpunit --testsuite mod_collabwhiteboard_testsuite` | OK, no failures |
| One unit test | `vendor/bin/phpunit --filter test_names_keep mod/collabwhiteboard/tests/access_test.php` | OK |
| Browser | `php admin/tool/behat/cli/run.php --tags=@mod_collabwhiteboard` | all scenarios passed |
| One scenario | add `--name="A very long stroke of the pen"` | 1 scenario passed |
| JavaScript and styles | `npx grunt amd stylelint gherkinlint` in the folder of the plugin | no errors, `amd/build` unchanged |

## Short round

About 15 minutes, with `boardN1` and `boardN2` in two browsers on "Ideas for the exhibition".

- [ ] TP-01 Both see the same items, and each other in the bar at the top. The dot beside it is green.
- [ ] TP-02 `boardN1` places a note and types "n<30 & more". It appears for `boardN2` within two seconds, with the same text.
- [ ] TP-03 Both move the same note at the same time. A few seconds later it is in the same place for both.
- [ ] TP-04 Draw with the pen, connect two shapes, move one of them. The line follows.
- [ ] TP-05 Undo and redo with Ctrl+Z and Ctrl+Shift+Z.
- [ ] TP-06 Vote for three notes. The fourth vote is refused.
- [ ] TP-07 Add a page, place a note, go back to page 1 and load the page again. Both pages are complete.
- [ ] TP-08 As `boardNteacher`, save a version, clear the page and restore the version.
- [ ] TP-09 Insert the template *Kanban board*.
- [ ] TP-10 Export as PNG, SVG, PDF and board file. Open each of them.
- [ ] TP-11 Open "Anonymous questions" as `boardN1`: no real names. As `boardNteacher` they are shown.
- [ ] TP-12 At 390 pixels all tools can be reached and the page does not scroll sideways.
- [ ] TP-13 The console of the browser is empty, and no page shows a PHP notice.

## Drawing

- [ ] TP-20 Insert each of the 14 templates. No text shows a name in square brackets.
- [ ] TP-21 Drop a PNG file on the board. It is stored and visible to others. A text file named `no.png` is refused with a message.
- [ ] TP-22 Draw one stroke for about a minute without lifting the pen. After loading the page again it is still complete. (Browser
  test)
- [ ] TP-23 Paste 700 notes and open another page at once. Come back: all 700 are there. (Browser test)
- [ ] TP-24 Import a board file with several hundred long strokes. The dot stays green and everything is stored.
- [ ] TP-25 A link `javascript:alert(1)` in an imported board file does not open.
- [ ] TP-26 A comment and a reply show the name of the author. Nobody else can change them.
- [ ] TP-27 Lay the board so that its lower edge is behind the bar with *Previous* and *Next*. Both links can be clicked.
- [ ] TP-28 At 390 pixels, scroll until the tools are at the left edge of the window. The button for the course index lies above them
  and opens the index. Menus, dialogs, the focus view and the full screen of the board still lie above the page. (Browser test for
  the button) Press it: the course index opens and
  stays open, in Chrome and in Firefox. *Behat*
- [ ] TP-29 Open the board menu, *Board settings*, the templates, the timer and all panels in four combinations: site light or dark,
  board background *Dots* or *Dark*. Every text and button is easy to read (contrast of at least 4.5 to 1), also under the mouse.
- [ ] TP-37 Two people with a light colour, for example yellow, move the mouse on the same board. Their names beside the pointers, the
  names on the notes and the numbers on the comments are easy to read on all five backgrounds.

## Pages and versions

- [ ] TP-30 Rename a page to "n<30 & p<0.05". It is shown exactly so. (Browser and unit test)
- [ ] TP-31 Name a page `<img src=x onerror=alert(1)>`. The text is shown and nothing happens.
- [ ] TP-32 Duplicate a page. Lines are connected to the copies, not to the originals.
- [ ] TP-33 A learner can delete a page only when everything on it is their own. (Unit test)
- [ ] TP-34 Lower the limit of items below the size of a saved version and restore it. A message names the limit. (Browser test)
- [ ] TP-35 Run the task *Whiteboard automatic versions*. Boards that changed have one more version.
- [ ] TP-36 Open the course index and the panel *People* at 1366 pixels, on a board with a long name and eight pages. Every tab and
  every tool in the top row can be clicked, also with 40 people online. Repeat at 1024 and 1920 pixels and with the block drawer
  open. (Browser test for two pages at 1366 pixels)

## Teaching

- [ ] TP-40 "Feedback wall": `boardN1` cannot move the note of `boardN2`. A private note is seen by its author and the teacher only,
  until *Reveal*.
- [ ] TP-41 "Plan of the term": learners have no tools. A request that adds an item is refused.
- [ ] TP-42 Close the voting. Votes stay visible, new ones are refused.
- [ ] TP-43 Send eight votes of one person at the same moment. Three are stored.
- [ ] TP-44 Start the timer, present, and call everybody. Within a few seconds the others see the timer, the offer to follow, and the
  view of the teacher.
- [ ] TP-45 Set *Require items* to 2. After the second item the activity is marked as done for the learner, also in the report on
  activity completion. (Unit test)
- [ ] TP-47 On "Anonymous questions", `boardN1` adds a note. As `boardNteacher`, *Anonymous mode* is fixed in the board settings and in
  the activity settings, with the reason. Clear all pages, switch it off and restore the version from before: the note is back,
  and `boardN2` sees no name on it. (Browser and unit test)
- [ ] TP-46 Update from version 1.0.2 with such a board and run cron. Learners who had enough items are marked as done. (Unit
  test)

## Groups and refused access

- [ ] TP-50 In "Studio boards", `boardN1` sees only the first group: items, people and cursors.
- [ ] TP-51 A request of `boardN1` with the number of a page of the second group is refused.
- [ ] TP-52 `boardNnogroup` gets no board of a group.
- [ ] TP-53 The answers of the server for "Anonymous questions" hold no names or user numbers of others.
- [ ] TP-54 Clear, reveal, settings, versions and unlocking are refused for a learner.
- [ ] TP-55 Send lists, infinite numbers and very long texts instead of normal values. Nothing breaks, numbers are limited.
- [ ] TP-56 Somebody who is not in the course and a visitor without a login get nowhere.

## Failures

- [ ] TP-60 Switch the network off, place four notes, switch it on. The board says *Offline* and sends them later.
- [ ] TP-61 The same, and open another page while the network is off. The board stays on the page and says why. (Browser test)
- [ ] TP-62 Log out in a second tab, then place a note. The browser asks before the login page opens.
- [ ] TP-63 A request gets no answer at all. After 30 seconds the board sends the notes again. (Browser test)
- [ ] TP-64 With a server that needs 7 seconds for each answer, only one request runs at a time and nothing is stored twice.
- [ ] TP-65 Thirty people open a new board at the same moment. It has one first page.

## Backup, reset and privacy

- [ ] TP-70 Back the course up with user data and restore it twice. Pages and items are the same, saved versions are left out.
- [ ] TP-71 Copy the activity: settings and an empty board.
- [ ] TP-72 Reset the course with *Delete all whiteboard content*. Other courses are not touched.
- [ ] TP-73 Export the data of `boardN1`. It holds the own items and no name of others.
- [ ] TP-74 Delete the data of `boardN1`. The items of the others stay.

## Real test

Run the script twice, with 12 and with 300 learners, on Moodle 5.3 and PostgreSQL 18.

1. Work through the short round with two browsers.
2. Let 30 people send three notes each at the same moment, five times. Count the notes, and look at one shape that all of them
   changed: the highest version wins for everybody.
3. Go through the failures (TP-60 to TP-65).
4. Update from the published version with data on the boards. Items, pages and versions do not change.
5. Back up, restore twice, reset, export and delete (TP-70 to TP-74).
6. Look at all boards at 390, 768, 1366 and 1920 pixels, light and dark.
7. Read the PHP log. It has no line from the code of the plugin.

To count the queries, set `$CFG->perfdebug = 15` and read the foot of the page.

| Measured with 1.0.3 | 12 learners | 300 learners | Limit |
|---|---|---|---|
| Items on one board | 66 | 1,794 | |
| Queries, page of the teacher | 74 | 74 | the same for both sizes |
| Queries, page of a learner | 65 | 67 | 5 more at most |
| Time, page | 0.3 s | 0.3 s | 1 s |
| All items for a new browser | | 0.4 s, 2 requests | 3 s |
| 30 people store 3 notes each at once | | 1.0 to 1.2 s, first time 4.6 s | 10 s |
| 30 requests without changes at once | | 0.8 s | 1.5 s |
| 30 people open a new board at once | | 1.8 s | 10 s |
| Copy of a page | | 0.4 s | 5 s |

Measured on a laptop with all services in containers.

## Tracing a bug

- Tables: `collabwhiteboard_el` (one row for each item, `rev` is the number of the change, `deleted` 1 is a marker for 7 days),
  `collabwhiteboard_page`, `collabwhiteboard_snap` (versions), `collabwhiteboard_presence`.
- The dot is not green: open the network view of the browser and read the answer to `mod_collabwhiteboard_sync`.
- An item comes back or disappears: compare `ver`, `nonce` and `rev` of its row with what the browser shows. In the console,
  `cwbBoard.doc.list()` gives the items and `cwbBoard.doc.pending.size` the number of unsent ones.
- Items are refused: the answer lists them under `rej` with a reason (`vote`, `limit`, `denied`, `stale`, `page`, `type`, `invalid`).
- Completion is missing: `course_modules_completion` has a row for each learner who reached the number.

A bug report needs the versions from the first line, the role, the steps, and the message with debugging on.
