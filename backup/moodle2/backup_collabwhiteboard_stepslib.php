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
 * Backup structure.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Describes what goes into a backup.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class backup_collabwhiteboard_activity_structure_step extends backup_activity_structure_step {
    /**
     * Defines the structure.
     *
     * @return backup_nested_element
     */
    protected function define_structure() {
        $userinfo = $this->get_setting_value('userinfo');

        $board = new backup_nested_element('collabwhiteboard', ['id'], [
            'name', 'intro', 'introformat', 'editmode', 'background', 'maxelements', 'maxvotes', 'anonymous', 'privatenotes',
            'completionelements', 'timecreated', 'timemodified',
        ]);
        $pages = new backup_nested_element('pages');
        $page = new backup_nested_element('page', ['id'], ['groupid', 'title', 'sortorder', 'timecreated']);
        $elements = new backup_nested_element('elements');
        $element = new backup_nested_element('element', ['id'], [
            'elid', 'type', 'data', 'z', 'userid', 'ver', 'nonce', 'deleted', 'priv', 'locked', 'timecreated', 'timemodified',
        ]);

        $board->add_child($pages);
        $pages->add_child($page);
        $page->add_child($elements);
        $elements->add_child($element);

        $board->set_source_table('collabwhiteboard', ['id' => backup::VAR_ACTIVITYID]);
        $page->set_source_table('collabwhiteboard_page', ['boardid' => backup::VAR_PARENTID], 'sortorder ASC, id ASC');
        if ($userinfo) {
            $element->set_source_sql(
                'SELECT * FROM {collabwhiteboard_el} WHERE pageid = ? AND deleted = 0 ORDER BY id ASC',
                [backup::VAR_PARENTID]
            );
        }
        $page->annotate_ids('group', 'groupid');
        $element->annotate_ids('user', 'userid');
        $board->annotate_files('mod_collabwhiteboard', 'intro', null);
        if ($userinfo) {
            $board->annotate_files('mod_collabwhiteboard', 'media', 'id');
        }
        return $this->prepare_activity_structure($board);
    }
}
