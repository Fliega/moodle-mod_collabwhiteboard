# Collab Whiteboard for Moodle

A shared whiteboard that lives inside your course. Sticky notes, shapes, connectors, drawings, frames, voting, a timer, live cursors. It is the kind of canvas you may know from Miro, built as a normal Moodle activity, so grades, groups, backups, privacy exports and permissions all work the way they do everywhere else in Moodle.

![A Sprint retrospective board with three people on it](docs/img/board.png)

**Poorman's whiteboard: No extra server. No account somewhere else. No student data leaving your Moodle.**

Plugin type: activity module (`mod_collabwhiteboard`) | Moodle 5.0 and 5.1 | PHP 8.2+ | PostgreSQL, MariaDB, MySQL | GPL v3 or later

---

## Why this exists

Whiteboard tools are great in a workshop and awkward in a school. Learners need yet another login, the data sits with a third party, and the board is gone when the semester ends. Teachers asked for the same thing again and again: "Can we just do this in Moodle?"

Collab Whiteboard is that. You add it like a Forum or a Quiz, pick a template, and learners are working together in a few seconds.

## What you get

**Drawing and building**

- Sticky notes, text, rectangles, ellipses, diamonds, triangles, hexagons and stars
- Connectors that stay glued to shapes and follow them when they move
- Pen, marker and eraser
- Frames that carry their content along when you move them
- Pictures (paste, drag in, or pick a file), links, emoji stamps
- Mind-map handles: click the little plus next to a note and the next one appears, already connected
- Align, distribute, tidy up, group, lock, order, duplicate, copy and paste (also between boards)
- Infinite canvas, a minimap, smooth zoom with trackpad, wheel or pinch

**Working together**

- Everyone's cursor, with names, moving live
- Laser pointer, emoji reactions, "look here" pings
- **Follow** a person, or **present** and bring the whole room with you
- Raise a hand
- Comments with replies, right on the board
- Voting with a vote budget per person
- A shared countdown timer
- Several pages per board, and separate boards per group

**For teachers**

- Edit modes: everyone can edit, people edit only their own items, or view only (comments and votes still work)
- Lock the whole board, or single items
- **Private notes**: learners write without seeing each other's ideas, then you reveal them at once. Perfect for brainstorming without anchoring.
- **Anonymous mode**: learners get friendly aliases, teachers still see names
- Version history with restore, plus an automatic snapshot before anything is cleared
- Clear everything, or only votes, or only comments
- Completion: "add at least N items"
- 14 ready-made templates: Brainstorm, Kanban, SWOT, Retrospective (Start/Stop/Continue), KWL, Mind map, Flowchart, Venn, 2x2 matrix, Pros and cons, Timeline, Five whys, Weekly planner, Icebreaker
- Export as PNG, SVG, PDF, or a board file you can import elsewhere

**For admins**

- Plain Moodle web services plus light polling. No WebSocket server, no Node process, no Redis
- Nothing external is bundled or loaded. All code is in the plugin
- Full Privacy API, backup and restore, GDPR export and delete
- Automatic cleanup of old data

![Selecting a note shows the floating toolbar and quick-add handles](docs/img/selection.png)

## How it works, in short

Each board has a revision counter. When someone changes something, the browser sends the change to Moodle; Moodle stores it under a new revision. Every client asks "what changed since revision N?" every 1.5 to 2 seconds while people are active (slower when idle or in a background tab). If two people edit the same item, the higher version wins and ties are broken deterministically, so everybody ends up looking at the same board.

That is it. Because it is ordinary requests to ordinary Moodle web services, it works behind any proxy, load balancer or school firewall that already lets Moodle through.

Deleted items are kept as tiny markers for a week so slow clients catch up; after that a client that was away for too long simply reloads the page.

## Install

1. Copy this folder to `mod/collabwhiteboard` in your Moodle (so that `mod/collabwhiteboard/version.php` exists).
2. Visit *Site administration > Notifications* and let Moodle install it.
3. In a course, *Add an activity or resource > Collab Whiteboard*.

Or upload the ZIP at *Site administration > Plugins > Install plugins*.

Settings live in *Site administration > Plugins > Activity modules > Collab Whiteboard* (refresh interval, quiet interval, picture size limit).

## Looks

It follows the conventions people know from Miro: tools on the left, people and presenting at the top right, zoom bottom right, a floating toolbar next to what you selected. There is a dark theme, and a layout for phones.

| Command palette (Ctrl+K) | Dark | Phone |
|---|---|---|
| ![](docs/img/command-palette.png) | ![](docs/img/dark.png) | <img src="docs/img/mobile.png" width="180"> |

## Documentation

- [User guide](docs/user-guide.md): for teachers and learners
- [Admin guide](docs/admin-guide.md): permissions, settings, performance, privacy, troubleshooting
- [Changes](CHANGES.md)

## Quality

- This is a work-in-progress hobby project, not thoroughly testd, please use at your own risk.

## Credits

No third-party code is shipped; `thirdpartylibs.xml` is empty on purpose. The icons are small inline drawings, and the optional Font Awesome icons come from Moodle itself.

The look and feel owes a lot to ideas worked out by others: [Miro](https://miro.com) for the overall board experience, [Excalidraw](https://excalidraw.com) and [tldraw](https://tldraw.com) for showing how good a small, fast canvas can feel. No code from any of them is used. Miro is a trademark of its owner; this project is not affiliated with or endorsed by Miro, Excalidraw or tldraw.

## Contributing

Issues and pull requests are welcome at [github.com/Fliega](https://github.com/Fliega).

## License

Copyright 2026 Fliega. Licensed under the GNU GPL v3 or later, the same as Moodle. See <http://www.gnu.org/copyleft/gpl.html>.
