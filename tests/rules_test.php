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

use mod_collabwhiteboard\local\rules;

/**
 * Tests for the server side rules.
 *
 * @package    mod_collabwhiteboard
 * @category   test
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \mod_collabwhiteboard\local\rules
 */
final class rules_test extends \basic_testcase {
    /**
     * Unknown keys are dropped and text is kept as it was typed.
     */
    public function test_clean_op_keeps_plain_text(): void {
        $op = rules::clean_op(['id' => 'a1', 't' => 'sticky', 'd' => ['x' => 1, 'y' => 2, 'tx' => ' a<b and c>d ', 'evil' => 1],
            'z' => 5, 'v' => 1, 'n' => 3], 7);
        $this->assertNotNull($op);
        $data = json_decode($op['json'], true);
        $this->assertArrayNotHasKey('evil', $data);
        $this->assertSame('a<b and c>d', $data['tx']);
    }

    /**
     * Bad ids and types are refused.
     */
    public function test_clean_op_refuses(): void {
        $this->assertNull(rules::clean_op(['id' => 'Bad Id!', 't' => 'sticky', 'd' => [], 'v' => 1, 'n' => 1], 1));
        $this->assertNull(rules::clean_op(['id' => 'a1', 't' => 'script', 'd' => [], 'v' => 1, 'n' => 1], 1));
        $this->assertNull(rules::clean_op('nonsense', 1));
    }

    /**
     * A vote id must carry the id of the voter.
     */
    public function test_vote_id_bound_to_user(): void {
        $mine = ['id' => 'v5_a1', 't' => 'vote', 'd' => ['ta' => 'a1'], 'z' => 1, 'v' => 1, 'n' => 1];
        $this->assertNotNull(rules::clean_op($mine, 5));
        $this->assertNull(rules::clean_op($mine, 6));
    }

    /**
     * Higher version wins, ties go to the higher nonce.
     */
    public function test_wins(): void {
        $this->assertTrue(rules::wins(2, 1, 1, 9));
        $this->assertFalse(rules::wins(1, 9, 2, 1));
        $this->assertTrue(rules::wins(2, 9, 2, 1));
        $this->assertFalse(rules::wins(2, 1, 2, 9));
    }

    /**
     * Edit modes.
     */
    public function test_can_apply(): void {
        $mine = (object) ['userid' => 3, 'locked' => 0];
        $theirs = (object) ['userid' => 4, 'locked' => 0];
        $this->assertTrue(rules::can_apply(true, false, rules::MODE_EVERYONE, false, $theirs, 3, 'rect'));
        $this->assertFalse(rules::can_apply(true, false, rules::MODE_OWN, false, $theirs, 3, 'rect'));
        $this->assertTrue(rules::can_apply(true, false, rules::MODE_OWN, false, $mine, 3, 'rect'));
        $this->assertFalse(rules::can_apply(true, false, rules::MODE_VIEW, false, null, 3, 'rect'));
        $this->assertTrue(rules::can_apply(true, false, rules::MODE_VIEW, false, null, 3, 'comment'));
        $this->assertFalse(rules::can_apply(true, false, rules::MODE_EVERYONE, true, $mine, 3, 'rect'));
        $this->assertTrue(rules::can_apply(true, true, rules::MODE_EVERYONE, true, $mine, 3, 'rect'));
    }

    /**
     * On a view-only board people keep control of their own comments, but not of anybody else's.
     */
    public function test_can_apply_comments_in_view_mode(): void {
        $mine = (object) ['userid' => 3, 'locked' => 0];
        $theirs = (object) ['userid' => 4, 'locked' => 0];
        foreach (['comment', 'reply', 'vote'] as $type) {
            $this->assertTrue(rules::can_apply(true, false, rules::MODE_VIEW, false, $mine, 3, $type));
            $this->assertFalse(rules::can_apply(true, false, rules::MODE_VIEW, false, $theirs, 3, $type));
            $this->assertTrue(rules::can_apply(true, true, rules::MODE_VIEW, false, $theirs, 3, $type));
        }
        $this->assertFalse(rules::can_apply(true, false, rules::MODE_EVERYONE, false, $theirs, 3, 'vote'));
    }

    /**
     * The id of a vote names the voter and the item, so there is one vote per person and item.
     */
    public function test_vote_id_matches_target(): void {
        $vote = ['id' => 'v3_abc', 't' => 'vote', 'd' => ['ta' => 'abc'], 'z' => 1, 'v' => 1, 'n' => 1];
        $this->assertNotNull(rules::clean_op($vote, 3));
        $this->assertNull(rules::clean_op(['id' => 'v3_other'] + $vote, 3));
        $this->assertNull(rules::clean_op($vote, 4));
    }

    /**
     * Presence and events are cleaned.
     */
    public function test_events(): void {
        $this->assertNull(rules::clean_event(['t' => 'summon', 'd' => []], false));
        $this->assertNotNull(rules::clean_event(['t' => 'summon', 'd' => []], true));
        $this->assertNull(rules::clean_event(['t' => 'nope'], true));
        $event = rules::clean_event(['t' => 'laser', 'd' => ['pts' => [[0, 1, 2], ['a'], [5, 6, 7]]]], false);
        $this->assertCount(2, json_decode($event['data'], true)['pts']);
    }

    /**
     * Aliases are stable and colours are valid.
     */
    public function test_alias_and_colour(): void {
        $this->assertSame(rules::alias(4, 9), rules::alias(4, 9));
        $this->assertMatchesRegularExpression('/^#[0-9a-f]{6}$/i', rules::colour(12));
    }
}
