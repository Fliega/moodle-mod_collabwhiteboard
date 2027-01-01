# Changelog

## 1.1.2

- Every template and stylesheet names its copyright holder and licence, as Moodle asks for. Nothing changes in use.

## 1.1.1

Login and network

- When the login ends, the board stays open with everything on it and says so. Before, the login page opened within two seconds and
  took the sentence somebody was writing with it. After a new login in another tab the board goes on by itself. It sends nothing if
  a different person has logged in, and nothing while its tab is hidden, which could have ended the new login at once.
- During an outage a board with unsent changes asks less and less often. Before, each browser asked every second or two. It tries
  at once when the network is back.
- The reason why a change was refused is shown: full board, locked, view only, no votes left. Before, the item just disappeared.
- When dialogs, pages, pictures or versions cannot reach the server, a plain sentence is shown instead of a technical one.

Working together

- When somebody deletes the page on which you work, the board says so and opens another page. Before, it stopped with an error.
- When somebody deletes the note in which you are writing, your text moves into a new note. A reply to a comment stays too, also
  while others add replies.
- Following a person no longer interrupts what you are writing or drawing.
- Votes on deleted items are free again.
- A picture stays on the page on which it was placed, also when you open another page during the upload.
- A course reset or the deletion of personal data reaches boards that are still open. Before, they kept the deleted items and could
  miss new ones.

Groups

- Groups that are only for messages have no board, and members of such a group do not see each other's work through it.
- Pages can only be added for groups of the activity, not for any number a browser sends.
- With visible groups, the board of another group is shown without tools and without reactions of visitors. Before, tools were
  offered and every change was refused.

Writing and drawing

- A note at the edge moves into view when you write in it. Before, the browser could scroll the toolbars and messages out of the
  board.
- A connector ended with Escape or a second finger leaves nothing behind, and undo still works after changing the page in the middle
  of a stroke.
- Half of an emoji in one text no longer stops all changes of that browser.
- Two quick clicks add one page and save one version.
- A copied item is offered only to the same person, not to the next one at a shared computer.
- "1 item", "1 reply" and "1 note" instead of "1 items".

Running it

- Restored boards with more than 1500 items, and boards with many long strokes, are loaded completely.
- The number of items for completion is kept when other settings are saved while the rule is locked, and the rule can be set in
  *Default activity completion* of a course.
- After a break of cron, automatic versions are also made for the hours in between.

## 1.1.0

2026-12-27

First stable version.

- Firefox: the course index opens on phones and in narrow windows. The board took the keyboard focus back at once, and Moodle then closed
  the index again. In all browsers, a click beside the board now leaves the focus there, so that the arrow keys scroll the page.
- The browser tests also run in Firefox.

## 1.0.3

2026-12-26

- The completion rule "items added" works. Until now nobody was ever marked as done, although the condition itself was shown as
  met. Learners who had already added enough are marked by a task that runs once after the update. Whoever is marked stays
  marked when items are removed later.
- Changes no longer get lost when somebody opens another page while the network is down or while more than 300 changes wait. The
  board sends everything first, or stays on the page and says why.
- Many long strokes at once, for example after an import or some time offline, are sent in several parts. Before, the server
  refused them again and again, and the board stayed offline.
- A stroke with more than 4000 points is continued as a second one. Before, it was stored without its points and was gone after
  loading the page again.
- A request that gets no answer is given up after 30 seconds and repeated. Before, the board stopped sending without a sign.
- Names of pages and versions may contain "p<0.05" or "n<30". Before, such a name was refused.
- When saving, restoring or deleting a version is refused, the reason is shown.
- The board no longer covers the links *Previous* and *Next* of Moodle 5.3 at the foot of the page.
- On phones, the tools of the board no longer cover the button that opens the course index.
- Anonymous mode stays on as soon as others have added something. Before, a teacher could switch it off, and the whole class saw
  the real names on the old notes. The board settings and the activity settings say why. Deleting all contributions of others or
  a course reset frees the switch. Their items in older versions then come back without an author.
- Dark mode of the site and the dark board background: texts and buttons in all dialogs, menus and panels are readable, for example
  *Reveal private notes*, explanations and selected tools. In light mode the name of the open page, *Delete*, the number of
  comments and the initials of people have more contrast.
- With the course index and a side panel open, the page tabs can be clicked again. Before, the tools at the top right lay over them,
  at 1366 pixels for example. The tools now stay in their corner above the panel, a long board name becomes shorter, and with many
  people online the row shows fewer faces. The reactions no longer cover the zoom
  buttons, and on phones an open panel leaves the zoom buttons free.
- The names beside the pointers of others, the names on notes and the numbers on comments have more contrast.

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
