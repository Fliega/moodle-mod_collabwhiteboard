<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace mod_collabwhiteboard;

use mod_collabwhiteboard\external\admin_action;
use mod_collabwhiteboard\external\manage_page;
use mod_collabwhiteboard\external\snapshots;
use mod_collabwhiteboard\external\sync;
use mod_collabwhiteboard\external\upload_media;
use mod_collabwhiteboard\local\board;
use mod_collabwhiteboard\local\client;
use mod_collabwhiteboard\local\rules;

/**
 * Tests for what people may see of and do to the work of others.
 *
 * @package    mod_collabwhiteboard
 * @category   test
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \mod_collabwhiteboard\local\board
 * @covers     \mod_collabwhiteboard\local\client
 * @covers     \mod_collabwhiteboard\external\admin_action
 * @covers     \mod_collabwhiteboard\external\manage_page
 * @covers     \mod_collabwhiteboard\external\snapshots
 * @covers     \mod_collabwhiteboard\external\sync
 * @covers     \mod_collabwhiteboard\external\upload_media
 * @covers     \mod_collabwhiteboard\task\repair_completion
 * @covers     ::collabwhiteboard_reset_userdata
 * @covers     ::collabwhiteboard_update_instance
 */
final class access_test extends \advanced_testcase {
    /** @var string A picture of one pixel. */
    private const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    /** @var array Capabilities of a learner. */
    private const LEARNER = ['draw' => true, 'manage' => false];
    /** @var array Capabilities of a teacher. */
    private const TEACHER = ['draw' => true, 'manage' => true];

    /** @var \stdClass Course. */
    private $course;
    /** @var \stdClass Board record. */
    private $board;
    /** @var \stdClass First page. */
    private $page;
    /** @var \context_module Context. */
    private $context;
    /** @var \stdClass Teacher. */
    private $teacher;
    /** @var \stdClass Student. */
    private $student;
    /** @var \stdClass Another student. */
    private $other;

    /**
     * Creates a course with a board, a teacher and two students.
     */
    protected function setUp(): void {
        global $CFG;
        parent::setUp();
        require_once($CFG->dirroot . '/mod/collabwhiteboard/lib.php');
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $this->course = $generator->create_course();
        $this->teacher = $generator->create_and_enrol($this->course, 'editingteacher');
        $this->student = $generator->create_and_enrol($this->course, 'student');
        $this->other = $generator->create_and_enrol($this->course, 'student');
        $this->make_board([]);
    }

    /**
     * Creates the board the test works with.
     *
     * @param array $settings Settings that differ from the default.
     */
    private function make_board(array $settings): void {
        global $DB;
        $instance = $this->getDataGenerator()->create_module('collabwhiteboard', ['course' => $this->course->id] + $settings);
        // A new board always starts with voting closed.
        $DB->set_field('collabwhiteboard', 'votingopen', $settings['votingopen'] ?? 0, ['id' => $instance->id]);
        $this->board = $DB->get_record('collabwhiteboard', ['id' => $instance->id], '*', MUST_EXIST);
        $this->context = \context_module::instance($instance->cmid);
        $pages = board::get_pages($this->board, 0, time());
        $this->page = reset($pages);
    }

    /**
     * An operation as a browser sends it.
     *
     * @param string $id Element id.
     * @param string $type Type.
     * @param array $data Data.
     * @param array $more Other fields.
     * @return array
     */
    private function op(
        string $id,
        string $type = 'sticky',
        array $data = ['x' => 1, 'y' => 1, 'tx' => 'Text'],
        array $more = []
    ): array {
        return $more + ['id' => $id, 't' => $type, 'd' => $data, 'z' => 1, 'v' => 1, 'n' => 1];
    }

    /**
     * Runs one sync call.
     *
     * @param \stdClass $user The user.
     * @param array $ops Operations.
     * @param array $caps Capabilities.
     * @param array $events Events.
     * @param \stdClass|null $page Page, the first one by default.
     * @return array The result as the browser gets it.
     */
    private function sync(
        \stdClass $user,
        array $ops = [],
        array $caps = self::LEARNER,
        array $events = [],
        ?\stdClass $page = null
    ): array {
        $result = board::sync(
            $this->board,
            $page ?? $this->page,
            (int) $user->id,
            $caps,
            0,
            $ops,
            ['x' => 1, 'y' => 1],
            $events,
            0,
            time()
        );
        return json_decode(json_encode($result), true);
    }

