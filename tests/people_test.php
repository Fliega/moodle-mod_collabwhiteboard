<?php
// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

namespace mod_collabwhiteboard;

use core_external\external_api;
use mod_collabwhiteboard\external\admin_action;
use mod_collabwhiteboard\external\manage_page;
use mod_collabwhiteboard\external\snapshots;
use mod_collabwhiteboard\external\sync;
use mod_collabwhiteboard\external\upload_media;
use mod_collabwhiteboard\local\access;
use mod_collabwhiteboard\local\board;
use mod_collabwhiteboard\local\client;
use mod_collabwhiteboard\local\rules;

/**
 * People with different rights and groups at the services of the board, and browsers that stay open meanwhile.
 *
 * @package    mod_collabwhiteboard
 * @category   test
 * @copyright  2026 Fliega {@link http://fliega.com}
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \mod_collabwhiteboard\external\admin_action
 * @covers     \mod_collabwhiteboard\external\manage_page
 * @covers     \mod_collabwhiteboard\external\snapshots
 * @covers     \mod_collabwhiteboard\external\sync
 * @covers     \mod_collabwhiteboard\external\upload_media
 * @covers     \mod_collabwhiteboard\local\access
 * @covers     \mod_collabwhiteboard\local\board
 * @covers     \mod_collabwhiteboard\local\client
 * @covers     \mod_collabwhiteboard\local\rules
 * @covers     \mod_collabwhiteboard\privacy\provider
 * @covers     \mod_collabwhiteboard\task\autosnapshot
 * @covers     ::collabwhiteboard_reset_userdata
 * @covers     ::collabwhiteboard_update_instance
 */
final class people_test extends \advanced_testcase {
    /** @var \stdClass Course. */
    private $course;
    /** @var \stdClass Board record. */
    private $board;
    /** @var \stdClass Course module. */
    private $cm;
    /** @var \stdClass[] People by first name. */
    private $people = [];
    /** @var \stdClass[] Groups by name. */
    private $groups = [];

    /**
     * Creates a course with a teacher, two teams with one learner each, and a group that is only there for messages.
     */
    protected function setUp(): void {
        global $CFG;
        parent::setUp();
        require_once($CFG->dirroot . '/mod/collabwhiteboard/lib.php');
        require_once($CFG->dirroot . '/course/modlib.php');
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $this->course = $generator->create_course(['enablecompletion' => 1]);
        foreach (['Anna' => 'editingteacher', 'Tom' => 'teacher', 'Jonas' => 'student', 'Lena' => 'student'] as $name => $role) {
            $this->people[$name] = $generator->create_and_enrol($this->course, $role, ['firstname' => $name]);
        }
        foreach (['Red' => 1, 'Blue' => 1, 'Chat' => 0] as $name => $participation) {
            $this->groups[$name] = $generator->create_group(
                ['courseid' => $this->course->id, 'name' => $name, 'participation' => $participation]
            );
        }
        foreach ([['Red', 'Jonas'], ['Blue', 'Lena'], ['Chat', 'Jonas'], ['Chat', 'Lena']] as [$group, $name]) {
            groups_add_member($this->groups[$group], $this->people[$name]);
        }
    }

    /**
     * Creates the board of the test.
     *
     * @param array $settings Settings.
     */
    private function make_board(array $settings = []): void {
        global $DB;
        $instance = $this->getDataGenerator()->create_module('collabwhiteboard', ['course' => $this->course->id] + $settings);
        $this->board = $DB->get_record('collabwhiteboard', ['id' => $instance->id], '*', MUST_EXIST);
        $this->cm = get_coursemodule_from_instance('collabwhiteboard', $instance->id, 0, false, MUST_EXIST);
    }

    /**
     * First page of a group.
     *
     * @param string $group Name of the group, empty for everybody.
     * @return \stdClass
     */
    private function page(string $group = ''): \stdClass {
        $pages = board::get_pages($this->board, $group === '' ? 0 : (int) $this->groups[$group]->id, time());
        return reset($pages);
    }

