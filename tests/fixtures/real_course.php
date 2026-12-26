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

/**
 * Creates a course with boards for a trial by hand. For test sites only.
 *
 * The cases are described in docs/TEST_PLAN.md.
 *
 * @package    mod_collabwhiteboard
 * @copyright  2026 Fliega
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../../config.php');
require_once($CFG->libdir . '/clilib.php');
require_once($CFG->libdir . '/testing/generator/lib.php');

use mod_collabwhiteboard\local\board;
use mod_collabwhiteboard\local\rules;

[$options] = cli_get_params(['learners' => 60, 'password' => '', 'help' => false], ['h' => 'help']);
if ($options['help']) {
    cli_writeln('Options: --learners=N (default 60), --password=TEXT for all new accounts (default: random).');
    exit(0);
}
if (!$CFG->debugdeveloper) {
    cli_error('This script creates accounts and works only on a site with developer debugging.');
}

$count = max(12, min(2000, (int) $options['learners']));
$password = $options['password'] !== '' ? $options['password'] : generate_password(20);
$start = microtime(true);
$now = time();
\core\session\manager::set_user(get_admin());
$generator = new testing_data_generator();

$run = 1;
while ($DB->record_exists('course', ['shortname' => "BOARD{$run}"])) {
    $run++;
}
$course = $generator->create_course([
    'shortname' => "BOARD{$run}",
    'fullname' => 'Design workshop A & B',
    'numsections' => 1,
    'enablecompletion' => 1,
]);
$groups = [];
for ($i = 1; $i <= 6; $i++) {
    $groups[$i] = (int) $generator->create_group(['courseid' => $course->id, 'name' => "Studio {$i}"])->id;
}

$create = function (
    string $name,
    string $first,
    string $last,
    string $role,
    array $groupids
) use (
    $generator,
    $course,
    $password,
    $run
): int {
    $user = $generator->create_user([
        'username' => "board{$run}{$name}",
        'firstname' => $first,
        'lastname' => $last,
        'email' => "board{$run}{$name}@example.com",
        'password' => $password,
    ]);
    $generator->enrol_user($user->id, $course->id, $role);
    foreach ($groupids as $groupid) {
        $generator->create_group_member(['groupid' => $groupid, 'userid' => $user->id]);
    }
    return (int) $user->id;
};
$teacher = $create('teacher', 'Tara', 'Teacher', 'editingteacher', []);
$create('tutor', 'Tom', 'Tutor', 'teacher', [$groups[1]]);
$create('nogroup', 'Nora', 'Learner', 'student', []);
$learners = [];
for ($i = 1; $i <= $count; $i++) {
    $last = $i % 50 ? sprintf('Learner %03d', $i) : "O'Neil & Sons";
    $learners[$i] = $create((string) $i, "Pia{$i}", $last, 'student', [$groups[($i - 1) % 6 + 1]]);
}

$texts = [
    'With p<0.05 & n>30 the sketch is clear.',
    '<b>bold</b> is typed by hand',
    'النتيجة واضحة. Größe, Ελληνικά, Кириллица, ภาษาไทย, தமிழ், 細胞 😀',
    "First line\nSecond line",
    str_repeat('A long note about the plan for the week. ', 12),
];
$colours = ['#ffe066', '#a5d8ff', '#b2f2bb', '#ffc9c9'];

/*
 * Items of one person, laid out in a grid so that they do not cover each other.
 */
$items = function (int $i, int $userid) use ($texts, $colours): array {
    $x = $i % 20 * 420;
    $y = intdiv($i, 20) * 420;
    $points = [];
    for ($p = 0; $p < 60; $p++) {
        array_push($points, $x + $p * 3, $y + 230 + round(25 * sin($p / 6), 1));
    }
    $note = "n{$i}-" . $userid;
    $shape = "r{$i}-" . $userid;
    return [
        ['id' => $note, 't' => 'sticky', 'd' => ['x' => $x, 'y' => $y, 'w' => 180, 'h' => 180, 'tx' => $texts[$i % 5],
            'co' => $colours[$i % 4]]],
        ['id' => $shape, 't' => ['rect', 'ellipse', 'diamond', 'hexagon'][$i % 4], 'd' => ['x' => $x + 230, 'y' => $y,
            'w' => 140, 'h' => 90, 'st' => '#1971c2', 'fl' => '#d0ebff', 'sw' => 2, 'tx' => "Step {$i}, n<{$i}"]],
        ['id' => "l{$i}-" . $userid, 't' => 'line', 'd' => ['pts' => [$x + 180, $y + 90, $x + 230, $y + 45], 'bs' => $note,
            'be' => $shape, 'st' => '#343a40', 'sw' => 2, 'ea' => 'arrow', 'rt' => 'straight']],
        ['id' => "p{$i}-" . $userid, 't' => 'pen', 'd' => ['pts' => $points, 'st' => '#e03131', 'sw' => 3]],
        ['id' => "c{$i}-" . $userid, 't' => 'comment', 'd' => ['x' => $x + 190, 'y' => $y + 180, 'tx' => 'Is p<0.05 enough?']],
        ['id' => "a{$i}-" . $userid, 't' => 'reply', 'd' => ['pa' => "c{$i}-" . $userid, 'tx' => 'Yes, for A & B.']],
    ];
};

