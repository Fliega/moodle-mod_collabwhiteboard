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

namespace mod_collabwhiteboard\privacy;

use core_privacy\local\metadata\collection;
use core_privacy\local\request\approved_contextlist;
use core_privacy\tests\provider_testcase;
use mod_collabwhiteboard\local\board;
use mod_collabwhiteboard\local\rules;

/**
 * Privacy provider tests.
 *
 * @package    mod_collabwhiteboard
 * @category   test
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \mod_collabwhiteboard\privacy\provider
 */
final class provider_test extends provider_testcase {
    /**
     * Metadata lists the tables.
     */
    public function test_metadata(): void {
        $items = provider::get_metadata(new collection('mod_collabwhiteboard'))->get_collection();
        $this->assertNotEmpty($items);
    }

    /**
     * A user's contributions are found, exported and removed.
     */
    public function test_export_and_delete(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course();
        $instance = $this->getDataGenerator()->create_module('collabwhiteboard', ['course' => $course->id]);
        $user = $this->getDataGenerator()->create_user();
        $board = $DB->get_record('collabwhiteboard', ['id' => $instance->id], '*', MUST_EXIST);
        $pages = board::get_pages($board, 0, time());
        $page = reset($pages);
        $op = rules::clean_op(['id' => 'a1', 't' => 'sticky', 'd' => ['x' => 1, 'y' => 1, 'tx' => 'Hallo'], 'z' => 1, 'v' => 1,
                'n' => 1],
            $user->id);
        board::apply_ops($board, $page, $user->id, ['draw' => true, 'manage' => false], [$op], time());

        $contexts = provider::get_contexts_for_userid($user->id);
        $this->assertCount(1, $contexts);
        $context = \context_module::instance($instance->cmid);
        $list = new approved_contextlist($user, 'mod_collabwhiteboard', [$context->id]);
        provider::export_user_data($list);
        $this->assertTrue(\core_privacy\local\request\writer::with_context($context)->has_any_data());

        provider::delete_data_for_user($list);
        $this->assertEquals(0, $DB->count_records('collabwhiteboard_el', ['boardid' => $board->id, 'userid' => $user->id,
                'deleted' => 0]));
    }
}
