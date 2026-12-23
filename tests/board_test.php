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

use mod_collabwhiteboard\local\board;
use mod_collabwhiteboard\local\rules;

/**
 * Tests for the board storage and sync logic.
 *
 * @package    mod_collabwhiteboard
 * @category   test
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \mod_collabwhiteboard\local\board
 */
final class board_test extends \advanced_testcase {
    /** @var \stdClass Board record. */
    private $board;
    /** @var \stdClass First page. */
    private $page;
    /** @var \stdClass Teacher. */
    private $teacher;
    /** @var \stdClass Student. */
    private $student;

    /**
     * Creates a course, a board and two users.
     */
    protected function setUp(): void {
        global $DB;
        parent::setUp();
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course();
        $instance = $this->getDataGenerator()->create_module('collabwhiteboard', ['course' => $course->id]);
        $this->board = $DB->get_record('collabwhiteboard', ['id' => $instance->id], '*', MUST_EXIST);
        $pages = board::get_pages($this->board, 0, time());
        $this->page = reset($pages);
        $this->teacher = $this->getDataGenerator()->create_user();
        $this->student = $this->getDataGenerator()->create_user();
    }

    /**
     * Builds a clean operation.
     *
     * @param string $id Element id.
     * @param string $type Type.
     * @param int $ver Version.
     * @param int $nonce Nonce.
     * @param int $userid Sender.
     * @return array
     */
    private function op(string $id, string $type, int $ver, int $nonce, int $userid): array {
        return rules::clean_op(
            ['id' => $id, 't' => $type, 'd' => ['x' => 1, 'y' => 2], 'z' => 1, 'v' => $ver, 'n' => $nonce],
            $userid
        );
    }

    /**
     * One batch gets one revision.
     */
    public function test_revision_per_batch(): void {
        global $DB;
        $caps = ['draw' => true, 'manage' => false];
        $ops = [$this->op('a', 'rect', 1, 1, $this->student->id), $this->op('b', 'rect', 1, 1, $this->student->id)];
        $result = board::apply_ops($this->board, $this->page, $this->student->id, $caps, $ops, time());
        $this->assertSame(2, $result['applied']);
        $this->assertEquals(1, $DB->get_field('collabwhiteboard', 'rev', ['id' => $this->board->id]));
    }

    /**
     * Stale updates are rejected, newer ones win.
     */
    public function test_conflicts(): void {
        $caps = ['draw' => true, 'manage' => false];
        board::apply_ops($this->board, $this->page, $this->student->id, $caps, [$this->op(
            'a',
            'rect',
            2,
            5,
            $this->student->id
        )], time());
        $stale = board::apply_ops(
            $this->board,
            $this->page,
            $this->teacher->id,
            $caps,
            [$this->op('a', 'rect', 1, 9, $this->teacher->id)],
            time()
        );
        $this->assertSame('stale', $stale['rejected'][0]['why']);
        $newer = board::apply_ops(
            $this->board,
            $this->page,
            $this->teacher->id,
            $caps,
            [$this->op('a', 'rect', 3, 1, $this->teacher->id)],
            time()
        );
        $this->assertSame(1, $newer['applied']);
    }

    /**
     * Private notes stay with their author until a teacher reveals them.
     */
    public function test_private_notes(): void {
        global $DB;
        $DB->set_field('collabwhiteboard', 'privatenotes', 1, ['id' => $this->board->id]);
        $this->board->privatenotes = 1;
        $caps = ['draw' => true, 'manage' => false];
        board::apply_ops($this->board, $this->page, $this->student->id, $caps, [$this->op(
            's',
            'sticky',
            1,
            1,
            $this->student->id
        )], time());
        $other = $this->getDataGenerator()->create_user();
        $rev = (int) $DB->get_field('collabwhiteboard', 'rev', ['id' => $this->board->id]);
        $this->assertCount(0, board::changes($this->page, $other->id, false, 0, $rev)['rows']);
        $this->assertCount(1, board::changes($this->page, $this->student->id, false, 0, $rev)['rows']);
        $this->assertCount(1, board::changes($this->page, $this->teacher->id, true, 0, $rev)['rows']);
        $this->assertSame(1, board::reveal($this->board, $this->page, time()));
        $rev = (int) $DB->get_field('collabwhiteboard', 'rev', ['id' => $this->board->id]);
        $this->assertCount(1, board::changes($this->page, $other->id, false, 0, $rev)['rows']);
    }

    /**
     * Large boards are delivered in pages without losing anything.
     */
    public function test_paging(): void {
        $caps = ['draw' => true, 'manage' => true];
        $total = board::PAGE_LIMIT + 200;
        $all = [];
        for ($i = 0; $i < $total; $i++) {
            $all[] = $this->op('m' . $i, 'rect', 1, 1, $this->teacher->id);
        }
        foreach (array_chunk($all, 300) as $chunk) {
            board::apply_ops($this->board, $this->page, $this->teacher->id, $caps, $chunk, time());
        }
        $max = (int) $GLOBALS['DB']->get_field('collabwhiteboard', 'rev', ['id' => $this->board->id]);
        $seen = [];
        $since = 0;
        for ($guard = 0; $guard < 10; $guard++) {
            $changes = board::changes($this->page, $this->student->id, false, $since, $max);
            foreach ($changes['rows'] as $row) {
                $seen[$row->elid] = true;
            }
            if (!$changes['more']) {
                break;
            }
            $since = $changes['next'];
        }
        $this->assertCount($total, $seen);
    }

    /**
     * Snapshots can be restored after a clear.
     */
    public function test_snapshot_restore(): void {
        global $DB;
        $caps = ['draw' => true, 'manage' => true];
        board::apply_ops(
            $this->board,
            $this->page,
            $this->teacher->id,
            $caps,
            [$this->op('a', 'rect', 1, 1, $this->teacher->id), $this->op('b', 'text', 1, 1, $this->teacher->id)],
            time()
        );
        $id = board::create_snapshot($this->board, $this->page, $this->teacher->id, 'Before', false, time());
        board::clear_page($this->board, $this->page, $this->teacher->id, time() + 1);
        $this->assertEquals(0, $DB->count_records('collabwhiteboard_el', ['pageid' => $this->page->id, 'deleted' => 0]));
        board::restore_snapshot(
            $this->board,
            $this->page,
            $DB->get_record('collabwhiteboard_snap', ['id' => $id], '*', MUST_EXIST),
            $this->teacher->id,
            time() + 2
        );
        $this->assertEquals(2, $DB->count_records('collabwhiteboard_el', ['pageid' => $this->page->id, 'deleted' => 0]));
    }

    /**
     * Settings only accept known values.
     */
    public function test_settings(): void {
        $updated = board::update_settings(
            $this->board,
            ['locked' => 1, 'editmode' => '2', 'maxvotes' => '999', 'evil' => 1],
            time()
        );
        $this->assertEquals(1, $updated->locked);
        $this->assertEquals(2, $updated->editmode);
        $this->assertEquals(50, $updated->maxvotes);
    }

    /**
     * Anonymous boards show learners an alias, teachers the real name.
     */
    public function test_anonymous(): void {
        $this->board->anonymous = 1;
        $labels = board::user_labels($this->board, [$this->student->id], false);
        $this->assertCount(1, $labels);
        $this->assertArrayNotHasKey($this->student->id, $labels);
        $this->assertStringNotContainsString($this->student->firstname, reset($labels)['n']);
        $real = board::user_labels($this->board, [$this->student->id], true);
        $this->assertStringContainsString($this->student->firstname, $real[$this->student->id]['n']);
    }
}
