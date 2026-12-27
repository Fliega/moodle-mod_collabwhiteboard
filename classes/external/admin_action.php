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
 * Teacher actions: lock the board, change who may edit, reveal private notes, clear a page, run a vote.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class admin_action extends external_api {
    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'boardid' => new external_value(PARAM_INT, 'Board instance id'),
            'pageid' => new external_value(PARAM_INT, 'Page id', VALUE_DEFAULT, 0),
            'action' => new external_value(PARAM_ALPHA, 'settings, reveal, clear, clearvotes, clearcomments'),
            'settings' => new external_value(PARAM_RAW, 'JSON settings', VALUE_DEFAULT, '{}'),
        ]);
    }

    /**
     * Runs the action.
     *
     * @param int $boardid Board instance id.
     * @param int $pageid Page id.
     * @param string $action Action.
     * @param string $settings JSON settings.
     * @return array
     */
    public static function execute(int $boardid, int $pageid = 0, string $action = 'settings', string $settings = '{}'): array {
        global $USER;
        $params = self::validate_parameters(self::execute_parameters(), [
            'boardid' => $boardid, 'pageid' => $pageid, 'action' => $action, 'settings' => $settings,
        ]);
        $access = access::for_board($params['boardid']);
        require_capability('mod/collabwhiteboard:manage', $access->context);
        $now = time();
        $revealed = 0;
        switch ($params['action']) {
            case 'settings':
                $changes = json_decode($params['settings'], true);
                $board = board::update_settings($access->board, is_array($changes) ? $changes : [], $now);
                return ['set' => json_encode(board::settings_payload($board, (int) $USER->id)), 'count' => 0];
            case 'reveal':
                $revealed = board::reveal($access->board, $access->page($params['pageid'], true), $now);
                break;
            case 'clear':
                board::clear_page($access->board, $access->page($params['pageid'], true), (int) $USER->id, $now);
                break;
            case 'clearvotes':
                board::clear_page($access->board, $access->page($params['pageid'], true), (int) $USER->id, $now, ['vote']);
                break;
            case 'clearcomments':
                board::clear_page($access->board, $access->page($params['pageid'], true), (int) $USER->id, $now, ['comment',
                        'reply']);
                break;
            default:
                throw new \moodle_exception('invalidaction', 'mod_collabwhiteboard');
        }
        return ['set' => json_encode(board::settings_payload($access->board, (int) $USER->id)), 'count' => $revealed];
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'set' => new external_value(PARAM_RAW, 'JSON board settings'),
            'count' => new external_value(PARAM_INT, 'Number of notes revealed'),
        ]);
    }
}
