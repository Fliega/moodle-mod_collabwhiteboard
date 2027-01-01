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

use stdClass;

/**
 * Loads a board for a web service call and works out what the current user may do with it.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class access {
    /** @var stdClass Board record. */
    public $board;
    /** @var \cm_info|stdClass Course module. */
    public $cm;
    /** @var \context_module Context. */
    public $context;
    /** @var bool May draw. */
    public $draw;
    /** @var bool May manage. */
    public $manage;
    /** @var int Group mode of the activity. */
    public $groupmode;
    /** @var array|null Groups of the current user that take part in the activity, keyed by id. */
    private $owngroups = null;

    /**
     * Loads a board by instance id and checks the user can view it.
     *
     * @param int $boardid Board instance id.
     * @return self
     */
    public static function for_board(int $boardid): self {
        global $DB;
        $self = new self();
        $self->board = $DB->get_record('collabwhiteboard', ['id' => $boardid], '*', MUST_EXIST);
        $self->cm = get_coursemodule_from_instance('collabwhiteboard', $boardid, $self->board->course, false, MUST_EXIST);
        $self->context = \context_module::instance($self->cm->id);
        \core_external\external_api::validate_context($self->context);
        require_capability('mod/collabwhiteboard:view', $self->context);
        $self->draw = has_capability('mod/collabwhiteboard:draw', $self->context);
        $self->manage = has_capability('mod/collabwhiteboard:manage', $self->context);
        $self->groupmode = (int) groups_get_activity_groupmode($self->cm);
        return $self;
    }

    /**
     * Loads a page of this board and checks the user may open it.
     *
     * @param int $pageid Page id.
     * @param bool $forwrite True when the user wants to change something.
     * @return stdClass
     */
    public function page(int $pageid, bool $forwrite = false): stdClass {
        global $DB;
        $page = $DB->get_record('collabwhiteboard_page', ['id' => $pageid, 'boardid' => $this->board->id]);
        if (!$page) {
            throw new \moodle_exception('pagegone', 'mod_collabwhiteboard');
        }
        if (!$this->can_open((int) $page->groupid, $forwrite)) {
            throw new \moodle_exception('nopagepermission', 'mod_collabwhiteboard');
        }
        return $page;
    }

    /**
     * Whether the user may open the pages of a group.
     *
     * @param int $groupid Group id, 0 for the shared pages.
     * @param bool $forwrite True when the user wants to change something.
     * @return bool
     */
    public function can_open(int $groupid, bool $forwrite): bool {
        $all = has_capability('moodle/site:accessallgroups', $this->context);
        return rules::can_access_page($this->groupmode, $groupid, $this->is_in_group($groupid), $all, $forwrite);
    }

    /**
     * Whether the user belongs to a group that takes part in the activity. Groups that only exist for messages, and
     * groups outside of the grouping, do not.
     *
     * @param int $groupid Group id.
     * @return bool
     */
    private function is_in_group(int $groupid): bool {
        global $USER;
        $this->owngroups ??= groups_get_all_groups(
            $this->cm->course,
            (int) $USER->id,
            (int) $this->cm->groupingid,
            'g.id',
            false,
            true
        );
        return isset($this->owngroups[$groupid]);
    }

    /**
     * Whether pages can be added for a group: it has to belong to the course and to take part in the activity.
     *
     * @param int $groupid Group id, 0 for the shared pages.
     * @return bool
     */
    public function is_board_group(int $groupid): bool {
        if ($groupid === 0) {
            return true;
        }
        $groups = groups_get_all_groups($this->cm->course, 0, (int) $this->cm->groupingid, 'g.id', false, true);
        return isset($groups[$groupid]);
    }

    /**
     * The group whose pages the current user sees first.
     *
     * @return int Group id, 0 when the activity has no groups.
     */
    public function default_group(): int {
        if ($this->groupmode === 0) {
            return 0;
        }
        return (int) groups_get_activity_group($this->cm, true);
    }

    /**
     * Capabilities as the array the board layer expects.
     *
     * @return array
     */
    public function caps(): array {
        return ['draw' => $this->draw, 'manage' => $this->manage];
    }
}
