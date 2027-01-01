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

namespace mod_collabwhiteboard\backup;

use mod_collabwhiteboard\local\board;
use mod_collabwhiteboard\local\rules;

/**
 * Tests for backup and restore.
 *
 * @package    mod_collabwhiteboard
 * @category   test
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \restore_collabwhiteboard_activity_structure_step
 * @covers     \backup_collabwhiteboard_activity_structure_step
 */
final class restore_test extends \advanced_testcase {
    /**
     * Copies a course.
     *
     * @param \stdClass $course Course to copy.
     * @param bool $groups Whether groups are restored.
     * @return \stdClass The board in the new course.
     */
    private function copy(\stdClass $course, bool $groups): \stdClass {
        global $CFG, $DB, $USER;
        require_once($CFG->dirroot . '/backup/util/includes/backup_includes.php');
        require_once($CFG->dirroot . '/backup/util/includes/restore_includes.php');
        $CFG->backup_file_logger_level = \backup::LOG_NONE;
        $backup = new \backup_controller(
            \backup::TYPE_1COURSE,
            $course->id,
            \backup::FORMAT_MOODLE,
            \backup::INTERACTIVE_NO,
            \backup::MODE_IMPORT,
            $USER->id
        );
        $backup->get_plan()->get_setting('users')->set_status(\backup_setting::NOT_LOCKED);
        $backup->get_plan()->get_setting('users')->set_value(true);
        $backupid = $backup->get_backupid();
        $backup->execute_plan();
        $backup->destroy();

        $newid = \restore_dbops::create_new_course('Copy', 'copy', $course->category);
        $restore = new \restore_controller(
            $backupid,
            $newid,
            \backup::INTERACTIVE_NO,
            \backup::MODE_GENERAL,
            $USER->id,
            \backup::TARGET_NEW_COURSE
        );
        $restore->get_plan()->get_setting('groups')->set_value($groups);
        $this->assertTrue($restore->execute_precheck());
        $restore->execute_plan();
        $restore->destroy();
        return $DB->get_record('collabwhiteboard', ['course' => $newid], '*', MUST_EXIST);
    }

    /**
     * With and without groups.
     *
     * @return array
     */
    public static function groups_provider(): array {
        return ['with groups' => [true, ['shared', 'team']], 'without groups' => [false, ['shared']]];
    }

    /**
     * The items of a group never end up on the page of somebody else.
     *
     * @dataProvider groups_provider
     * @param bool $groups Whether groups are restored.
     * @param string[] $expected Ids of the items that come back.
     */
    public function test_group_pages(bool $groups, array $expected): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        $instance = $this->getDataGenerator()->create_module('collabwhiteboard', ['course' => $course->id]);
        $board = $DB->get_record('collabwhiteboard', ['id' => $instance->id], '*', MUST_EXIST);
        $group = $this->getDataGenerator()->create_group(['courseid' => $course->id]);
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        foreach (['shared' => 0, 'team' => (int) $group->id] as $id => $groupid) {
            $pages = board::get_pages($board, $groupid, time());
            board::sync(
                $board,
                reset($pages),
                (int) $student->id,
                ['draw' => true, 'manage' => false],
                0,
                [['id' => $id, 't' => 'sticky', 'd' => ['x' => 1, 'y' => 1, 'tx' => $id], 'z' => 1, 'v' => 1, 'n' => 1]],
                null,
                [],
                0,
                time()
            );
        }

