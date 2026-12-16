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
 * Restore task.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

require_once($CFG->dirroot . '/mod/collabwhiteboard/backup/moodle2/restore_collabwhiteboard_stepslib.php');

/**
 * Restore task of the activity.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class restore_collabwhiteboard_activity_task extends restore_activity_task {
    /**
     * No special settings.
     */
    protected function define_my_settings() {
    }

    /**
     * One step does it all.
     */
    protected function define_my_steps() {
        $this->add_step(new restore_collabwhiteboard_activity_structure_step('collabwhiteboard_structure', 'collabwhiteboard.xml'));
    }

    /**
     * Content that needs its links decoded.
     *
     * @return array
     */
    public static function define_decode_contents() {
        return [new restore_decode_content('collabwhiteboard', ['intro'], 'collabwhiteboard')];
    }

    /**
     * Rules that turn encoded links back into real ones.
     *
     * @return array
     */
    public static function define_decode_rules() {
        return [
            new restore_decode_rule('COLLABWHITEBOARDVIEWBYID', '/mod/collabwhiteboard/view.php?id=$1', 'course_module'),
            new restore_decode_rule('COLLABWHITEBOARDINDEX', '/mod/collabwhiteboard/index.php?id=$1', 'course'),
        ];
    }

    /**
     * Log rules, none needed.
     *
     * @return array
     */
    public static function define_restore_log_rules() {
        return [];
    }

    /**
     * Course level log rules, none needed.
     *
     * @return array
     */
    public static function define_restore_log_rules_for_course() {
        return [];
    }
}
