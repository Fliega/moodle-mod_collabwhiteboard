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
 * Lists, saves, restores and deletes saved versions of a page.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class snapshots extends external_api {
    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'boardid' => new external_value(PARAM_INT, 'Board instance id'),
            'pageid' => new external_value(PARAM_INT, 'Page id'),
            'action' => new external_value(PARAM_ALPHA, 'list, save, restore, delete'),
            'snapshotid' => new external_value(PARAM_INT, 'Snapshot id', VALUE_DEFAULT, 0),
            'name' => new external_value(PARAM_TEXT, 'Name for a new version', VALUE_DEFAULT, ''),
        ]);
    }

    /**
     * Runs the action and returns the list of versions.
     *
     * @param int $boardid Board instance id.
     * @param int $pageid Page id.
     * @param string $action Action.
     * @param int $snapshotid Snapshot id.
     * @param string $name Name.
     * @return array
     */
    public static function execute(int $boardid, int $pageid, string $action, int $snapshotid = 0, string $name = ''): array {
        global $DB, $USER;
        $params = self::validate_parameters(self::execute_parameters(), [
            'boardid' => $boardid, 'pageid' => $pageid, 'action' => $action, 'snapshotid' => $snapshotid, 'name' => $name,
        ]);
        $access = access::for_board($params['boardid']);
        $page = $access->page($params['pageid'], $params['action'] !== 'list');
        $now = time();
        if ($params['action'] === 'save') {
            require_capability('mod/collabwhiteboard:manage', $access->context);
            $label = trim($params['name']) === '' ? userdate($now, get_string(
                'strftimedatetimeshort',
                'langconfig'
            )) : $params['name'];
            board::create_snapshot($access->board, $page, (int) $USER->id, $label, false, $now);
        } else if ($params['action'] === 'restore' || $params['action'] === 'delete') {
            require_capability('mod/collabwhiteboard:manage', $access->context);
            $snapshot = $DB->get_record(
                'collabwhiteboard_snap',
                ['id' => $params['snapshotid'], 'pageid' => $page->id],
                '*',
                MUST_EXIST
            );
            if ($params['action'] === 'restore') {
                board::restore_snapshot($access->board, $page, $snapshot, (int) $USER->id, $now);
            } else {
                $DB->delete_records('collabwhiteboard_snap', ['id' => $snapshot->id]);
            }
        } else if ($params['action'] !== 'list') {
            throw new \moodle_exception('invalidaction', 'mod_collabwhiteboard');
        }
        $list = board::list_snapshots($page);
        $labels = board::user_labels($access->board, array_column($list, 'userid'), $access->manage);
        foreach ($list as &$item) {
            $item['userid'] = board::public_id($access->board, (int) $item['userid'], $access->manage);
            $item['by'] = $item['userid'] ? ($labels[$item['userid']]['n'] ?? '') : '';
        }
        return ['list' => json_encode($list)];
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'list' => new external_value(PARAM_RAW, 'JSON list of versions'),
        ]);
    }
}