        $copy = $this->copy($course, $groups);
        $items = $DB->get_records('collabwhiteboard_el', ['boardid' => $copy->id], '', 'elid, pageid');
        $this->assertEqualsCanonicalizing($expected, array_keys($items));
        $shared = $DB->get_record('collabwhiteboard_page', ['id' => $items['shared']->pageid], '*', MUST_EXIST);
        $this->assertEquals(0, $shared->groupid);
        if ($groups) {
            $team = $DB->get_record('collabwhiteboard_page', ['id' => $items['team']->pageid], '*', MUST_EXIST);
            $this->assertTrue(groups_group_exists($team->groupid));
            $this->assertNotEquals($group->id, $team->groupid);
        }
    }

    /**
     * Items are checked like the ones a browser sends, and votes follow their voter.
     */
    public function test_items_are_checked(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        $instance = $this->getDataGenerator()->create_module('collabwhiteboard', ['course' => $course->id]);
        $board = $DB->get_record('collabwhiteboard', ['id' => $instance->id], '*', MUST_EXIST);
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $pages = board::get_pages($board, 0, time());
        $page = reset($pages);
        $row = ['boardid' => $board->id, 'pageid' => $page->id, 'z' => 1, 'userid' => $student->id, 'ver' => 1, 'nonce' => 1,
            'rev' => 1, 'deleted' => 0, 'priv' => 0, 'locked' => 0, 'timecreated' => time(), 'timemodified' => time()];
        $link = ['x' => 1, 'y' => 1, 'tt' => 'Site'];
        $DB->insert_record('collabwhiteboard_el', (object) ($row + ['elid' => 'bad', 'type' => 'link',
            'data' => json_encode($link + ['ur' => 'javascript:void(0)'])]));
        $DB->insert_record('collabwhiteboard_el', (object) ($row + ['elid' => 'good', 'type' => 'link',
            'data' => json_encode($link + ['ur' => 'https://example.org/'])]));
        $DB->insert_record('collabwhiteboard_el', (object) ($row + ['elid' => 'v' . $student->id . '_good', 'type' => 'vote',
            'data' => json_encode(['ta' => 'good'])]));

        $copy = $this->copy($course, true);
        $items = $DB->get_records('collabwhiteboard_el', ['boardid' => $copy->id], '', 'elid, data, userid');
        $this->assertStringNotContainsString('javascript', implode('', array_column($items, 'data')));
        $this->assertStringContainsString('https://example.org/', $items['good']->data);
        $this->assertEquals($student->id, $items['v' . $student->id . '_good']->userid);
    }
    /**
     * A large board comes back in several revisions, so that a browser can load it in parts.
     */
    public function test_large_board_has_several_revisions(): void {
        global $DB, $USER;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        $instance = $this->getDataGenerator()->create_module('collabwhiteboard', ['course' => $course->id]);
        $board = $DB->get_record('collabwhiteboard', ['id' => $instance->id], '*', MUST_EXIST);
        $pages = board::get_pages($board, 0, time());
        $rows = [];
        for ($i = 0; $i < rules::MAX_OPS * 2 + 10; $i++) {
            $rows[] = ['boardid' => $board->id, 'pageid' => reset($pages)->id, 'elid' => "n$i", 'type' => 'sticky', 'z' => $i,
                'data' => json_encode(['x' => $i, 'y' => 1, 'tx' => "p<0.05 & note $i"]), 'userid' => $USER->id, 'ver' => 1,
                'nonce' => 1, 'rev' => 7, 'deleted' => 0, 'priv' => 0, 'locked' => 0, 'timecreated' => 1, 'timemodified' => 1];
        }
        $DB->insert_records('collabwhiteboard_el', $rows);

        $copy = $this->copy($course, true);
        $sql = 'SELECT rev, COUNT(*) AS items FROM {collabwhiteboard_el} WHERE boardid = ? GROUP BY rev ORDER BY rev';
        $this->assertEquals([1 => rules::MAX_OPS, 2 => rules::MAX_OPS, 3 => 10], $DB->get_records_sql_menu($sql, [$copy->id]));
        $this->assertEquals(3, $copy->rev);
        $last = json_decode($DB->get_field('collabwhiteboard_el', 'data', ['boardid' => $copy->id, 'elid' => 'n9']));
        $this->assertSame('p<0.05 & note 9', $last->tx);
    }
}
