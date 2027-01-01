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
 * Library of functions for Collab Whiteboard.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Which features the activity supports.
 *
 * @param string $feature FEATURE_xx constant.
 * @return mixed True if supported, null if unknown.
 */
function collabwhiteboard_supports($feature) {
    switch ($feature) {
        case FEATURE_MOD_INTRO:
        case FEATURE_SHOW_DESCRIPTION:
        case FEATURE_GROUPS:
        case FEATURE_GROUPINGS:
        case FEATURE_BACKUP_MOODLE2:
        case FEATURE_COMPLETION_TRACKS_VIEWS:
        case FEATURE_COMPLETION_HAS_RULES:
            return true;
        case FEATURE_MOD_PURPOSE:
            return MOD_PURPOSE_COLLABORATION;
        case FEATURE_GRADE_HAS_GRADE:
        case FEATURE_GRADE_OUTCOMES:
            return false;
        default:
            return null;
    }
}

/**
 * Settings that come from the form and are stored on the board.
 *
 * @param stdClass $data Form data.
 * @return stdClass The same object with defaults filled in.
 */
function collabwhiteboard_prepare($data) {
    $data->editmode = isset($data->editmode) ? (int) $data->editmode : 0;
    $data->background = !empty($data->background) ? $data->background : 'dots';
    $data->maxelements = !empty($data->maxelements) ? max(100, min(50000, (int) $data->maxelements)) : 5000;
    $data->maxvotes = !empty($data->maxvotes) ? max(1, min(50, (int) $data->maxvotes)) : 5;
    $data->anonymous = !empty($data->anonymous) ? 1 : 0;
    $data->privatenotes = !empty($data->privatenotes) ? 1 : 0;
    if (isset($data->completionelementsenabled) || !empty($data->completionunlocked) || empty($data->instance)) {
        $data->completionelements = !empty($data->completionelementsenabled) && !empty($data->completionelements) ?
            max(0, (int) $data->completionelements) : 0;
    }
    return $data;
}

/**
 * Creates a board.
 *
 * @param stdClass $data Form data.
 * @param mod_collabwhiteboard_mod_form|null $mform The form.
 * @return int New instance id.
 */
function collabwhiteboard_add_instance($data, $mform = null) {
    global $DB;
    $data = collabwhiteboard_prepare($data);
    $data->timecreated = time();
    $data->timemodified = $data->timecreated;
    $data->rev = 0;
    $data->purgedrev = 0;
    $data->locked = 0;
    $data->votingopen = 0;
    $data->id = $DB->insert_record('collabwhiteboard', $data);
    return $data->id;
}

/**
 * Updates a board.
 *
 * @param stdClass $data Form data.
 * @param mod_collabwhiteboard_mod_form|null $mform The form.
 * @return bool
 */
function collabwhiteboard_update_instance($data, $mform = null) {
    global $DB, $USER;
    $data = collabwhiteboard_prepare($data);
    $data->timemodified = time();
    $data->id = $data->instance;
    if (!$data->anonymous && !\mod_collabwhiteboard\local\board::leave_anonymous((int) $data->id, (int) $USER->id)) {
        $data->anonymous = 1;
    }
    unset($data->rev, $data->purgedrev, $data->locked, $data->votingopen);
    return $DB->update_record('collabwhiteboard', $data);
}

/**
 * Deletes a board and everything on it.
 *
 * @param int $id Instance id.
 * @return bool
 */
function collabwhiteboard_delete_instance($id) {
    global $DB;
    if (!$DB->record_exists('collabwhiteboard', ['id' => $id])) {
        return false;
    }
    foreach (
        ['collabwhiteboard_el', 'collabwhiteboard_page', 'collabwhiteboard_presence', 'collabwhiteboard_event',
            'collabwhiteboard_snap'] as $table
    ) {
        $DB->delete_records($table, ['boardid' => $id]);
    }
    $DB->delete_records('collabwhiteboard', ['id' => $id]);
    return true;
}