    /**
     * People and summons of one group do not reach the boards of other groups.
     */
    public function test_presence_stays_in_group(): void {
        $this->make_board(['groupmode' => SEPARATEGROUPS]);
        $pages = [];
        foreach (['a', 'b'] as $name) {
            $group = $this->getDataGenerator()->create_group(['courseid' => $this->course->id]);
            $list = board::get_pages($this->board, (int) $group->id, time());
            $pages[$name] = reset($list);
        }
        $second = board::add_page($this->board, (int) $pages['a']->groupid, 'Second', time());
        $mate = $this->getDataGenerator()->create_and_enrol($this->course, 'student');
        $this->sync($this->student, [], self::LEARNER, [], $pages['a']);
        $summon = [['t' => 'summon', 'd' => ['view' => ['x' => 1, 'y' => 1, 'z' => 1]]]];
        $this->sync($this->teacher, [], self::TEACHER, $summon, $pages['a']);

        $outsider = $this->sync($this->other, [], self::LEARNER, [], $pages['b']);
        $this->assertSame([], $outsider['pres']);
        $this->assertSame([], $outsider['ev']);
        $this->assertEquals([$this->other->id], array_keys($outsider['users']));

        $member = $this->sync($mate, [], self::LEARNER, [], $second);
        $this->assertEqualsCanonicalizing([$this->student->id, $this->teacher->id], array_keys($member['pres']));
        $this->assertSame(['summon'], array_column($member['ev'], 't'));
    }

    /**
     * On an anonymous board a learner gets no id that leads to another account. Teachers do.
     */
    public function test_anonymous_board_hides_ids(): void {
        $this->make_board(['anonymous' => 1, 'votingopen' => 1]);
        $ops = [$this->op('note1'), $this->op('v' . $this->student->id . '_note1', 'vote', ['ta' => 'note1'])];
        $react = [['t' => 'react', 'd' => ['ch' => '+', 'x' => 1, 'y' => 1]]];
        $own = $this->sync($this->student, $ops, self::LEARNER, $react);
        $this->assertSame([], $own['rej']);

        $seen = $this->sync($this->other);
        $this->assertCount(2, $seen['els']);
        $alias = $seen['els'][0]['u'];
        $this->assertGreaterThan(2 ** 48 - 1, $alias);
        $this->assertSame($own['me'], $alias);
        $this->assertNotSame($seen['me'], $alias);
        $this->assertEquals([$alias, $alias], array_column($seen['els'], 'u'));
        $this->assertContains('v' . $alias . '_note1', array_column($seen['els'], 'id'));
        $this->assertNotContains('v' . $this->student->id . '_note1', array_column($seen['els'], 'id'));
        $this->assertEquals([$alias], array_keys($seen['pres']));
        $this->assertEquals([$alias], array_column($seen['ev'], 'u'));
        $this->assertEqualsCanonicalizing([$alias, $seen['me']], array_keys($seen['users']));

        $real = $this->sync($this->teacher, [], self::TEACHER);
        $this->assertEquals([$this->student->id, $this->student->id], array_column($real['els'], 'u'));
        $this->assertContains('v' . $this->student->id . '_note1', array_column($real['els'], 'id'));
    }

    /**
     * A learner keeps working with their own votes under the id they got.
     */
    public function test_anonymous_board_own_vote(): void {
        global $DB;
        $this->make_board(['anonymous' => 1, 'votingopen' => 1]);
        $me = $this->sync($this->student, [$this->op('note1')])['me'];
        $vote = $this->op('v' . $me . '_note1', 'vote', ['ta' => 'note1']);
        $stored = 'v' . $this->student->id . '_note1';
        $this->assertSame([], $this->sync($this->student, [$vote])['rej']);
        $this->assertTrue($DB->record_exists('collabwhiteboard_el', ['elid' => $stored, 'deleted' => 0]));
        $this->assertSame([], $this->sync($this->student, [['x' => 1, 'v' => 2] + $vote])['rej']);
        $this->assertTrue($DB->record_exists('collabwhiteboard_el', ['elid' => $stored, 'deleted' => 1]));

        $refused = $this->sync($this->other, [$vote]);
        $this->assertSame([['id' => 'v' . $me . '_note1', 'why' => 'invalid']], $refused['rej']);

        $this->setUser($this->student);
        $access = \mod_collabwhiteboard\local\access::for_board((int) $this->board->id);
        $this->assertSame($me, client::config($access, 0, time())['me']['id']);
    }

