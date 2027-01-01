# Admin guide

## Requirements

- Moodle 5.0 to 5.3 (`$plugin->supported = [500, 503]`)
- PHP as required by your Moodle
- PostgreSQL, MariaDB or MySQL
- No cron beyond the normal Moodle cron, no extra services

## Installing

Copy the folder to `mod/collabwhiteboard`, or upload the ZIP at *Site administration > Plugins > Install plugins*, then run the upgrade. The JavaScript is pre-built in `amd/build`; you do not have to run grunt unless you change `amd/src`.

If you do change the source, build with `grunt amd` in your Moodle checkout.

## Site settings

*Site administration > Plugins > Activity modules > Collab Whiteboard*

| Setting | Default | What it does |
|---|---|---|
| Refresh interval | 1500 ms | How often an active browser asks for changes. Allowed range 1000 to 5000 |
| Quiet refresh interval | 8000 ms | Used when the tab is hidden or nobody else is on the board. Allowed range 3000 to 30000 |
| Picture size limit | 3 MB | Largest picture a learner can place. Pictures are also scaled down in the browser before upload |

## Permissions

| Capability | Default roles | Meaning |
|---|---|---|
| `mod/collabwhiteboard:view` | Guest, Student, Teacher, Non-editing teacher, Manager | See the board |
| `mod/collabwhiteboard:draw` | Student, Teacher, Non-editing teacher, Manager | Add and change items (within the edit mode) |
| `mod/collabwhiteboard:manage` | Teacher, Non-editing teacher, Manager | Board settings, lock items, see private notes, reveal, clear, summon, save and restore versions, delete any page |
| `mod/collabwhiteboard:export` | Student and up | Export as PNG, SVG, PDF or board file |
| `mod/collabwhiteboard:addinstance` | Editing teacher, Manager | Add the activity to a course |

Group access follows the usual rules: with separate groups and no `accessallgroups`, a person only reaches their group's board. The server checks this on every call; the client cannot request another group's page. Presence, cursors and summons stay inside the group as well.

## How the traffic looks

Every open board makes one web service call (`mod_collabwhiteboard_sync`) per interval. It carries the person's changes (if any), a presence update, and gets back what changed since the last revision. For an idle board with nothing changed the response is a few hundred bytes.

Rough planning: 30 learners on one board at 1.5 s is 20 requests per second. If that is too much for your hardware, raise the refresh interval to 2500 to 3000 ms; the board still feels live.

Writes take a short lock per board (`core\lock`) so revisions are handed out in order. Make sure your site's lock factory is sane (the default DB or file locks are fine).

## Limits and housekeeping

- 100 pictures per learner and board; teachers have no limit
- 5000 items per board by default (set per board), 300 changes and 900 KB per request, 48 KB per item
- Large boards are sent in pages of 1500 items
- Deleted items stay as markers for 7 days, then are removed by the *cleanup* scheduled task. A browser that was away longer than that reloads the board
- Presence and events are short-lived and cleared by the same task
- The *autosnapshot* task saves a version of boards that changed. Older versions are trimmed (the newest 24 automatic and 40 manual ones per page are kept)

- The *removal of unused pictures* task runs once a day and deletes pictures that are neither on a page nor in a saved version. Boards that changed in the last 24 hours are left alone

The tasks are listed at *Site administration > Server > Tasks > Scheduled tasks*.

## Privacy

The plugin implements the Moodle Privacy API: the metadata declaration, finding a user's contexts, export and deletion for one user, for a context and for several users. Items a person created are deleted or exported with their name; comments, votes and pictures too, and also items that only exist in a saved version. Pictures are stored in the Moodle file system under the activity context.

Anonymous boards hide names and user ids from learners in the interface and in the data sent to the browser: each person appears under an alias and a number that belongs to this board only. Teachers always see names.

Once somebody else has added an item, comment or vote, a teacher cannot switch anonymous mode off, neither on the board nor in the activity settings or through web services. It is free again when the contributions of others are deleted on all pages of all groups, or after a course reset. When it is then switched off, the items of others in saved versions lose their author, so that restoring a version shows no names. Copies and restored backups keep the mode they were made with.

## Backup and restore

Boards, pages, items and pictures go into the course backup, with or without user data. Saved versions are not included. If the groups are not restored, the pages of group boards are left out. Without user data you get the activity and its settings with an empty board.

## Troubleshooting

**The board says it is offline.** The browser could not reach `lib/ajax/service.php`. Check the network. The board keeps your changes and sends them when it reconnects.

**The board says you are no longer logged in.** Leave the board open, log in again in another tab and come back. The board then sends what you added in the meantime. This works only for the same person.

**Changes appear with a delay.** Look at the refresh interval, and at server response times for the sync call. Something slow, such as a heavy plugin hooking every request, shows up here first.

**Pictures do not upload.** Check the size limit, PHP `upload_max_filesize` and `post_max_size`; pictures are sent as base64 in the request body, so allow about a third more than the file size.

**The page jumps when I open the board.** Some themes add their own padding or a footer. Use the full-screen button, or tell us which theme, so we can look.

**Missing text or a "[[string]]" on screen.** Report the key shown. All text comes from the language file `lang/en/collabwhiteboard.php`; to translate, copy it to `lang/<code>/` or use AMOS.

## Uninstalling

*Site administration > Plugins > Plugins overview > Collab Whiteboard > Uninstall* removes the tables, files and settings. Deleting an activity from a course removes only that board.
