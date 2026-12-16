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
 * Stores a picture dropped or pasted onto the board.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class upload_media extends external_api {
    /** @var string[] Accepted picture types and the extension each is stored with. */
    public const TYPES = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/gif' => 'gif', 'image/webp' => 'webp'];

    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'boardid' => new external_value(PARAM_INT, 'Board instance id'),
            'data' => new external_value(PARAM_RAW, 'Base64 encoded picture'),
        ]);
    }

    /**
     * Stores the picture.
     *
     * @param int $boardid Board instance id.
     * @param string $data Base64 picture.
     * @return array
     */
    public static function execute(int $boardid, string $data): array {
        global $USER;
        $params = self::validate_parameters(self::execute_parameters(), ['boardid' => $boardid, 'data' => $data]);
        $access = access::for_board($params['boardid']);
        if (!$access->draw || ($access->board->locked && !$access->manage) ||
                ($access->board->editmode == \mod_collabwhiteboard\local\rules::MODE_VIEW && !$access->manage)) {
            throw new \moodle_exception('nopagepermission', 'mod_collabwhiteboard');
        }
        $maxbytes = (int) get_config('mod_collabwhiteboard', 'maxupload') * 1048576;
        $binary = base64_decode(preg_replace('#^data:[^,]*,#', '', $params['data']), true);
        if ($binary === false || $binary === '' || strlen($binary) > max(1048576, $maxbytes)) {
            throw new \moodle_exception('badupload', 'mod_collabwhiteboard');
        }
        $info = @getimagesizefromstring($binary);
        if (!$info || !isset(self::TYPES[$info['mime']]) || $info[0] > 8000 || $info[1] > 8000) {
            throw new \moodle_exception('badupload', 'mod_collabwhiteboard');
        }
        $name = bin2hex(random_bytes(10)) . '.' . self::TYPES[$info['mime']];
        get_file_storage()->create_file_from_string([
            'contextid' => $access->context->id, 'component' => 'mod_collabwhiteboard', 'filearea' => 'media',
            'itemid' => (int) $access->board->id, 'filepath' => '/', 'filename' => $name, 'userid' => (int) $USER->id,
            'mimetype' => $info['mime'],
        ], $binary);
        return ['file' => $name, 'width' => (int) $info[0], 'height' => (int) $info[1]];
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'file' => new external_value(PARAM_FILE, 'Stored file name'),
            'width' => new external_value(PARAM_INT, 'Width in pixels'),
            'height' => new external_value(PARAM_INT, 'Height in pixels'),
        ]);
    }
}