    /**
     * The list of versions does not name the people behind the aliases either.
     */
    public function test_anonymous_versions(): void {
        $this->make_board(['anonymous' => 1]);
        board::create_snapshot($this->board, $this->page, (int) $this->teacher->id, 'One', false, time());
        $this->setUser($this->student);
        $list = json_decode(snapshots::execute((int) $this->board->id, (int) $this->page->id, 'list')['list'], true);
        $this->assertCount(1, $list);
        $this->assertNotEquals($this->teacher->id, $list[0]['userid']);
        $this->assertStringNotContainsString(fullname($this->teacher), $list[0]['by']);
    }

    /**
     * Saves the settings of the activity as the form does.
     *
     * @param int $anonymous Anonymous mode.
     */
    private function save_form(int $anonymous): void {
        collabwhiteboard_update_instance((object) ['instance' => $this->board->id, 'name' => 'Board', 'anonymous' => $anonymous]);
    }

    /**
     * Anonymous mode stays on as soon as others have added something, in the board and in the activity settings.
     */
    public function test_anonymous_stays_on(): void {
        global $DB;
        $mode = fn(): int => (int) $DB->get_field('collabwhiteboard', 'anonymous', ['id' => $this->board->id]);
        $switch = function (int $value): array {
            $json = json_encode(['anonymous' => $value, 'votingopen' => 1]);
            $answer = admin_action::execute((int) $this->board->id, 0, 'settings', $json);
            return json_decode($answer['set'], true);
        };
        $this->make_board(['anonymous' => 1]);
        $this->setUser($this->teacher);
        $this->sync($this->teacher, [$this->op('mine')], self::TEACHER);
        $this->assertSame(0, $switch(0)['an']);
        $this->assertSame(1, $switch(1)['an']);
        $this->save_form(0);
        $this->assertSame(0, $mode());
        $this->save_form(1);
        $this->assertSame(1, $mode());

        $this->board = $DB->get_record('collabwhiteboard', ['id' => $this->board->id], '*', MUST_EXIST);
        $this->sync($this->student, [$this->op('theirs')]);
        $set = $switch(0);
        $this->assertSame([1, 1, 1], [$set['an'], $set['af'], $set['vo']]);
        $this->save_form(0);
        $this->assertSame(1, $mode());
        // Learners do not get to know why, and see no name.
        $answer = $this->sync($this->other);
        $this->assertSame([1, 0], [$answer['set']['an'], $answer['set']['af']]);
        $this->assertStringNotContainsString(fullname($this->student), json_encode($answer));
    }

    /**
     * Without contributions of others the mode can be switched off, and a version does not bring the names back.
     */
    public function test_anonymous_after_clearing(): void {
        global $DB;
        $this->make_board(['anonymous' => 1, 'votingopen' => 1]);
        $this->setUser($this->teacher);
        $id = (int) $this->student->id;
        $this->sync($this->teacher, [$this->op('mine')], self::TEACHER);
        $this->sync($this->student, [$this->op('theirs')]);
        $this->sync($this->student, [$this->op('v' . $id . '_mine', 'vote', ['ta' => 'mine'])]);
        board::clear_page($this->board, $this->page, (int) $this->teacher->id, time());
        $this->assertSame(0, board::settings_payload($this->board, (int) $this->teacher->id)['af']);
        $this->board = board::update_settings($this->board, ['anonymous' => 0], time());
        $this->assertEquals(0, $this->board->anonymous);

        $version = $DB->get_record('collabwhiteboard_snap', ['boardid' => $this->board->id], '*', MUST_EXIST);
        board::restore_snapshot($this->board, $this->page, $version, (int) $this->teacher->id, time());
        $answer = $this->sync($this->other);
        $this->assertCount(3, $answer['els']);
        $authors = array_column($answer['els'], 'u', 'id');
        $this->assertSame([(int) $this->teacher->id, 0], [$authors['mine'], $authors['theirs']]);
        // The list of people online may name the learner, no item does.
        $this->assertNotContains($id, $authors);
        $this->assertStringNotContainsString('v' . $id . '_', json_encode($answer));
    }