    /**
     * One call of a browser.
     *
     * @param string $who First name.
     * @param \stdClass $page Page.
     * @param array|string $ops Operations.
     * @param int $since Highest revision seen.
     * @param array $events Events.
     * @return array
     */
    private function sync(string $who, \stdClass $page, $ops = [], int $since = 0, array $events = []): array {
        $this->setUser($this->people[$who]);
        $answer = sync::execute(
            (int) $this->board->id,
            (int) $page->id,
            $since,
            is_string($ops) ? $ops : json_encode($ops),
            '{}',
            json_encode($events),
            0
        );
        return json_decode(external_api::clean_returnvalue(sync::execute_returns(), $answer)['json'], true);
    }

    /**
     * A note as a browser sends it.
     *
     * @param string $id Id.
     * @param string $text Text.
     * @param array $more Other fields.
     * @return array
     */
    private function note(string $id, string $text = 'Text', array $more = []): array {
        return $more + ['id' => $id, 't' => 'sticky', 'd' => ['x' => 1, 'y' => 1, 'tx' => $text], 'z' => 1, 'v' => 1, 'n' => 1];
    }

    /**
     * A vote of somebody.
     *
     * @param string $who First name.
     * @param string $target Item.
     * @return array
     */
    private function vote(string $who, string $target): array {
        $id = 'v' . $this->people[$who]->id . '_' . $target;
        return ['id' => $id, 't' => 'vote', 'd' => ['ta' => $target], 'z' => 1, 'v' => 1, 'n' => 1];
    }

    /**
     * Expects that a call is refused.
     *
     * @param string $code Error code.
     * @param callable $call The call.
     */
    private function assert_refused(string $code, callable $call): void {
        try {
            $call();
        } catch (\moodle_exception $e) {
            $this->assertSame($code, $e->errorcode);
            return;
        }
        $this->fail("Nothing was refused, expected $code");
    }

    /**
     * Separate groups at every service that takes the id of a page.
     */
    public function test_separate_groups_at_every_service(): void {
        $this->make_board(['groupmode' => SEPARATEGROUPS]);
        $board = (int) $this->board->id;
        $blue = $this->page('Blue');
        $this->sync('Lena', $blue, [$this->note('secret', 'Only for Blue')]);
        $this->assertSame(['secret'], array_column($this->sync('Anna', $blue)['els'], 'id'));

        $this->assert_refused('nopagepermission', fn() => $this->sync('Jonas', $blue));
        foreach (['rename', 'left', 'right', 'duplicate', 'delete'] as $action) {
            $this->assert_refused('nopagepermission', fn() => manage_page::execute($board, 0, $action, (int) $blue->id, 'Mine'));
        }
        $this->assert_refused('nopagepermission', fn() => manage_page::execute($board, (int) $this->groups['Blue']->id, 'add'));
        $this->assert_refused('nopagepermission', fn() => snapshots::execute($board, (int) $blue->id, 'list'));
    }

    /**
     * Two people who only share a group for messages do not share a board, and nobody makes pages for such a group.
     */
    public function test_group_for_messages_has_no_board(): void {
        $this->make_board(['groupmode' => SEPARATEGROUPS]);
        $chat = $this->page('Chat');
        $this->sync('Anna', $chat);
        $this->assert_refused('nopagepermission', fn() => $this->sync('Jonas', $chat));
        foreach (['Jonas', 'Anna'] as $who) {
            $this->setUser($this->people[$who]);
            $this->assert_refused(
                'nopagepermission',
                fn() => manage_page::execute((int) $this->board->id, (int) $this->groups['Chat']->id, 'add')
            );
        }
    }

    /**
     * Only groups of the course and of the grouping get pages, whatever number a browser sends.
     */
    public function test_pages_only_for_groups_of_the_activity(): void {
        global $DB;
        $generator = $this->getDataGenerator();
        $grouping = $generator->create_grouping(['courseid' => $this->course->id]);
        $generator->create_grouping_group(['groupingid' => $grouping->id, 'groupid' => $this->groups['Red']->id]);
        $foreign = $generator->create_group(['courseid' => $generator->create_course()->id]);
        $this->make_board(['groupmode' => SEPARATEGROUPS, 'groupingid' => $grouping->id]);
        $add = fn(int $groupid): array => manage_page::execute((int) $this->board->id, $groupid, 'add', 0, 'New');

        $this->setUser($this->people['Anna']);
        foreach ([$foreign->id, $this->groups['Blue']->id, 999999] as $groupid) {
            $this->assert_refused('nopagepermission', fn() => $add((int) $groupid));
        }
        $this->setUser($this->people['Lena']);
        $this->assert_refused('nopagepermission', fn() => $add((int) $this->groups['Blue']->id));
        $this->setUser($this->people['Jonas']);
        $this->assertGreaterThan(0, $add((int) $this->groups['Red']->id)['newid']);
        $this->assertEquals(
            [$this->groups['Red']->id],
            $DB->get_fieldset_sql('SELECT DISTINCT groupid FROM {collabwhiteboard_page} WHERE boardid = ?', [$this->board->id])
        );
    }

