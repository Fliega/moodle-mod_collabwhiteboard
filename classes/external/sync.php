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
 * Pushes local changes and pulls everything that changed since the last call. One request per tick.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class sync extends external_api {
    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'boardid' => new external_value(PARAM_INT, 'Board instance id'),
            'pageid' => new external_value(PARAM_INT, 'Page id'),
            'since' => new external_value(PARAM_INT, 'Highest revision seen for this page'),
            'ops' => new external_value(PARAM_RAW, 'JSON list of operations', VALUE_DEFAULT, '[]'),
            'presence' => new external_value(PARAM_RAW, 'JSON presence, empty string when leaving', VALUE_DEFAULT, '{}'),
            'events' => new external_value(PARAM_RAW, 'JSON list of events', VALUE_DEFAULT, '[]'),
            'evsince' => new external_value(PARAM_INT, 'Highest event id seen, -1 on the first call', VALUE_DEFAULT, -1),
        ]);
    }

    /**
     * Runs one sync.
     *
     * @param int $boardid Board instance id.
     * @param int $pageid Page id.
     * @param int $since Highest revision seen.
     * @param string $ops JSON operations.
     * @param string $presence JSON presence.
     * @param string $events JSON events.
     * @param int $evsince Highest event id seen.
     * @return array
     */
    public static function execute(
        int $boardid,
        int $pageid,
        int $since,
        string $ops = '[]',
        string $presence = '{}',
        string $events = '[]',
        int $evsince = -1
    ): array {
        global $USER;
        $params = self::validate_parameters(self::execute_parameters(), [
            'boardid' => $boardid, 'pageid' => $pageid, 'since' => $since, 'ops' => $ops, 'presence' => $presence,
            'events' => $events, 'evsince' => $evsince,
        ]);
        $access = access::for_board($params['boardid']);
        $caps = $access->caps();
        $hasops = $params['ops'] !== '[]' && $params['ops'] !== '';
        $page = $access->page($params['pageid'], $hasops);
        if (strlen($params['ops']) > 900000 || strlen($params['presence']) > 4000 || strlen($params['events']) > 20000) {
            throw new \moodle_exception('toolarge', 'mod_collabwhiteboard');
        }
        $payload = $params['presence'] === '' ? null : self::decode($params['presence']);
        $takespart = $access->draw && $access->can_open((int) $page->groupid, true);
        if ($payload !== null && !$takespart) {
            $payload['hand'] = 0;
        }
        $changes = self::decode($params['ops']);
        if ($hasops && !$changes) {
            // The browser would take its changes for saved.
            throw new \moodle_exception('invalidaction', 'mod_collabwhiteboard');
        }
        $result = board::sync(
            $access->board,
            $page,
            (int) $USER->id,
            $caps,
            max(0, $params['since']),
            $changes,
            $payload,
            $takespart ? self::decode($params['events']) : [],
            $params['evsince'],
            time()
        );
        if ($hasops && $access->board->completionelements > 0) {
            board::update_completion($access->cm, (int) $USER->id);
        }
        return ['json' => json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PARTIAL_OUTPUT_ON_ERROR)];
    }

    /**
     * Reads a list or an object. Half of an emoji, as left over when a browser cuts a text, does not make the rest unreadable.
     *
     * @param string $json JSON.
     * @return array Empty when it cannot be read.
     */
    private static function decode(string $json): array {
        $value = json_decode($json, true);
        if (json_last_error() === JSON_ERROR_UTF16) {
            $json = preg_replace_callback(
                '/\\\\(?:u(?:d[89ab][0-9a-f]{2}\\\\ud[c-f][0-9a-f]{2}|(d[89a-f][0-9a-f]{2})|)|[^u])/i',
                static fn(array $found): string => isset($found[1]) ? '\ufffd' : $found[0],
                $json
            );
            $value = json_decode((string) $json, true);
        }
        return is_array($value) ? $value : [];
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'json' => new external_value(PARAM_RAW, 'JSON result'),
        ]);
    }
}