    /**
     * A course reset frees the switch too.
     */
    public function test_anonymous_after_reset(): void {
        global $DB;
        $this->make_board(['anonymous' => 1]);
        $this->setUser($this->teacher);
        $this->sync($this->student, [$this->op('theirs')]);
        collabwhiteboard_reset_userdata((object) ['courseid' => $this->course->id, 'reset_collabwhiteboard' => 1]);
        $this->save_form(0);
        $this->assertEquals(0, $DB->get_field('collabwhiteboard', 'anonymous', ['id' => $this->board->id]));
    }

    /**
     * Votes count only while voting is open and within the budget.
     */
    public function test_votes_are_checked(): void {
        global $DB;
        $id = (int) $this->student->id;
        $vote = fn(string $target): array => $this->op('v' . $id . '_' . $target, 'vote', ['ta' => $target]);
        $this->sync($this->student, [$this->op('a'), $this->op('b'), $this->op('c')]);
        $this->assertSame([['id' => 'v' . $id . '_a', 'why' => 'vote']], $this->sync($this->student, [$vote('a')])['rej']);

        $DB->update_record('collabwhiteboard', (object) ['id' => $this->board->id, 'votingopen' => 1, 'maxvotes' => 2]);
        $result = $this->sync($this->student, [$vote('a'), $vote('b'), $vote('c')]);
        $this->assertSame([['id' => 'v' . $id . '_c', 'why' => 'vote']], $result['rej']);
        $this->assertSame([], $this->sync($this->student, [['x' => 1, 'v' => 2] + $vote('a'), $vote('c')])['rej']);
        $this->assertEquals(2, $DB->count_records('collabwhiteboard_el', ['type' => 'vote', 'deleted' => 0]));

        $DB->set_field('collabwhiteboard', 'votingopen', 0, ['id' => $this->board->id]);
        $this->assertCount(1, $this->sync($this->student, [['x' => 1, 'v' => 2] + $vote('b')])['rej']);
    }

    /**
     * Nobody can make an item that others cannot change any more.
     */
    public function test_high_version_does_not_block_others(): void {
        global $DB;
        $top = ['v' => rules::MAX_VERSION, 'n' => rules::MAX_VERSION];
        $this->sync($this->student, [$this->op('a', 'rect', ['x' => 1, 'y' => 1], $top)]);
        $version = (int) $DB->get_field('collabwhiteboard_el', 'ver', ['elid' => 'a']);
        $this->assertSame([], $this->sync($this->other, [$this->op(
            'a',
            'rect',
            ['x' => 2, 'y' => 1],
            ['v' => $version + 1]
        )])['rej']);

        // An item stored before the limit existed.
        $DB->execute(
            'UPDATE {collabwhiteboard_el} SET ver = :v, nonce = :n WHERE elid = :e',
            ['v' => rules::MAX_VERSION, 'n' => rules::MAX_VERSION, 'e' => 'a']
        );
        $delete = $this->op('a', 'rect', [], ['x' => 1, 'v' => rules::MAX_VERSION + 1]);
        $this->assertSame([], $this->sync($this->teacher, [$delete], self::TEACHER)['rej']);
        $this->assertEquals(1, $DB->get_field('collabwhiteboard_el', 'deleted', ['elid' => 'a']));
    }

    /**
     * Pages a learner may not delete.
     *
     * @return array
     */
    public static function protected_page_provider(): array {
        return [
            'item of somebody else' => [[], true],
            'own item locked by a teacher' => [['locked' => 1], false],
            'private note' => [['priv' => 1], false],
        ];
    }