/**
 * Information shown on the course page, including the custom completion rule.
 *
 * @param stdClass $coursemodule Course module record.
 * @return cached_cm_info|null
 */
function collabwhiteboard_get_coursemodule_info($coursemodule) {
    global $DB;
    $board = $DB->get_record(
        'collabwhiteboard',
        ['id' => $coursemodule->instance],
        'id, name, intro, introformat, completionelements'
    );
    if (!$board) {
        return null;
    }
    $info = new cached_cm_info();
    $info->name = $board->name;
    if ($coursemodule->showdescription) {
        $info->content = format_module_intro('collabwhiteboard', $board, $coursemodule->id, false);
    }
    if ($coursemodule->completion == COMPLETION_TRACKING_AUTOMATIC) {
        $info->customdata['customcompletionrules']['completionelements'] = $board->completionelements;
    }
    return $info;
}

/**
 * Serves the pictures on a board.
 *
 * @param stdClass $course Course.
 * @param stdClass $cm Course module.
 * @param context $context Context.
 * @param string $filearea File area.
 * @param array $args Remaining path.
 * @param bool $forcedownload Force download.
 * @param array $options Options.
 * @return bool False when the file cannot be served.
 */
function collabwhiteboard_pluginfile($course, $cm, $context, $filearea, $args, $forcedownload, array $options = []) {
    if ($context->contextlevel != CONTEXT_MODULE || $filearea !== 'media') {
        return false;
    }
    require_login($course, true, $cm);
    require_capability('mod/collabwhiteboard:view', $context);
    $itemid = (int) array_shift($args);
    $filename = array_pop($args);
    $filepath = $args ? '/' . implode('/', $args) . '/' : '/';
    $file = get_file_storage()->get_file($context->id, 'mod_collabwhiteboard', 'media', $itemid, $filepath, $filename);
    if (!$file || $file->is_directory()) {
        return false;
    }
    $picture = isset(\mod_collabwhiteboard\external\upload_media::TYPES[$file->get_mimetype()]);
    send_stored_file($file, 86400, 0, !$picture, ['immutable' => true] + $options);
}

/**
 * Lists the pictures a course reset should remove.
 *
 * @param MoodleQuickForm $mform The reset form.
 */
function collabwhiteboard_reset_course_form_definition($mform) {
    $mform->addElement('header', 'collabwhiteboardheader', get_string('modulenameplural', 'mod_collabwhiteboard'));
    $mform->addElement('advcheckbox', 'reset_collabwhiteboard', get_string('resetboards', 'mod_collabwhiteboard'));
}

/**
 * Default values of the course reset form.
 *
 * @param stdClass $course Course.
 * @return array
 */
function collabwhiteboard_reset_course_form_defaults($course) {
    return ['reset_collabwhiteboard' => 1];
}

/**
 * Empties the boards of a course.
 *
 * @param stdClass $data Reset data.
 * @return array Status lines.
 */
function collabwhiteboard_reset_userdata($data) {
    global $DB;
    $status = [];
    if (!empty($data->reset_collabwhiteboard)) {
        $boards = $DB->get_records('collabwhiteboard', ['course' => $data->courseid], '', 'id');
        foreach ($boards as $board) {
            foreach (
                ['collabwhiteboard_el', 'collabwhiteboard_presence', 'collabwhiteboard_event',
                    'collabwhiteboard_snap'] as $table
            ) {
                $DB->delete_records($table, ['boardid' => $board->id]);
            }
            \mod_collabwhiteboard\local\board::reload_everywhere((int) $board->id);
            $cm = get_coursemodule_from_instance('collabwhiteboard', $board->id, $data->courseid);
            if ($cm) {
                get_file_storage()->delete_area_files(context_module::instance($cm->id)->id, 'mod_collabwhiteboard', 'media');
            }
        }
        $status[] = [
            'component' => get_string('modulenameplural', 'mod_collabwhiteboard'),
            'item' => get_string('resetboards', 'mod_collabwhiteboard'),
            'error' => false,
        ];
    }
    return $status;
}
