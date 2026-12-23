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
 * Site level settings.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

if ($ADMIN->fulltree) {
    $settings->add(new admin_setting_configtext(
        'mod_collabwhiteboard/pollms',
        get_string('setting_pollms', 'mod_collabwhiteboard'),
        get_string('setting_pollms_desc', 'mod_collabwhiteboard'),
        1500,
        PARAM_INT
    ));
    $settings->add(new admin_setting_configtext(
        'mod_collabwhiteboard/idlepollms',
        get_string('setting_idlepollms', 'mod_collabwhiteboard'),
        get_string('setting_idlepollms_desc', 'mod_collabwhiteboard'),
        8000,
        PARAM_INT
    ));
    $settings->add(new admin_setting_configtext(
        'mod_collabwhiteboard/maxupload',
        get_string('setting_maxupload', 'mod_collabwhiteboard'),
        get_string('setting_maxupload_desc', 'mod_collabwhiteboard'),
        3,
        PARAM_INT
    ));
}
