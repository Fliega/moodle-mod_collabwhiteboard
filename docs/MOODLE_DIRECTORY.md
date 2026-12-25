# Listing for the Moodle plugins directory

## Name

Collaboration Whiteboard: shared board for group work

## Short summary

Online whiteboard activity for Moodle 5.0 to 5.3: a class or group works on one board with sticky notes, drawings, mind maps, comments and voting. Runs on your own site, with no account elsewhere and no extra server.

## Description

When a class collects ideas together, the board is often on another website. Students need an account there, their contributions sit with a third party, and the result is not part of the course. This activity puts the board into the course itself, next to the other activities and with the same groups and roles.

### A lesson with the board

1. Open one of 14 templates, such as brainstorm, Kanban, SWOT, KWL, retrospective or flowchart, or start on an empty page.
2. Turn on private sticky notes and start the timer. Everybody writes, and students do not see the notes of the others.
3. Reveal the private notes. They appear for the whole class at once.
4. Group related notes in frames, then open voting. You set how many votes each person has.
5. Save a version with a name and export the page as a PDF for the course.

### Working on the canvas

- Sticky notes, text, shapes, frames, pen and marker, images, links and emoji stamps
- Connectors that stay attached when a shape is moved, and handles that add the next note of a mind map
- Several pages on one board, with a minimap, zoom and touch support
- Cursors with names, a laser pointer, raised hands, and comments with replies
- Following another person, or presenting your own view to everyone on the board
- Export as PNG, SVG, PDF or a board file that can be imported into another board

### What teachers control

Each board has an edit mode: everyone can edit everything, people edit their own items only, or view only with comments and votes. In anonymous mode, students see each other under animal aliases, while teachers still see the names. Teachers can lock items, clear a page and restore an earlier version. The site also saves versions automatically while a board is in use.

Activity completion can depend on the number of items a student has added. In an activity with groups, each group has a board of its own. With separate groups, students reach only the board of their group, and the server checks this on every request.

### Default permissions

Students can view, draw and export. Editing and non-editing teachers can also manage a board, which includes reading private notes before they are revealed. Guests can only look. Adding the activity to a course is reserved for editing teachers and managers.

### Where the data is kept

Board items, comments, votes, pictures and saved versions are stored in the database and file storage of your Moodle site, together with the user id of the author. The plugin loads no scripts or fonts from other servers and sends nothing to a service. It implements the Moodle Privacy API, so the contributions of a person can be exported or deleted for a GDPR request, including those in saved versions.

### Installing it

1. Install the plugin under Site administration > Plugins > Install plugins and complete the upgrade.
2. Check the refresh interval and the picture size limit under Site administration > Plugins > Activity modules > Collab Whiteboard.
3. In a course, turn editing on, add the activity Collab Whiteboard and choose who can edit.

### Limits you should know

- This is a beta release. Try it on a test site first.
- Changes are fetched at an interval, by default every 1.5 seconds. They do not appear instantly.
- Thirty people on one board cause about 20 requests per second at that setting. A longer interval lowers the load.
- If two people change the same item at the same moment, one change is kept.
- The board has no grade.
- Course backups contain boards and pictures, but no saved versions.

## Tags

online whiteboard, collaboration, brainstorming, sticky notes, mind map, group work, voting, Kanban

## Links

- Source code: https://github.com/Fliega/moodle-mod_collabwhiteboard
- Documentation: https://github.com/Fliega/moodle-mod_collabwhiteboard#readme
- Issue tracker: https://github.com/Fliega/moodle-mod_collabwhiteboard/issues