    /**
     * With visible groups, people look at the boards of others. The page must not offer what the server refuses.
     */
    public function test_visible_groups_only_look(): void {
        $this->make_board(['groupmode' => VISIBLEGROUPS]);
        $blue = $this->page('Blue');
        $group = (int) $this->groups['Blue']->id;
        $this->sync('Lena', $blue, [$this->note('a', 'Seen by all')]);
        $react = [['t' => 'react', 'd' => ['ch' => '👍', 'x' => 1, 'y' => 1]]];

        $this->assertSame(['a'], array_column($this->sync('Jonas', $blue, [], 0, $react)['els'], 'id'));
        $this->assertSame([], $this->sync('Lena', $blue)['ev'], 'Somebody from another group sent a sign');
        $this->assert_refused('nopagepermission', fn() => $this->sync('Jonas', $blue, [$this->note('b')]));

        $caps = function (string $who) use ($group): array {
            $this->setUser($this->people[$who]);
            return client::config(access::for_board((int) $this->board->id), $group, time())['caps'];
        };
        $this->assertFalse($caps('Jonas')['draw']);
        $this->assertTrue($caps('Lena')['draw']);
        $this->assertTrue($caps('Anna')['manage']);
        $this->sync('Anna', $blue, [], 0, $react);
        $this->assertSame(['react'], array_column($this->sync('Lena', $blue)['ev'], 't'));
        // A tutor without the right to all groups is a member of none.
        assign_capability('moodle/site:accessallgroups', CAP_PROHIBIT, $this->role('teacher'), \context_system::instance(), true);
        $this->assertFalse($caps('Tom')['manage']);
    }

    /**
     * Id of a role.
     *
     * @param string $shortname Short name.
     * @return int
     */
    private function role(string $shortname): int {
        global $DB;
        return (int) $DB->get_field('role', 'id', ['shortname' => $shortname], MUST_EXIST);
    }

    /**
     * Learners who left the course, and a hidden or a foreign activity, get nothing.
     */
    public function test_people_without_access(): void {
        $this->make_board();
        $page = $this->page();
        $this->sync('Jonas', $page, [$this->note('a')]);
        $manual = enrol_get_plugin('manual');
        $instances = array_filter(enrol_get_instances($this->course->id, true), fn($one) => $one->enrol === 'manual');
        $instance = reset($instances);

        $manual->update_user_enrol($instance, $this->people['Jonas']->id, ENROL_USER_SUSPENDED);
        $this->assert_refused('requireloginerror', fn() => $this->sync('Jonas', $page));
        $manual->unenrol_user($instance, $this->people['Lena']->id);
        $this->assert_refused('requireloginerror', fn() => $this->sync('Lena', $page));
        // Their items stay for the others.
        $this->assertSame(['a'], array_column($this->sync('Anna', $page)['els'], 'id'));

        $manual->update_user_enrol($instance, $this->people['Jonas']->id, ENROL_USER_ACTIVE);
        set_coursemodule_visible($this->cm->id, 0);
        $this->assert_refused('requireloginerror', fn() => $this->sync('Jonas', $page));
        $this->assertSame(['a'], array_column($this->sync('Anna', $page)['els'], 'id'));
        set_coursemodule_visible($this->cm->id, 1);

        // The page of another board.
        $first = $this->board;
        $this->make_board();
        $this->assert_refused('pagegone', fn() => $this->sync('Jonas', $page));
        $this->assertNotEquals($first->id, $this->board->id);
    }

