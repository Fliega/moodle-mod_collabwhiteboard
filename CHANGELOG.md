# Changelog

## 1.0.2

- A new board gets one first page, also when a whole class opens it at the same moment.
- Copying a page or restoring a version onto a full board is refused with a message. Before, the items that did not fit were
  missing without a notice.
- Text such as "a < b" is no longer cut, and names with characters such as `&` are shown correctly.
- Versions saved before a restore carry the name of the restored version.
- Layout: the page tabs stay between the board name and the tools at every width. With several pages, they lay under the tools
  on many laptops, and the button for a new page was hidden.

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
