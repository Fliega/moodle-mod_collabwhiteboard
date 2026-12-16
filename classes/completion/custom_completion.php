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

namespace mod_collabwhiteboard\completion;


use core_completion\activity_custom_completion;
use mod_collabwhiteboard\local\board;

/**
 * The learner completes the activity by adding a number of items to the board.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class custom_completion extends activity_custom_completion {
    /**
     * Completion state of one rule.
     *
     * @param string $rule Rule name.
     * @return int COMPLETION_COMPLETE or COMPLETION_INCOMPLETE.
     */
    public function get_state(string $rule): int {
        $this->validate_rule($rule);
        $needed = (int) ($this->cm->customdata['customcompletionrules']['completionelements'] ?? 0);
        $have = board::count_contributions((int) $this->cm->instance, (int) $this->userid);
        return $have >= $needed ? COMPLETION_COMPLETE : COMPLETION_INCOMPLETE;
    }

    /**
     * Rules this activity defines.
     *
     * @return array
     */
    public static function get_defined_custom_rules(): array {
        return ['completionelements'];
    }

    /**
     * Text shown next to the rule.
     *
     * @return array
     */
    public function get_custom_rule_descriptions(): array {
        $needed = $this->cm->customdata['customcompletionrules']['completionelements'] ?? 0;
        return ['completionelements' => get_string('completiondetail:elements', 'mod_collabwhiteboard', $needed)];
    }

    /**
     * Order in which rules are shown.
     *
     * @return array
     */
    public function get_sort_order(): array {
        return ['completionview', 'completionelements'];
    }
}