    /**
     * Without the right to draw, or on a board that is locked or for viewing only, every writing service refuses.
     */
    public function test_reading_only(): void {
        global $DB;
        $this->make_board(['votingopen' => 1]);
        $page = $this->page();
        $board = (int) $this->board->id;
        $this->sync('Anna', $page, [$this->note('a')]);
        $context = \context_module::instance($this->cm->id);
        $pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
        foreach (['locked', 'view', 'nodraw'] as $state) {
            $DB->set_field('collabwhiteboard', 'locked', $state === 'locked' ? 1 : 0, ['id' => $board]);
            $DB->set_field('collabwhiteboard', 'editmode', $state === 'view' ? rules::MODE_VIEW : 0, ['id' => $board]);
            if ($state === 'nodraw') {
                assign_capability('mod/collabwhiteboard:draw', CAP_PROHIBIT, $this->role('student'), $context, true);
            }
            $changes = [$this->note('b'), $this->note('a', 'Changed', ['v' => 9])];
            $this->assertSame(['denied', 'denied'], array_column($this->sync('Jonas', $page, $changes)['rej'], 'why'), $state);
            $this->assert_refused('nopagepermission', fn() => manage_page::execute($board, 0, 'add'));
            $this->assert_refused('nopagepermission', fn() => upload_media::execute($board, $pixel));
            $this->assert_refused('nopermissions', fn() => admin_action::execute($board, (int) $page->id, 'clear'));
            $this->assert_refused('nopermissions', fn() => snapshots::execute($board, (int) $page->id, 'save', 0, 'Mine'));
        }
        $this->assertEquals(1, $DB->count_records('collabwhiteboard_el', ['boardid' => $board]));
    }

    /**
     * Somebody works on a page while another person deletes it.
     */
    public function test_page_deleted_by_somebody_else(): void {
        $this->make_board();
        $first = $this->page();
        $second = board::add_page($this->board, 0, 'Second', time());
        $this->sync('Jonas', $second, [$this->note('a')]);
        $this->setUser($this->people['Anna']);
        manage_page::execute((int) $this->board->id, 0, 'delete', (int) $second->id);
        $this->assert_refused('pagegone', fn() => $this->sync('Jonas', $second, [$this->note('b')]));
        $this->assertEquals([$first->id], array_column($this->sync('Jonas', $first)['pages'], 'id'));
    }

    /**
     * Two people change the same note at the same moment: both end with the same text.
     */
    public function test_two_people_at_the_same_moment(): void {
        $this->make_board();
        $page = $this->page();
        $rev = $this->sync('Jonas', $page, [$this->note('a', 'Start')])['rev'];
        $this->sync('Jonas', $page, [$this->note('a', 'From Jonas', ['v' => 2, 'n' => 5])], $rev);
        $lena = $this->sync('Lena', $page, [$this->note('a', 'From Lena', ['v' => 2, 'n' => 4]), $this->note('b')], $rev);
        $this->assertSame([['id' => 'a', 'why' => 'stale']], $lena['rej']);
        $jonas = $this->sync('Jonas', $page, [], 0);
        foreach ([$lena, $jonas] as $answer) {
            $this->assertEqualsCanonicalizing(['From Jonas', 'Text'], array_column(array_column($answer['els'], 'd'), 'tx'));
        }
    }

    /**
     * Half of an emoji in one text does not cost the changes of the whole request.
     */
    public function test_half_of_an_emoji(): void {
        $this->make_board();
        $page = $this->page();
        $ops = json_encode([$this->note('a', 'HALF'), $this->note('b', 'WHOLE \\ud83d'), $this->note('c', 'Third')]);
        $ops = str_replace(['HALF', 'WHOLE'], ['x\\ud83d', '\\ud83d\\ude00'], $ops);
        $this->assertNull(json_decode($ops));
        $answer = $this->sync('Jonas', $page, $ops);
        $this->assertSame([], $answer['rej']);
        $texts = array_column(array_column($answer['els'], 'd'), 'tx', null);
        $this->assertSame(["x\u{FFFD}", "\u{1F600} \\ud83d", 'Third'], $texts);

        foreach (['[{"id":', '{}', '"text"', 'null'] as $broken) {
            $this->assert_refused('invalidaction', fn() => $this->sync('Jonas', $page, $broken));
        }
    }

