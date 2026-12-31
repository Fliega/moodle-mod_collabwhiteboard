# Collab Whiteboard: reference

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

## Compatibility

| | |
| --- | --- |
| Component | `mod_collabwhiteboard` |
| Moodle | 5.0 to 5.3 LTS |
| PHP | 8.2 or later, as required by the Moodle release |
| Databases | PostgreSQL and MariaDB (tested), MySQL |
| Release | 1.1.0 |
| Dependencies | None. No third-party code is included. |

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
[administration guide](admin-guide.md) covers load, limits, scheduled tasks and troubleshooting.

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