    /**
     * A learner cannot delete a page with items of others, locked items or private notes. A teacher can.
     *
     * @dataProvider protected_page_provider
     * @param array $fields Fields to set on the item.
     * @param bool $foreign Whether the item belongs to somebody else.
     */
    public function test_delete_protected_page(array $fields, bool $foreign): void {
        global $DB;
        $page = board::add_page($this->board, 0, 'Two', time());
        $this->sync($foreign ? $this->other : $this->student, [$this->op('a')], self::LEARNER, [], $page);
        foreach ($fields as $field => $value) {
            $DB->set_field('collabwhiteboard_el', $field, $value, ['elid' => 'a']);
        }
        $this->setUser($this->student);
        try {
            manage_page::execute((int) $this->board->id, 0, 'delete', (int) $page->id);
            $this->fail('The page was deleted.');
        } catch (\moodle_exception $e) {
            $this->assertSame('pagehasothers', $e->errorcode);
        }
        $this->assertTrue($DB->record_exists('collabwhiteboard_page', ['id' => $page->id]));

        $this->setUser($this->teacher);
        manage_page::execute((int) $this->board->id, 0, 'delete', (int) $page->id);
        $this->assertFalse($DB->record_exists('collabwhiteboard_page', ['id' => $page->id]));
    }

    /**
     * A page a teacher cleared or saved keeps its history, own pages can go.
     */
    public function test_delete_own_page(): void {
        global $DB;
        $page = board::add_page($this->board, 0, 'Two', time());
        $this->sync($this->student, [$this->op('a')], self::LEARNER, [], $page);
        $saved = board::create_snapshot($this->board, $page, (int) $this->teacher->id, 'Saved', false, time());
        board::create_snapshot($this->board, $page, 0, 'Automatic', true, time());
        $this->setUser($this->student);
        try {
            manage_page::execute((int) $this->board->id, 0, 'delete', (int) $page->id);
            $this->fail('The page was deleted.');
        } catch (\moodle_exception $e) {
            $this->assertSame('pagehasothers', $e->errorcode);
        }
        $DB->delete_records('collabwhiteboard_snap', ['id' => $saved]);
        manage_page::execute((int) $this->board->id, 0, 'delete', (int) $page->id);
        $this->assertFalse($DB->record_exists('collabwhiteboard_page', ['id' => $page->id]));
    }

    /**
     * Only teachers save versions, so nobody else can push out the ones they saved.
     */
    public function test_save_version_needs_manage(): void {
        global $DB;
        $this->setUser($this->teacher);
        snapshots::execute((int) $this->board->id, (int) $this->page->id, 'save', 0, 'Mine');
        $this->assertEquals(1, $DB->count_records('collabwhiteboard_snap'));
        $this->setUser($this->student);
        $this->expectException(\required_capability_exception::class);
        snapshots::execute((int) $this->board->id, (int) $this->page->id, 'save', 0, 'Theirs');
    }

    /**
     * Somebody who has added enough items is marked as complete, at once and for work done before the update.
     */
    public function test_enough_items_complete_the_activity(): void {
        global $DB;
        $DB->set_field('course', 'enablecompletion', 1, ['id' => $this->course->id]);
        $this->make_board([
            'completion' => COMPLETION_TRACKING_AUTOMATIC,
            'completionelementsenabled' => 1,
            'completionelements' => 2,
        ]);
        $cm = get_coursemodule_from_instance('collabwhiteboard', $this->board->id);
        $state = fn(\stdClass $user): int => (int) $DB->get_field(
            'course_modules_completion',
            'completionstate',
            ['coursemoduleid' => $cm->id, 'userid' => $user->id]
        );
        $send = function (string $id): void {
            sync::execute((int) $this->board->id, (int) $this->page->id, 0, json_encode([$this->op($id)]));
        };
        $this->setUser($this->student);
        $send('one');
        $this->assertSame(COMPLETION_INCOMPLETE, $state($this->student));
        $send('two');
        $this->assertSame(COMPLETION_COMPLETE, $state($this->student));

        // Stored without the service, as before version 1.0.3.
        $this->sync($this->other, [$this->op('three'), $this->op('four')]);
        $this->assertSame(COMPLETION_INCOMPLETE, $state($this->other));
        (new \mod_collabwhiteboard\task\repair_completion())->execute();
        $this->assertSame(COMPLETION_COMPLETE, $state($this->other));
        $this->assertSame(COMPLETION_INCOMPLETE, $state($this->teacher));
    }