    /**
     * One person cannot send more than the limits, and numbers without end are brought back onto the board.
     */
    public function test_limits_of_one_request(): void {
        global $DB;
        $this->make_board();
        $page = $this->page();
        $this->assert_refused('toolarge', fn() => $this->sync('Jonas', $page, str_repeat(' ', 900001)));
        $many = array_map(fn(int $i): array => $this->note("n$i"), range(1, rules::MAX_OPS + 20));
        $this->sync('Jonas', $page, $many);
        $this->assertEquals(rules::MAX_OPS, $DB->count_records('collabwhiteboard_el', ['pageid' => $page->id]));

        $clean = rules::clean_presence(['x' => 1e300, 'y' => INF, 'trail' => [[1, -1e999, 5]], 'view' => ['x' => 1, 'y' => 1,
            'z' => INF]]);
        $this->assertSame([1000000.0, 1000000.0, [[1, -1000000.0, 5.0]]], [$clean['x'], $clean['y'], $clean['trail']]);
        $events = [
            ['t' => 'react', 'd' => ['ch' => '👍', 'x' => INF, 'y' => 1]],
            ['t' => 'laser', 'd' => ['pts' => [[1, INF, 2]]]],
        ];
        foreach ($events as $event) {
            $this->assertJson(rules::clean_event($event, false)['data']);
        }
    }

    /**
     * A vote on a note that somebody else has deleted is free again.
     */
    public function test_vote_on_a_deleted_note_is_free_again(): void {
        global $DB;
        $this->make_board(['maxvotes' => 1]);
        $DB->set_field('collabwhiteboard', 'votingopen', 1, ['id' => $this->board->id]);
        $page = $this->page();
        $this->sync('Jonas', $page, [$this->note('a'), $this->note('b'), $this->note('c')]);
        $this->assertSame([], $this->sync('Lena', $page, [$this->vote('Lena', 'a')])['rej']);
        $this->assertSame(['vote'], array_column($this->sync('Lena', $page, [$this->vote('Lena', 'b')])['rej'], 'why'));
        $this->sync('Jonas', $page, [$this->note('a', '', ['v' => 2, 'x' => 1])]);
        $this->assertSame([], $this->sync('Lena', $page, [$this->vote('Lena', 'b')])['rej']);
        $this->assertSame(['vote'], array_column($this->sync('Lena', $page, [$this->vote('Lena', 'c')])['rej'], 'why'));
    }

    /**
     * A browser that stays open while the course is reset, or while data of a person is erased,
         loses these items and gets new ones.
     */
    public function test_open_browser_after_items_were_erased(): void {
        $this->make_board();
        $page = $this->page();
        $context = \context_module::instance($this->cm->id);
        $jonas = new \core_privacy\local\request\approved_contextlist(
            $this->people['Jonas'],
            'mod_collabwhiteboard',
            [$context->id]
        );
        $ways = [
            'reset' => fn() => collabwhiteboard_reset_userdata((object) ['courseid' => $this->course->id,
                'reset_collabwhiteboard' => 1]),
            'everybody' => fn() => privacy\provider::delete_data_for_all_users_in_context($context),
            'one person' => fn() => privacy\provider::delete_data_for_user($jonas),
        ];
        foreach (array_keys($ways) as $number => $way) {
            for ($i = 0; $i < 3; $i++) {
                $since = $this->sync('Jonas', $page, [$this->note("old$i")])['rev'];
            }
            $ways[$way]();
            $answer = $this->sync('Lena', $page, [], $since);
            $this->assertTrue($answer['full'], $way);
            $this->assertSame([], $answer['els'], $way);
            $this->sync('Anna', $page, [$this->note("new$number")]);
            $next = $this->sync('Lena', $page, [], $answer['rev']);
            $this->assertFalse($next['full'], $way);
            $this->assertSame(["new$number"], array_column($next['els'], 'id'), $way);
            $this->sync('Anna', $page, [$this->note("new$number", '', ['x' => 1, 'v' => 5])]);
        }
    }

