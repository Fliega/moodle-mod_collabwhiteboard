<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.svg"><img src="docs/images/hero-light.svg" width="100%" alt="Collab Whiteboard. Around the question why bridges fall down, Jonas, Lena and Aylin have put notes: wind and resonance, too much load, rust, bad inspection with three votes, and a drawing of a cracked bridge."></picture>

One question, thirty people, a few minutes of sticky notes. Collab Whiteboard is that wall inside of a Moodle course: learners
need no account elsewhere, and the plugin sends nothing they write to another company.

<p>
<a href="https://github.com/Fliega/moodle-mod_collabwhiteboard/releases"><img src="docs/images/button-download.svg" width="124" alt="Download"></a>
<a href="docs/user-guide.md#for-teachers-running-a-session"><img src="docs/images/button-teach.svg" width="144" alt="Run a session"></a>
<a href="docs/admin-guide.md#how-the-traffic-looks"><img src="docs/images/button-load.svg" width="152" alt="Load and limits"></a>
</p>

### A session with it

1. **Ask.** Start empty or from a template such as Kanban, SWOT or mind map.
2. **Everybody writes, nobody peeks.** Private notes stay hidden from other learners, and a timer runs.
3. **Reveal.** All notes appear at once. Move them together, connect them, draw on them.
4. **Vote.** Each person has a limited number of votes.
5. **Keep it.** Save a version, or export the board as PDF, PNG or SVG.

<details>
<summary><b>Learners can stay anonymous</b>, to each other but not to you</summary>

<br>

They appear as animals, and their browsers never receive the real names. Teachers still see them. Decide before you start: once
others have added something, the mode cannot be switched off until their contributions are deleted.

</details>

<details>
<summary><b>How live is it?</b> About 1.5 seconds behind.</summary>

<br>

Browsers ask Moodle for changes at a fixed interval, so there is no WebSocket server to run and it works behind the usual proxies. The
price is the short delay, and requests: 30 people on one board cause about 20 per second. Both can be changed in the settings.

If two people change the same note at the same moment, one change wins.

</details>

<details>
<summary><b>What it is not</b>: a graded activity</summary>

<br>

Moodle can mark the activity as done after a number of items, but there is no grade. Saved versions are not part of course
backups. With separate groups, each group has its own board and cannot reach the others.

</details>

**Install:** Moodle 5.0 to 5.3 (not 4.5) with PHP 8.2 or later. Upload the ZIP under *Site administration > Plugins > Install
plugins*, then add *Collab Whiteboard* to a course. The plugin contains no third-party code.

## Quality

<details>
<summary>30 people adding 90 notes in about a second, five times, none lost. Not tried on Safari or with a pen on a tablet.</summary>

<br>

| What | How much (version 1.1.1; rows marked * are from 1.1.0) |
|---|---|
| Unit tests | 60 tests with 268 checks, Moodle 5.3 on PostgreSQL and MariaDB |
| Browser tests | 18 scenarios with 270 steps in Chrome, Moodle 5.3; in Firefox with version 1.1.0 |
| JavaScript tests | 47 tests in Node.js 22, among them an ended login, outages and deleted pages |
| Trial (1.0.3) | 12 and 300 learners in one course, up to 1,794 items on a board |
| At the same moment * | 30 people with 90 new notes in about one second, five times |
| Access * | called as teacher, tutor of one group, tutor without a group, learner, outsider and visitor |
| Failures * | ended session, no network, no answer, and a server that takes 7 seconds for each answer |

Not tested: Safari, real tablets with a pen, a screen reader, MySQL, and more than 30 people at the same moment. The
[test plan](docs/TEST_PLAN.md) has the cases and the test data for your own trial.

</details>

---

[User guide](docs/user-guide.md) | [Admin guide](docs/admin-guide.md) | [Reference](docs/reference.md) | [Changes](CHANGELOG.md) | [Help](SUPPORT.md) | [Security](SECURITY.md) | GPL v3 or later, by [Fliega](http://fliega.com), no warranty
