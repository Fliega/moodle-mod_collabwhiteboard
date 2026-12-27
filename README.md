# Collab Whiteboard for Moodle

An activity module that adds a shared, real-time whiteboard to a Moodle course, without an external service or an
additional server.

[![CI](https://github.com/Fliega/moodle-mod_collabwhiteboard/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Fliega/moodle-mod_collabwhiteboard/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Fliega/moodle-mod_collabwhiteboard?include_prereleases&label=release)](https://github.com/Fliega/moodle-mod_collabwhiteboard/releases)
![Moodle 5.0 to 5.3](https://img.shields.io/badge/Moodle-5.0%20to%205.3-f98012)
[![License: GPL v3 or later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue)](LICENSE)

[Features](#features) · [Compatibility](#compatibility) · [Installation](#installation) ·
[User guide](docs/user-guide.md) · [Administration guide](docs/admin-guide.md) · [Changelog](CHANGELOG.md) ·
[Support](SUPPORT.md)

![Board with the results of a sprint retrospective, edited by several participants](docs/img/board.png)

## Overview

External whiteboard services require separate accounts and store learner data with a third party. Collab Whiteboard
provides the same kind of canvas as a regular Moodle activity. Groups, permissions, activity completion, backup and
privacy exports work as they do in other activities, and all content stays in the Moodle database and file storage.

Browsers exchange changes through standard Moodle web services with short polling intervals. No WebSocket server,
Node.js process or Redis instance is needed, and the activity works behind proxies and firewalls that already allow
access to Moodle.

> **Status:** This is a beta release. Test it on a staging site before using it in production.

## Features

### Canvas

- Sticky notes, text, shapes, connectors, frames, pen and marker drawings, images, links and stamps
- Connectors stay attached to shapes, and frames move together with their content
- Mind map handles that add a connected note in one step
- Alignment, distribution, grouping, locking, ordering, and copy and paste between boards
- Several pages per board, a minimap, and zoom with trackpad, mouse wheel or touch

### Collaboration

- Live cursors with names, a laser pointer, reactions and raised hands
- Follow another participant, or present to everyone on the board
- Comments with replies
- Voting with a limited number of votes per person, and a shared countdown timer

### Teaching

- Edit modes: everyone edits, participants edit only their own items, or view only
- Private notes that stay hidden from other learners until the teacher reveals them
- Anonymous mode: learners appear under an alias, teachers still see names
- Version history with restore, and an automatic version before content is cleared
- Activity completion based on the number of items added
- Templates for common methods, such as Kanban, SWOT, KWL, retrospective, mind map and flowchart
- Export as PNG, SVG, PDF or a board file that can be imported elsewhere

## Screenshots

**Selected note with toolbar and connection handles**

![Selected note with the floating toolbar and connection handles](docs/img/selection.png)

| Command palette | Dark theme | Phone |
| --- | --- | --- |
| ![Command palette opened with Ctrl+K](docs/img/command-palette.png) | ![Board in the dark theme](docs/img/dark.png) | <img src="docs/img/mobile.png" width="180" alt="Board on a phone"> |

## Compatibility

| | |
| --- | --- |
| Component | `mod_collabwhiteboard` |
| Moodle | 5.0 to 5.3 LTS |
| PHP | 8.2 or later, as required by the Moodle release |
| Databases | PostgreSQL and MariaDB (tested), MySQL |
| Release | 1.0.3 (beta) |
| Dependencies | None. No third-party code is included. |

## Quality

| What | How much (version 1.0.3) |
| --- | --- |
| Unit tests | 44 tests with 168 checks, on Moodle 5.3 with PostgreSQL and MariaDB |
| Browser tests | 10 scenarios with 127 steps in Chrome, on Moodle 5.3 |
| Trial with learners | 12 and 300 learners in one course, with up to 1,794 items on a board |
| At the same moment | 30 people with 90 new notes in about 1 second, five times, none lost |
| Access | Services called as teacher, tutor of one group, tutor without a group, learner, outsider and visitor |
| Failures | Ended session, network switched off, request without an answer, server with 7 seconds for each answer |

Not tested: Firefox and Safari, real tablets with a pen, a screen reader, MySQL, and more than 30 people at the same moment. The
figures come from a test site and do not replace a trial on your own site. The [test plan](docs/TEST_PLAN.md) describes the cases
and the test data.

## Installation

1. Download the ZIP file from the [releases page](https://github.com/Fliega/moodle-mod_collabwhiteboard/releases) and
   upload it under *Site administration > Plugins > Install plugins*. Alternatively, copy the plugin to
   `mod/collabwhiteboard` (`public/mod/collabwhiteboard` in Moodle 5.1 and later).
2. Open *Site administration > Notifications* and complete the installation.
3. In a course, turn editing on and add the activity *Collab Whiteboard*.

## Configuration

*Site administration > Plugins > Activity modules > Collab Whiteboard*

| Setting | Default | Purpose |
| --- | --- | --- |
| Refresh interval | 1500 ms | How often an active browser requests changes |
| Quiet refresh interval | 8000 ms | Interval for hidden tabs and boards with one participant |
| Picture size limit | 3 MB | Largest image a participant can place |

As a planning figure, 30 participants on one board at the default interval cause about 20 requests per second. The
[administration guide](docs/admin-guide.md) covers load, limits, scheduled tasks and troubleshooting.

## Capabilities

| Capability | Default roles | Purpose |
| --- | --- | --- |
| `mod/collabwhiteboard:view` | Guest, student, teachers, manager | View the board |
| `mod/collabwhiteboard:draw` | Student, teachers, manager | Add and change items within the edit mode |
| `mod/collabwhiteboard:manage` | Teachers, manager | Settings, locking, private notes, versions, clearing |
| `mod/collabwhiteboard:export` | Student, teachers, manager | Export the board |
| `mod/collabwhiteboard:addinstance` | Editing teacher, manager | Add the activity to a course |

With separate groups, participants reach only the board of their own group. The server checks this on every request.

## Security and privacy

- Content is stored in the Moodle database and file storage. The plugin loads no external scripts, fonts or services.
- The Privacy API is implemented for export and deletion, including comments, votes, images and saved versions.
- Anonymous boards do not send names or user ids of other participants to learners.
- Anonymous mode cannot be switched off while the board holds contributions of others. Deleting them on all pages, or a course
  reset, frees the switch.
- Course backups include boards, pages, items and images. Saved versions are not included.

## Known limitations

- Changes appear after the next refresh, by default within about 1.5 seconds. They are not pushed instantly.
- When two people edit the same item at the same time, one of the changes wins. Changes to one item are not merged.
- A board is not graded. Completion can depend on the number of items added.

## Support and contributing

- Questions, bug reports and feature requests: [SUPPORT.md](SUPPORT.md)
- Security problems: [SECURITY.md](SECURITY.md)
- Development and pull requests: [CONTRIBUTING.md](CONTRIBUTING.md)
- Version history: [CHANGELOG.md](CHANGELOG.md)

## License

Copyright 2026 [Fliega](https://github.com/Fliega). Licensed under the [GNU General Public License v3 or later](LICENSE).
Provided without warranty; use at your own risk.
