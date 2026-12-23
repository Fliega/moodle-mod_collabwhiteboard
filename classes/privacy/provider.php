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

namespace mod_collabwhiteboard\privacy;

use core_privacy\local\metadata\collection;
use core_privacy\local\request\approved_contextlist;
use core_privacy\local\request\approved_userlist;
use core_privacy\local\request\contextlist;
use core_privacy\local\request\userlist;
use core_privacy\local\request\writer;
use mod_collabwhiteboard\local\board;

/**
 * Privacy provider: what the whiteboard stores about people and how to export or delete it.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class provider implements
    \core_privacy\local\metadata\provider,
    \core_privacy\local\request\core_userlist_provider,
    \core_privacy\local\request\plugin\provider {
    /**
     * Describes the stored data.
     *
     * @param collection $collection Collection to add to.
     * @return collection
     */
    public static function get_metadata(collection $collection): collection {
        $collection->add_database_table('collabwhiteboard_el', [
            'userid' => 'privacy:metadata:el:userid',
            'type' => 'privacy:metadata:el:type',
            'data' => 'privacy:metadata:el:data',
            'timecreated' => 'privacy:metadata:el:timecreated',
            'timemodified' => 'privacy:metadata:el:timemodified',
        ], 'privacy:metadata:el');
        $collection->add_database_table('collabwhiteboard_presence', [
            'userid' => 'privacy:metadata:presence:userid',
            'data' => 'privacy:metadata:presence:data',
            'lastseen' => 'privacy:metadata:presence:lastseen',
        ], 'privacy:metadata:presence');
        $collection->add_database_table('collabwhiteboard_event', [
            'userid' => 'privacy:metadata:event:userid',
            'type' => 'privacy:metadata:event:type',
            'timecreated' => 'privacy:metadata:event:timecreated',
        ], 'privacy:metadata:event');
        $collection->add_database_table('collabwhiteboard_snap', [
            'userid' => 'privacy:metadata:snap:userid',
            'name' => 'privacy:metadata:snap:name',
            'data' => 'privacy:metadata:snap:data',
            'timecreated' => 'privacy:metadata:snap:timecreated',
        ], 'privacy:metadata:snap');
        $collection->add_subsystem_link('core_files', [], 'privacy:metadata:files');
        return $collection;
    }

    /**
     * Contexts that hold data of the user.
     *
     * @param int $userid User id.
     * @return contextlist
     */
    public static function get_contexts_for_userid(int $userid): contextlist {
        global $DB;
        $contextlist = new contextlist();
        $sql = "SELECT DISTINCT ctx.id
                  FROM {context} ctx
                  JOIN {course_modules} cm ON cm.id = ctx.instanceid AND ctx.contextlevel = :contextlevel
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                  JOIN {collabwhiteboard} b ON b.id = cm.instance
                 WHERE EXISTS (SELECT 1 FROM {collabwhiteboard_el} e WHERE e.boardid = b.id AND e.userid = :u1)
                    OR EXISTS (SELECT 1 FROM {collabwhiteboard_snap} s WHERE s.boardid = b.id AND s.userid = :u2)
                    OR EXISTS (SELECT 1 FROM {collabwhiteboard_snap} d WHERE d.boardid = b.id AND " .
                        $DB->sql_like('d.data', ':pattern') . ")
                    OR EXISTS (SELECT 1 FROM {files} f WHERE f.contextid = ctx.id AND f.component = :component
                                      AND f.filearea = :filearea AND f.filename <> :dot AND f.userid = :u3)";
        $contextlist->add_from_sql($sql, ['contextlevel' => CONTEXT_MODULE, 'modname' => 'collabwhiteboard', 'u1' => $userid,
            'u2' => $userid, 'u3' => $userid, 'pattern' => '%"u":' . $userid . ',%', 'component' => 'mod_collabwhiteboard',
            'filearea' => 'media', 'dot' => '.']);
        return $contextlist;
    }

    /**
     * Users with data in a context.
     *
     * @param userlist $userlist User list to add to.
     */
    public static function get_users_in_context(userlist $userlist) {
        global $DB;
        $context = $userlist->get_context();
        if (!$context instanceof \context_module) {
            return;
        }
        $params = ['contextid' => $context->id, 'modname' => 'collabwhiteboard', 'contextlevel' => CONTEXT_MODULE];
        $from = "FROM {context} ctx
                 JOIN {course_modules} cm ON cm.id = ctx.instanceid AND ctx.contextlevel = :contextlevel
                 JOIN {modules} m ON m.id = cm.module AND m.name = :modname";
        $userlist->add_from_sql('userid', "SELECT e.userid $from JOIN {collabwhiteboard_el} e ON e.boardid = cm.instance
                                            WHERE ctx.id = :contextid AND e.userid > 0", $params);
        $userlist->add_from_sql('userid', "SELECT s.userid $from JOIN {collabwhiteboard_snap} s ON s.boardid = cm.instance
                                            WHERE ctx.id = :contextid AND s.userid > 0", $params);
        $userlist->add_from_sql(
            'userid',
            "SELECT f.userid FROM {files} f
                                            WHERE f.contextid = :contextid AND f.component = :component AND f.filearea = :filearea
                                                  AND f.filename <> :dot AND f.userid > 0",
            ['contextid' => $context->id, 'component' => 'mod_collabwhiteboard', 'filearea' => 'media', 'dot' => '.']
        );
        $cm = get_coursemodule_from_id('collabwhiteboard', $context->instanceid);
        if ($cm) {
            $userids = [];
            $snapshots = $DB->get_recordset('collabwhiteboard_snap', ['boardid' => $cm->instance], '', 'id, data');
            foreach ($snapshots as $snapshot) {
                foreach (json_decode($snapshot->data, true)['els'] ?? [] as $item) {
                    $userids[(int) ($item['u'] ?? 0)] = true;
                }
            }
            $snapshots->close();
            unset($userids[0]);
            $userlist->add_users(array_keys($userids));
        }
    }

    /**
     * Exports what a user added to the boards.
     *
     * @param approved_contextlist $contextlist Approved contexts.
     */
    public static function export_user_data(approved_contextlist $contextlist) {
        global $DB;
        $userid = $contextlist->get_user()->id;
        foreach ($contextlist->get_contexts() as $context) {
            if (!$context instanceof \context_module) {
                continue;
            }
            $cm = get_coursemodule_from_id('collabwhiteboard', $context->instanceid);
            if (!$cm) {
                continue;
            }
            $rows = $DB->get_records(
                'collabwhiteboard_el',
                ['boardid' => $cm->instance, 'userid' => $userid, 'deleted' => 0],
                'id ASC',
                'id, type, data, timecreated, timemodified'
            );
            $items = [];
            foreach ($rows as $row) {
                $items[] = ['type' => $row->type, 'content' => json_decode($row->data),
                        'created' => \core_privacy\local\request\transform::datetime($row->timecreated),
                    'modified' => \core_privacy\local\request\transform::datetime($row->timemodified)];
            }
            $versions = [];
            $snapshots = $DB->get_records('collabwhiteboard_snap', ['boardid' => $cm->instance], 'id ASC');
            foreach ($snapshots as $snapshot) {
                $own = array_filter(
                    json_decode($snapshot->data, true)['els'] ?? [],
                    static fn(array $item): bool => (int) ($item['u'] ?? 0) === (int) $userid
                );
                if ($own || (int) $snapshot->userid === (int) $userid) {
                    $versions[] = ['name' => $snapshot->name,
                        'created' => \core_privacy\local\request\transform::datetime($snapshot->timecreated),
                        'items' => array_map(
                            static fn(array $item): array => ['type' => $item['t'], 'content' => $item['d']],
                            array_values($own)
                        )];
                }
            }
            $subcontext = [get_string('modulenameplural', 'mod_collabwhiteboard')];
            $writer = writer::with_context($context);
            $writer->export_data($subcontext, (object) ['items' => $items, 'versions' => $versions]);
            foreach (board::user_pictures($context, (int) $cm->instance, (int) $userid) as $picture) {
                $writer->export_file($subcontext, $picture);
            }
        }
    }

    /**
     * Deletes everything in a context.
     *
     * @param \context $context The context.
     */
    public static function delete_data_for_all_users_in_context(\context $context) {
        global $DB;
        if (!$context instanceof \context_module) {
            return;
        }
        $cm = get_coursemodule_from_id('collabwhiteboard', $context->instanceid);
        if ($cm) {
            foreach (
                ['collabwhiteboard_el', 'collabwhiteboard_presence', 'collabwhiteboard_event',
                    'collabwhiteboard_snap'] as $table
            ) {
                $DB->delete_records($table, ['boardid' => $cm->instance]);
            }
            $DB->set_field('collabwhiteboard', 'rev', 0, ['id' => $cm->instance]);
            $DB->set_field('collabwhiteboard', 'purgedrev', 0, ['id' => $cm->instance]);
            get_file_storage()->delete_area_files($context->id, 'mod_collabwhiteboard', 'media');
        }
    }

    /**
     * Deletes what one user added in the approved contexts.
     *
     * @param approved_contextlist $contextlist Approved contexts.
     */
    public static function delete_data_for_user(approved_contextlist $contextlist) {
        global $DB;
        $userid = $contextlist->get_user()->id;
        foreach ($contextlist->get_contexts() as $context) {
            if (!$context instanceof \context_module) {
                continue;
            }
            $cm = get_coursemodule_from_id('collabwhiteboard', $context->instanceid);
            if ($cm) {
                self::delete_user_rows($context, (int) $cm->instance, (int) $userid);
            }
        }
    }

    /**
     * Deletes what several users added in one context.
     *
     * @param approved_userlist $userlist Approved users.
     */
    public static function delete_data_for_users(approved_userlist $userlist) {
        $context = $userlist->get_context();
        if (!$context instanceof \context_module) {
            return;
        }
        $cm = get_coursemodule_from_id('collabwhiteboard', $context->instanceid);
        if ($cm) {
            foreach ($userlist->get_userids() as $userid) {
                self::delete_user_rows($context, (int) $cm->instance, (int) $userid);
            }
        }
    }

    /**
     * Removes the rows and pictures of one user from one board, also from the saved versions. The versions they saved
     * stay but lose the name.
     *
     * @param \context_module $context Context of the activity.
     * @param int $boardid Board id.
     * @param int $userid User id.
     */
    protected static function delete_user_rows(\context_module $context, int $boardid, int $userid): void {
        global $DB;
        $DB->delete_records('collabwhiteboard_el', ['boardid' => $boardid, 'userid' => $userid]);
        $DB->delete_records('collabwhiteboard_presence', ['boardid' => $boardid, 'userid' => $userid]);
        $DB->delete_records('collabwhiteboard_event', ['boardid' => $boardid, 'userid' => $userid]);
        $DB->set_field('collabwhiteboard_snap', 'userid', 0, ['boardid' => $boardid, 'userid' => $userid]);
        $snapshots = $DB->get_records_select(
            'collabwhiteboard_snap',
            'boardid = :b AND ' . $DB->sql_like('data', ':pattern'),
            ['b' => $boardid, 'pattern' => '%"u":' . $userid . ',%'],
            '',
            'id'
        );
        foreach (array_keys($snapshots) as $id) {
            $payload = json_decode($DB->get_field('collabwhiteboard_snap', 'data', ['id' => $id], MUST_EXIST));
            $payload->els = array_values(array_filter($payload->els, static fn($item): bool => (int) ($item->u ?? 0) !== $userid));
            $DB->update_record('collabwhiteboard_snap', (object) [
                'id' => $id, 'data' => json_encode($payload), 'elcount' => count($payload->els),
            ]);
        }
        foreach (board::user_pictures($context, $boardid, $userid) as $picture) {
            $picture->delete();
        }
    }
}
