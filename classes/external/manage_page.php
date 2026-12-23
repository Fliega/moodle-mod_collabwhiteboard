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

namespace mod_collabwhiteboard\external;

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use mod_collabwhiteboard\local\access;
use mod_collabwhiteboard\local\board;

/**
 * Adds, renames, moves, duplicates and deletes pages.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class manage_page extends external_api {
    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'boardid' => new external_value(PARAM_INT, 'Board instance id'),
            'groupid' => new external_value(PARAM_INT, 'Group id, 0 for the shared board'),
            'action' => new external_value(PARAM_ALPHA, 'add, rename, left, right, duplicate, delete'),
            'pageid' => new external_value(PARAM_INT, 'Page id', VALUE_DEFAULT, 0),
            'title' => new external_value(PARAM_TEXT, 'Title', VALUE_DEFAULT, ''),
        ]);
    }

    /**
     * Runs the action and returns the pages.
     *
     * @param int $boardid Board instance id.
     * @param int $groupid Group id.
     * @param string $action Action.
     * @param int $pageid Page id.
     * @param string $title Title.
     * @return array
     */
    public static function execute(int $boardid, int $groupid, string $action, int $pageid = 0, string $title = ''): array {
        global $USER;
        $params = self::validate_parameters(self::execute_parameters(), [
            'boardid' => $boardid, 'groupid' => $groupid, 'action' => $action, 'pageid' => $pageid, 'title' => $title,
        ]);
        $access = access::for_board($params['boardid']);
        $now = time();
        if (
            !$access->draw || ($access->board->locked && !$access->manage) ||
                ($access->board->editmode == \mod_collabwhiteboard\local\rules::MODE_VIEW && !$access->manage)
        ) {
            throw new \moodle_exception('nopagepermission', 'mod_collabwhiteboard');
        }
        $groupid = $access->groupmode === 0 ? 0 : (int) $params['groupid'];
        $current = null;
        if ($params['action'] !== 'add') {
            $current = $access->page($params['pageid'], true);
            $groupid = (int) $current->groupid;
        } else if ($groupid) {
            if (
                !\mod_collabwhiteboard\local\rules::can_access_page(
                    $access->groupmode,
                    $groupid,
                    groups_is_member($groupid, (int) $USER->id),
                    has_capability('moodle/site:accessallgroups', $access->context),
                    true
                )
            ) {
                throw new \moodle_exception('nopagepermission', 'mod_collabwhiteboard');
            }
        }
        $destructive = in_array($params['action'], ['delete', 'rename', 'left', 'right'], true);
        if ($destructive && !$access->manage && $access->board->editmode != \mod_collabwhiteboard\local\rules::MODE_EVERYONE) {
            throw new \moodle_exception('nopagepermission', 'mod_collabwhiteboard');
        }
        $newid = 0;
        switch ($params['action']) {
            case 'add':
                $newid = (int) board::add_page($access->board, $groupid, $params['title'], $now)->id;
                break;
            case 'rename':
                board::rename_page($current, $params['title']);
                break;
            case 'left':
                board::move_page($access->board, $current, -1);
                break;
            case 'right':
                board::move_page($access->board, $current, 1);
                break;
            case 'duplicate':
                $newid = (int) board::duplicate_page($access->board, $current, (int) $USER->id, $now)->id;
                break;
            case 'delete':
                board::delete_page($access->board, $current, $access->manage ? 0 : (int) $USER->id);
                break;
            default:
                throw new \moodle_exception('invalidaction', 'mod_collabwhiteboard');
        }
        $pages = [];
        foreach (board::get_pages($access->board, $groupid, $now) as $page) {
            $pages[] = ['id' => (int) $page->id, 'title' => $page->title];
        }
        return ['pages' => json_encode($pages), 'newid' => $newid];
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'pages' => new external_value(PARAM_RAW, 'JSON list of pages'),
            'newid' => new external_value(PARAM_INT, 'Id of the page that was created, 0 otherwise'),
        ]);
    }
}