/*
 * Stores items of one person the same way as the page does.
 */
$draw = function (stdClass $board, stdClass $page, int $userid, array $list) use ($now): int {
    $ops = [];
    foreach ($list as $n => $item) {
        $ops[] = rules::clean_op($item + ['z' => $now * 1000 + $n, 'v' => 1, 'n' => 1], $userid);
    }
    return board::apply_ops($board, $page, $userid, ['draw' => true, 'manage' => false], array_filter($ops), $now)['applied'];
};

$boards = [
    'everybody' => ['name' => 'Ideas for the exhibition', 'votingopen' => 1, 'maxvotes' => 3, 'completionelementsenabled' => 1,
        'completionelements' => 1],
    'own items only' => ['name' => 'Feedback wall', 'editmode' => rules::MODE_OWN, 'privatenotes' => 1],
    'anonymous' => ['name' => 'Anonymous questions', 'anonymous' => 1, 'votingopen' => 1],
    'separate groups' => ['name' => 'Studio boards', 'groupmode' => SEPARATEGROUPS],
    'view only' => ['name' => 'Plan of the term', 'editmode' => rules::MODE_VIEW],
    'empty' => ['name' => 'Empty board'],
];
$total = 0;
foreach ($boards as $label => $record) {
    $module = $generator->create_module('collabwhiteboard', $record + [
        'course' => $course->id,
        'section' => 1,
        'intro' => 'Add your ideas.',
        'completion' => isset($record['completionelements']) ? COMPLETION_TRACKING_AUTOMATIC : COMPLETION_TRACKING_NONE,
    ]);
    $boards[$label] = (int) $module->cmid;
    $board = $DB->get_record('collabwhiteboard', ['id' => $module->id], '*', MUST_EXIST);
    // Voting is opened on the board, not in the settings of the activity.
    $board = board::update_settings($board, ['votingopen' => $record['votingopen'] ?? 0], $now);
    if ($label === 'empty') {
        continue;
    }
    if ($label === 'view only') {
        $page = current(board::get_pages($board, 0, $now));
        $total += board::apply_ops($board, $page, $teacher, ['draw' => true, 'manage' => true], array_map(
            fn(array $item): array => rules::clean_op($item + ['z' => 1, 'v' => 1, 'n' => 1], $teacher),
            $items(1, $teacher)
        ), $now)['applied'];
        continue;
    }
    // The last learner has not drawn anything.
    for ($i = 1; $i < $count; $i++) {
        $groupid = $label === 'separate groups' ? $groups[($i - 1) % 6 + 1] : 0;
        $page = current(board::get_pages($board, $groupid, $now));
        $total += $draw($board, $page, $learners[$i], $items($i - 1, $learners[$i]));
        if (!empty($record['votingopen'])) {
            $target = 'n' . intdiv($i - 1, 3) . '-' . $learners[intdiv($i - 1, 3) + 1];
            $vote = ['id' => "v{$learners[$i]}_{$target}", 't' => 'vote', 'd' => ['ta' => $target]];
            $total += $draw($board, $page, $learners[$i], [$vote]);
        }
    }
    if ($label === 'everybody') {
        $page = current(board::get_pages($board, 0, $now));
        board::create_snapshot($board, $page, $teacher, 'After the first round, A & B', false, $now);
        board::add_page($board, 0, 'Second page', $now);
    }
}

cli_writeln("Course BOARD{$run}: {$CFG->wwwroot}/course/view.php?id={$course->id}");
foreach ($boards as $label => $cmid) {
    cli_writeln("Board, {$label}: {$CFG->wwwroot}/mod/collabwhiteboard/view.php?id={$cmid}");
}
cli_writeln("Accounts: board{$run}teacher, board{$run}tutor (Studio 1), board{$run}nogroup, board{$run}1 to board{$run}{$count}");
cli_writeln("{$count} learners, {$total} items, " . round(microtime(true) - $start, 1) . ' seconds');
