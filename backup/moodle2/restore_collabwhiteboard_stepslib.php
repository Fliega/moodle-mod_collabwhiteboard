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
 * Restore structure.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

use mod_collabwhiteboard\local\board;
use mod_collabwhiteboard\local\rules;

/**
 * Restores a board.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class restore_collabwhiteboard_activity_structure_step extends restore_activity_structure_step {
    /** @var int Id of the restored board. */
    protected $newboardid = 0;
    /** @var int Number of restored elements. */
    protected $restored = 0;

    /**
     * Defines the paths to restore.
     *
     * @return array
     */
    protected function define_structure() {
        $paths = [];
        $paths[] = new restore_path_element('collabwhiteboard', '/activity/collabwhiteboard');
        $paths[] = new restore_path_element('collabwhiteboard_page', '/activity/collabwhiteboard/pages/page');
        if ($this->get_setting_value('userinfo')) {
            $paths[] = new restore_path_element(
                'collabwhiteboard_element',
                '/activity/collabwhiteboard/pages/page/elements/element'
            );
        }
        return $this->prepare_activity_structure($paths);
    }

    /**
     * Restores the board row.
     *
     * @param array $data Data.
     */
    protected function process_collabwhiteboard($data) {
        global $DB;
        $data = (object) $data;
        $oldid = $data->id;
        $data->course = $this->get_courseid();
        $data->locked = 0;
        $data->votingopen = 0;
        $data->rev = 0;
        $data->purgedrev = 0;
        $data->timemodified = time();
        $this->newboardid = $DB->insert_record('collabwhiteboard', $data);
        $this->apply_activity_instance($this->newboardid);
        $this->set_mapping('collabwhiteboard', $oldid, $this->newboardid, true);
    }

    /**
     * Restores a page. Pages of groups that were not restored are skipped.
     *
     * @param array $data Data.
     */
    protected function process_collabwhiteboard_page($data) {
        global $DB;
        $data = (object) $data;
        $oldid = $data->id;
        if ($data->groupid) {
            $mapped = $this->get_mappingid('group', $data->groupid);
            if (!$mapped) {
                // Without its group the page is left out. The empty mapping keeps its items from ending up on the page before.
                $this->set_mapping('collabwhiteboard_page', $oldid, 0);
                return;
            }
            $data->groupid = $mapped;
        }
        $data->boardid = $this->newboardid;
        $newid = $DB->insert_record('collabwhiteboard_page', $data);
        $this->set_mapping('collabwhiteboard_page', $oldid, $newid);
    }

    /**
     * Restores an element. As when people draw, one revision holds a limited number, and browsers load them in parts.
     *
     * @param array $data Data.
     */
    protected function process_collabwhiteboard_element($data) {
        global $DB;
        $data = (object) $data;
        $pageid = $this->get_new_parentid('collabwhiteboard_page');
        if (!$pageid) {
            return;
        }
        $clean = rules::clean_data((string) $data->type, json_decode((string) $data->data, true));
        if ($clean === null || !preg_match('/^[a-z0-9_:\-]{1,40}$/', (string) $data->elid)) {
            return;
        }
        $data->data = $clean ? json_encode($clean, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : '{}';
        $data->boardid = $this->newboardid;
        $data->pageid = $pageid;
        $olduserid = (int) $data->userid;
        $newuserid = (int) $this->get_mappingid('user', $olduserid, 0);
        $data->userid = $newuserid ?: $this->task->get_userid();
        if ($data->type === 'vote' && $newuserid) {
            // The id of a vote names the voter, who has another user id on this site.
            $data->elid = board::swap_voter($data->elid, $olduserid, $newuserid);
            if (
                strlen($data->elid) > 40 ||
                    $DB->record_exists('collabwhiteboard_el', ['boardid' => $data->boardid, 'elid' => $data->elid])
            ) {
                return;
            }
        }
        $data->rev = 1 + intdiv($this->restored++, rules::MAX_OPS);
        $DB->insert_record('collabwhiteboard_el', $data);
    }

    /**
     * Brings the revision counter in line and restores the files.
     */
    protected function after_execute() {
        global $DB;
        if ($this->newboardid && $this->restored) {
            $rev = 1 + intdiv($this->restored - 1, rules::MAX_OPS);
            $DB->set_field('collabwhiteboard', 'rev', $rev, ['id' => $this->newboardid]);
        }
        $this->add_related_files('mod_collabwhiteboard', 'intro', null);
        $this->add_related_files('mod_collabwhiteboard', 'media', 'collabwhiteboard');
    }
}
