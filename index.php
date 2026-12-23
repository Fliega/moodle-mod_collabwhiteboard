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

/**
 * Lists the boards of a course.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');

$id = required_param('id', PARAM_INT);
$course = $DB->get_record('course', ['id' => $id], '*', MUST_EXIST);
require_course_login($course);
$context = context_course::instance($course->id);

$PAGE->set_url('/mod/collabwhiteboard/index.php', ['id' => $id]);
$PAGE->set_title(get_string('modulenameplural', 'mod_collabwhiteboard'));
$PAGE->set_heading($course->fullname);
$PAGE->set_context($context);
\mod_collabwhiteboard\event\course_module_instance_list_viewed::create(['context' => $context])->trigger();

echo $OUTPUT->header();
echo $OUTPUT->heading(get_string('modulenameplural', 'mod_collabwhiteboard'));
$boards = get_all_instances_in_course('collabwhiteboard', $course);
if (!$boards) {
    notice(
        get_string('thereareno', 'moodle', get_string('modulenameplural', 'mod_collabwhiteboard')),
        new moodle_url('/course/view.php', ['id' => $course->id])
    );
}
$table = new html_table();
$table->head = [get_string('name'), get_string('description')];
foreach ($boards as $board) {
    $link = html_writer::link(
        new moodle_url('/mod/collabwhiteboard/view.php', ['id' => $board->coursemodule]),
        format_string($board->name),
        $board->visible ? [] : ['class' => 'dimmed']
    );
    $table->data[] = [$link, format_module_intro('collabwhiteboard', $board, $board->coursemodule)];
}
echo html_writer::table($table);
echo $OUTPUT->footer();
