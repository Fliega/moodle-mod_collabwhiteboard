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

namespace mod_collabwhiteboard\local;

/**
 * Builds the configuration object the browser app reads from a data attribute.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class client {
    /**
     * Strings the browser needs, taken from the language pack by prefix.
     *
     * @return array
     */
    public static function strings(): array {
        $all = get_string_manager()->load_component_strings('mod_collabwhiteboard', current_language());
        $out = [];
        foreach ($all as $key => $value) {
            if (strpos($key, 'js_') === 0) {
                $out[substr($key, 3)] = $value;
            }
        }
        return $out;
    }

    /**
     * Configuration for the board page.
     *
     * @param access $access Loaded board access.
     * @param int $groupid Group whose pages are shown.
     * @param int $now Current time.
     * @return array
     */
    public static function config(access $access, int $groupid, int $now): array {
        global $USER, $CFG;
        $pages = [];
        foreach (board::get_pages($access->board, $groupid, $now) as $page) {
            $pages[] = ['id' => (int) $page->id, 'title' => $page->title];
        }
        $me = board::public_id($access->board, (int) $USER->id, $access->manage);
        $poll = (int) get_config('mod_collabwhiteboard', 'pollms');
        $idle = (int) get_config('mod_collabwhiteboard', 'idlepollms');
        // With visible groups people look at the boards of other groups, but only change their own.
        $own = $access->can_open($groupid, true);
        return [
            'boardid' => (int) $access->board->id,
            'cmid' => (int) $access->cm->id,
            'groupid' => $groupid,
            'name' => format_string($access->board->name, true, ['escape' => false]),
            'pages' => $pages,
            'me' => [
                'id' => $me,
                'name' => $access->board->anonymous && !$access->manage ? rules::alias($me, (int) $access->board->id) :
                    fullname($USER),
                'color' => rules::colour($me),
            ],
            'caps' => ['draw' => $access->draw && $own, 'manage' => $access->manage && $own,
                'export' => has_capability('mod/collabwhiteboard:export', $access->context)],
            'set' => board::settings_payload($access->board, $access->manage ? (int) $USER->id : 0),
            'pollms' => max(1000, min(5000, $poll ?: 1500)),
            'idlepollms' => max(3000, min(30000, $idle ?: 8000)),
            'maxupload' => max(1, (int) get_config('mod_collabwhiteboard', 'maxupload') ?: 3),
            'mediaurl' => \moodle_url::make_pluginfile_url(
                $access->context->id,
                'mod_collabwhiteboard',
                'media',
                (int) $access->board->id,
                '/',
                ''
            )->out(false),
            'now' => $now,
            'maxelements' => (int) $access->board->maxelements,
            'groupmode' => $access->groupmode,
            'strings' => self::strings(),
        ];
    }
}
