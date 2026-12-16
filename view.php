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
 * Shows a whiteboard.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

$id = required_param('id', PARAM_INT);
$focus = optional_param('focus', 0, PARAM_BOOL);

$cm = get_coursemodule_from_id('collabwhiteboard', $id, 0, false, MUST_EXIST);
$course = get_course($cm->course);
require_login($course, true, $cm);
$context = context_module::instance($cm->id);
require_capability('mod/collabwhiteboard:view', $context);

$board = $DB->get_record('collabwhiteboard', ['id' => $cm->instance], '*', MUST_EXIST);

$event = \mod_collabwhiteboard\event\course_module_viewed::create([
    'objectid' => $board->id,
    'context' => $context,
]);
$event->add_record_snapshot('course_modules', $cm);
$event->add_record_snapshot('course', $course);
$event->add_record_snapshot('collabwhiteboard', $board);
$event->trigger();
$completion = new completion_info($course);
$completion->set_module_viewed($cm);

$url = new moodle_url('/mod/collabwhiteboard/view.php', ['id' => $cm->id]);
$PAGE->set_url($url, $focus ? ['focus' => 1] : []);
$PAGE->set_title(format_string($board->name));
$PAGE->set_heading(format_string($course->fullname));
$PAGE->set_pagelayout($focus ? 'embedded' : 'incourse');
$PAGE->add_body_class('mod-collabwhiteboard-board');
$PAGE->activityheader->set_attrs(['description' => '']);

$access = \mod_collabwhiteboard\local\access::for_board((int) $board->id);
$now = time();
$groupid = $access->default_group();
$config = \mod_collabwhiteboard\local\client::config($access, $groupid, $now);

echo $OUTPUT->header();
if ($access->groupmode && !$focus) {
    groups_print_activity_menu($cm, $url);
}
echo $OUTPUT->render_from_template('mod_collabwhiteboard/board', [
    'config' => json_encode($config, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT),
    'focusurl' => (new moodle_url($url, ['focus' => 1]))->out(false),
    'backurl' => $url->out(false),
    'focus' => (bool) $focus,
    'name' => format_string($board->name),
    'intro' => $focus ? '' : format_module_intro('collabwhiteboard', $board, $cm->id),
]);
$PAGE->requires->js_call_amd('mod_collabwhiteboard/board', 'init', [['boardid' => (int) $board->id]]);
echo $OUTPUT->footer();