    /**
     * Names are plain text, also with a "less than" sign.
     */
    public function test_names_keep_their_characters(): void {
        $this->setUser($this->teacher);
        $boardid = (int) $this->board->id;
        $added = manage_page::execute($boardid, 0, 'add', 0, 'n<30 & p<0.05');
        manage_page::execute($boardid, 0, 'rename', (int) $this->page->id, "<b>One</b>\ntwo");
        $pages = json_decode(manage_page::execute($boardid, 0, 'right', (int) $added['newid'])['pages'], true);
        $this->assertSame(['<b>One</b> two', 'n<30 & p<0.05'], array_column($pages, 'title'));
        $versions = snapshots::execute($boardid, (int) $this->page->id, 'save', 0, 'Before n<30');
        $this->assertSame('Before n<30', json_decode($versions['list'], true)[0]['name']);
    }

    /**
     * There is a limit on the number of pictures per learner.
     */
    public function test_picture_limit(): void {
        $this->setUser($this->student);
        $file = upload_media::execute((int) $this->board->id, self::PIXEL)['file'];
        $this->assertStringEndsWith('.png', $file);
        for ($i = 1; $i < board::MAX_PICTURES; $i++) {
            $this->make_picture($this->student, 'p' . $i . '.png');
        }
        try {
            upload_media::execute((int) $this->board->id, self::PIXEL);
            $this->fail('The picture was stored.');
        } catch (\moodle_exception $e) {
            $this->assertSame('toomanypictures', $e->errorcode);
        }
        $this->setUser($this->other);
        $this->assertNotEmpty(upload_media::execute((int) $this->board->id, self::PIXEL)['file']);
    }

    /**
     * Stores a picture on the board.
     *
     * @param \stdClass $user Owner.
     * @param string $name File name.
     * @param int $time Time of the upload, now by default.
     */
    private function make_picture(\stdClass $user, string $name, int $time = 0): void {
        get_file_storage()->create_file_from_string([
            'contextid' => $this->context->id, 'component' => 'mod_collabwhiteboard', 'filearea' => 'media',
            'itemid' => $this->board->id, 'filepath' => '/', 'filename' => $name, 'userid' => $user->id,
            'timecreated' => $time ?: time(), 'timemodified' => $time ?: time(),
        ], $name);
    }

    /**
     * Names of the pictures on the board.
     *
     * @return string[]
     */
    private function pictures(): array {
        $files = get_file_storage()->get_area_files($this->context->id, 'mod_collabwhiteboard', 'media', false, 'id', false);
        return array_values(array_map(static fn(\stored_file $file): string => $file->get_filename(), $files));
    }

    /**
     * Pictures that are used nowhere go away, the others stay.
     */
    public function test_cleanup_pictures(): void {
        global $DB;
        $old = time() - 3 * DAYSECS;
        foreach (['used.png', 'saved.png', 'unused.png'] as $name) {
            $this->make_picture($this->student, $name, $old);
        }
        $this->make_picture($this->student, 'new.png');
        $this->sync($this->student, [$this->op('b', 'image', ['x' => 1, 'y' => 1, 'fi' => 'saved.png'])]);
        board::create_snapshot($this->board, $this->page, (int) $this->teacher->id, 'One', false, time());
        $this->sync($this->student, [$this->op('b', 'image', [], ['x' => 1, 'v' => 2]),
            $this->op('a', 'image', ['x' => 1, 'y' => 1, 'fi' => 'used.png'])]);

        $this->assertSame(0, board::cleanup_pictures(time()));
        $DB->set_field('collabwhiteboard', 'timemodified', $old, ['id' => $this->board->id]);
        $this->assertSame(1, board::cleanup_pictures(time()));
        $this->assertEqualsCanonicalizing(['used.png', 'saved.png', 'new.png'], $this->pictures());
    }

    /**
     * A course reset removes the pictures together with the items.
     */
    public function test_reset_removes_pictures(): void {
        $this->make_picture($this->student, 'a.png');
        collabwhiteboard_reset_userdata((object) ['courseid' => $this->course->id, 'reset_collabwhiteboard' => 1]);
        $this->assertSame([], $this->pictures());
    }
}
