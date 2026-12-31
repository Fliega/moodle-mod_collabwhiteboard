# Listing for the Moodle Marketplace

## Name

Collaboration Whiteboard: shared board for group work

## Short summary

Online whiteboard activity for Moodle 5.0 to 5.3: a class or group works on one board with sticky notes, drawings, mind maps, comments and voting. Runs on your own site, with no account elsewhere and no extra server.

## Description

Ask thirty people for ideas and four will speak. The others agree with the first answer, or were still thinking when it came.

With a board on the wall you would hand out sticky notes. This activity does the same inside a Moodle course. A teacher adds it like a forum or a quiz, everybody opens it in the browser, and the whole class or group writes on the same board. In the activity list it is called Collab Whiteboard.

**Twenty minutes with the question "Why do bridges fall down?"**

Before the lesson you turn on private sticky notes. In the lesson you write the question in the middle and start the timer with five minutes. Everybody writes. Students see their own notes, not those of the others, so nobody can lean on the quickest person in the room. You can already read them.

When the time is up, you reveal the notes. Thirty people with two or three ideas each have filled the board. Now the talking begins: you push similar notes together, put a frame around "material" and another around "wind", and draw an arrow or two.

Then open the voting. Everybody has five votes, or as many as you choose. The two topics with the most votes are where you continue. At the end, save a version or export the page as a PDF.

If you do not want to start with an empty page, there are 14 templates, among them SWOT, Kanban, mind map and pros and cons.

**When names get in the way**

In anonymous mode students appear to each other as animals. You still see who wrote what, and you should tell them so. Decide this before the lesson: once somebody else has added something, the mode stays on until those contributions are deleted. Otherwise a click would show all the names.

**Groups**

Each group can have a board of its own. With separate groups, students cannot open the board of another one.

**A question from the server room**

The board does not hold a permanent connection open. Each browser asks Moodle every 1.5 seconds what is new. You notice this as a short delay, and the server notices it as about 20 requests per second for a board with 30 people. If that is too much, raise the interval to 3 seconds in the settings.

I tried it with 30 people adding 90 notes within about a second, five times, and no note was lost. More people at the very same moment, Safari, and tablets with a pen are still to be tried.

**Better to know beforehand**

- There is no grade. Moodle can mark the activity as done after a certain number of items.
- If two people change the same note at the same moment, one change is lost.
- Course backups contain the board, but not the saved versions.

**Where the notes are kept**

In the database and files of your Moodle, with the name of the author. No fonts or scripts come from other servers, and nothing is sent to one. Export and deletion for a single person cover notes, comments, votes, pictures and also the saved versions.

**From the ZIP to the first board**

It runs on its own, without another plugin or an extra server. Moodle 4.5 is too old for it. After the installation, look at Site administration > Plugins > Activity modules > Collab Whiteboard, where the interval and the largest picture size are set. Then turn editing on in a course and add the activity. Students can draw and export from the start; reading hidden notes and restoring versions is for teachers.

## Pictures

The first picture is the header drawing of the README as a still PNG. The others are screenshots of a running Moodle, in this order:

1. Collab Whiteboard. Around the question why bridges fall down, Jonas, Lena and Aylin have put notes: wind and resonance, too much load, rust, bad inspection with three votes, and a drawing of a cracked bridge.
2. A shared board in Moodle with the question How do we make our campus greener? Twelve sticky notes in three frames, each with the name of its author, coloured dots for the votes, and the named cursors of three people working at the same time.
3. A second page of the same board: the class drew the carbon cycle with shapes, arrows and notes, and circled one note with the pen.
4. A comment thread on the note about solar panels: the teacher asks a question, two learners answer, and there is a field for a reply.
5. The dialog with 14 templates, among them brainstorm, mind map, KWL chart, timeline, SWOT analysis and icebreaker.
6. The version history next to the board, with two saved versions, First ideas and Before the vote, each with a Restore button.

## Tags

online whiteboard, collaboration, brainstorming, sticky notes, mind map, group work, voting, Kanban

## Links

- Source code: https://github.com/Fliega/moodle-mod_collabwhiteboard
- Documentation: https://github.com/Fliega/moodle-mod_collabwhiteboard#readme
- Issue tracker: https://github.com/Fliega/moodle-mod_collabwhiteboard/issues