    /**
     * All items arrive, also when one revision holds more than one answer, or when the texts are very long.
     */
    public function test_large_pages_arrive_in_parts(): void {
        global $DB;
        $this->make_board();
        $page = $this->page();
        $row = ['boardid' => $this->board->id, 'pageid' => $page->id, 'type' => 'sticky', 'z' => 1, 'ver' => 1, 'nonce' => 1,
            'deleted' => 0,
            'userid' => $this->people['Jonas']->id, 'priv' => 0, 'locked' => 0, 'timecreated' => time(), 'timemodified' => time()];
        $rows = [];
        // As restored by earlier versions: everything in one revision.
        for ($i = 0; $i < board::PAGE_LIMIT + 50; $i++) {
            $rows[] = $row + ['elid' => "r$i", 'rev' => 1, 'data' => '{}'];
        }
        $rows[] = $row + ['elid' => 'after', 'rev' => 2, 'data' => '{}'];
        // Long strokes: 48 KB each.
        $stroke = json_encode(['tx' => str_repeat('x', 47000)]);
        for ($i = 0; $i < 120; $i++) {
            $rows[] = $row + ['elid' => "long$i", 'rev' => 3 + intdiv($i, 10), 'data' => $stroke];
        }
        $DB->insert_records('collabwhiteboard_el', $rows);
        $DB->set_field('collabwhiteboard', 'rev', 20, ['id' => $this->board->id]);

        $seen = [];
        $sizes = [];
        $since = 0;
        do {
            $part = board::changes($page, 0, true, $since, 20);
            $this->assertGreaterThan($since, $part['next']);
            $since = $part['next'];
            $seen = array_merge($seen, array_column($part['rows'], 'elid'));
            $sizes[] = array_sum(array_map(fn(\stdClass $one): int => strlen($one->data), $part['rows']));
        } while ($part['more']);
        $this->assertCount(count($rows), $seen);
        $this->assertCount(count($rows), array_unique($seen));
        $this->assertSame(20, $since);
        $this->assertLessThan(board::BYTE_LIMIT + 600000, max($sizes));
        $this->assertGreaterThan(2, count($sizes));
    }

    /**
     * Settings saved by something else than the form, or while the rule is fixed, keep the number of items needed.
     */
    public function test_completion_rule_stays(): void {
        global $DB;
        $this->setAdminUser();
        $this->make_board(['completion' => COMPLETION_TRACKING_AUTOMATIC, 'completionelementsenabled' => 1,
            'completionelements' => 3]);
        $needed = fn(): int => (int) $DB->get_field('collabwhiteboard', 'completionelements', ['id' => $this->board->id]);
        $save = function (array $changes): void {
            [$cm, , , $data] = get_moduleinfo_data($this->cm, $this->course);
            $data->introeditor = ['text' => '', 'format' => FORMAT_HTML, 'itemid' => 0];
            $data->modulename = 'collabwhiteboard';
            update_moduleinfo($cm, (object) ($changes + (array) $data), $this->course);
        };
        $this->assertSame(3, $needed());
        $save(['name' => 'Renamed']);
        $this->assertSame(3, $needed());
        $save(['completionunlocked' => 1]);
        $this->assertSame(0, $needed(), 'Unlocked, and the rule is switched off');
        $save(['completionunlocked' => 1, 'completionelementsenabled' => 1, 'completionelements' => 4]);
        $this->assertSame(4, $needed());
    }

    /**
     * After a break of cron, the hours in between get their automatic version too.
     */
    public function test_automatic_version_after_a_break(): void {
        global $DB;
        $this->make_board();
        $page = $this->page();
        $this->sync('Jonas', $page, [$this->note('a')]);
        foreach (['collabwhiteboard', 'collabwhiteboard_el'] as $table) {
            $DB->set_field($table, 'timemodified', time() - 5 * HOURSECS);
        }
        $count = function (int $last): int {
            global $DB;
            $task = new task\autosnapshot();
            $task->set_last_run_time($last);
            ob_start();
            $task->execute();
            ob_end_clean();
            return $DB->count_records('collabwhiteboard_snap');
        };
        $this->assertSame(0, $count(time() - HOURSECS));
        $this->assertSame(1, $count(time() - 6 * HOURSECS));
    }
}
