# Changelog

## 1.0.1

Security and privacy release. Updating is recommended for every site.

- With separate groups, presence, cursors and summons no longer reach the boards of other groups.
- Anonymous boards no longer send the user ids of other people to learners.
- On view-only boards learners can no longer change or delete comments and replies of others.
- Closed voting and the number of votes per person are now enforced on the server.
- An item can no longer be put into a state where a teacher cannot change or delete it.
- Learners can delete a page only when everything on it is their own.
- Only teachers can save named versions.
- At most 100 pictures per learner and board. Pictures that are not used any more are removed once a day, and a course reset removes them too.
- Privacy export and deletion now cover pictures and the content of saved versions.
- Backups include the groups of group boards. Without them their pages are left out instead of ending up on another page. Restored items are checked like new ones.
- Links open only when they are web addresses, also after importing a board file.

## 1.0.0

First public beta.

- Infinite canvas with pen, highlighter, shapes, connectors, sticky notes, text, frames, images, links, comments and emoji reactions.
- Live collaboration over plain Moodle web services (no extra server), with cursors, laser pointer, follow and present modes.
- Voting, timer, private notes with reveal, anonymous mode, hand raise.
- Multiple pages, group boards, version history with restore.
- 14 templates, export to PNG, SVG, PDF and a re-importable board file.
- Privacy API, backup and restore, completion rule (items added), PHPUnit and Behat tests.
