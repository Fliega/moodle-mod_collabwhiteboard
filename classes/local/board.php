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
 * Database layer of the whiteboard.
 *
 * Every accepted batch of changes gets one new board revision. Clients remember the highest revision they have seen
 * and ask for everything newer, so a poll costs one indexed range query however large the board is.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class board {
    /** @var int Most rows returned by one poll. */
    public const PAGE_LIMIT = 1500;
    /** @var int Seconds after which a person who stopped polling disappears from the board. */
    public const PRESENCE_TTL = 8;
    /** @var int Most pages one group may have. */
    public const MAX_PAGES = 30;
    /** @var int Seconds deletion markers are kept for slow clients. */
    public const TOMBSTONE_TTL = 604800;

    /**
     * Runs a callback while holding the board lock, so revisions are handed out one at a time.
     *
     * @param stdClass $board Board record.
     * @param callable $callback Work to do.
     * @return mixed What the callback returns.
     */
    protected static function locked(stdClass $board, callable $callback) {
        $factory = \core\lock\lock_config::get_lock_factory('mod_collabwhiteboard');
        $lock = $factory->get_lock('board' . $board->id, 10);
        if (!$lock) {
            throw new \moodle_exception('lockfailed', 'mod_collabwhiteboard');
        }
        try {
            return $callback();
        } finally {
            $lock->release();
        }
    }

    /**
     * Returns the pages a group sees, creating the first one when there is none.
     *
     * @param stdClass $board Board record.
     * @param int $groupid Group id, 0 for the shared board.
     * @param int $now Current time.
     * @return stdClass[] Pages in order, keyed by id.
     */
    public static function get_pages(stdClass $board, int $groupid, int $now): array {
        global $DB;
        $pages = $DB->get_records('collabwhiteboard_page', ['boardid' => $board->id, 'groupid' => $groupid],
                'sortorder ASC, id ASC');
        if (!$pages) {
            $id = $DB->insert_record('collabwhiteboard_page', (object) [
                'boardid' => $board->id, 'groupid' => $groupid, 'title' => get_string('defaultpage', 'mod_collabwhiteboard', 1),
                'sortorder' => 1, 'timecreated' => $now,
            ]);
            $pages = $DB->get_records('collabwhiteboard_page', ['id' => $id]);
        }
        return $pages;
    }

    /**
     * Adds a page at the end.
     *
     * @param stdClass $board Board record.
     * @param int $groupid Group id.
     * @param string $title Title.
     * @param int $now Current time.
     * @return stdClass The new page.
     */
    public static function add_page(stdClass $board, int $groupid, string $title, int $now): stdClass {
        global $DB;
        $count = $DB->count_records('collabwhiteboard_page', ['boardid' => $board->id, 'groupid' => $groupid]);
        if ($count >= self::MAX_PAGES) {
            throw new \moodle_exception('toomanypages', 'mod_collabwhiteboard', '', self::MAX_PAGES);
        }
        $last = $DB->get_field_sql('SELECT MAX(sortorder) FROM {collabwhiteboard_page} WHERE boardid = :b AND groupid = :g',
            ['b' => $board->id, 'g' => $groupid]);
        $title = trim($title) === '' ? get_string('defaultpage', 'mod_collabwhiteboard', $count + 1) : self::short($title, 100);
        $id = $DB->insert_record('collabwhiteboard_page', (object) [
            'boardid' => $board->id, 'groupid' => $groupid, 'title' => $title, 'sortorder' => (int) $last + 1,
                    'timecreated' => $now,
        ]);
        return $DB->get_record('collabwhiteboard_page', ['id' => $id], '*', MUST_EXIST);
    }

    /**
     * Renames a page.
     *
     * @param stdClass $page Page record.
     * @param string $title New title.
     */
    public static function rename_page(stdClass $page, string $title): void {
        global $DB;
        $title = self::short($title, 100);
        if ($title !== '') {
            $DB->set_field('collabwhiteboard_page', 'title', $title, ['id' => $page->id]);
        }
    }

    /**
     * Moves a page one place earlier or later.
     *
     * @param stdClass $board Board record.
     * @param stdClass $page Page record.
     * @param int $direction -1 for earlier, 1 for later.
     */
    public static function move_page(stdClass $board, stdClass $page, int $direction): void {
        global $DB;
        $pages = array_values($DB->get_records('collabwhiteboard_page', ['boardid' => $board->id, 'groupid' => $page->groupid],
            'sortorder ASC, id ASC'));
        foreach ($pages as $index => $candidate) {
            if ((int) $candidate->id === (int) $page->id) {
                $swap = $index + ($direction < 0 ? -1 : 1);
                if (isset($pages[$swap])) {
                    $DB->set_field('collabwhiteboard_page', 'sortorder', $pages[$swap]->sortorder, ['id' => $page->id]);
                    $DB->set_field('collabwhiteboard_page', 'sortorder', $candidate->sortorder, ['id' => $pages[$swap]->id]);
                    if ((int) $pages[$swap]->sortorder === (int) $candidate->sortorder) {
                        $DB->set_field('collabwhiteboard_page', 'sortorder', $candidate->sortorder + $direction,
                                ['id' => $page->id]);
                    }
                }
                return;
            }
        }
    }

    /**
     * Deletes a page with everything on it. The last page of a group cannot be deleted.
     *
     * @param stdClass $board Board record.
     * @param stdClass $page Page record.
     */
    public static function delete_page(stdClass $board, stdClass $page): void {
        global $DB;
        if ($DB->count_records('collabwhiteboard_page', ['boardid' => $board->id, 'groupid' => $page->groupid]) < 2) {
            throw new \moodle_exception('lastpage', 'mod_collabwhiteboard');
        }
        $DB->delete_records('collabwhiteboard_el', ['pageid' => $page->id]);
        $DB->delete_records('collabwhiteboard_snap', ['pageid' => $page->id]);
        $DB->delete_records('collabwhiteboard_event', ['pageid' => $page->id]);
        $DB->delete_records('collabwhiteboard_page', ['id' => $page->id]);
    }

    /**
     * Copies a page, giving every element a new id and keeping connectors and groups intact.
     *
     * @param stdClass $board Board record.
     * @param stdClass $page Page to copy.
     * @param int $userid The user copying.
     * @param int $now Current time.
     * @return stdClass The new page.
     */
    public static function duplicate_page(stdClass $board, stdClass $page, int $userid, int $now): stdClass {
        global $DB;
        $copy = self::add_page($board, (int) $page->groupid, $page->title . ' 2', $now);
        $rows = $DB->get_records_select('collabwhiteboard_el', 'pageid = :p AND deleted = 0 AND type <> :vote',
            ['p' => $page->id, 'vote' => 'vote'], 'z ASC, id ASC', 'id, elid, type, data, z, userid, locked, priv');
        $map = [];
        foreach ($rows as $row) {
            $map[$row->elid] = 'c' . bin2hex(random_bytes(8));
        }
        $ops = [];
        foreach ($rows as $row) {
            $data = json_decode($row->data, true);
            $data = is_array($data) ? $data : [];
            foreach (['bs', 'be', 'g', 'pa'] as $key) {
                if (isset($data[$key])) {
                    if (isset($map[$data[$key]])) {
                        $data[$key] = $map[$data[$key]];
                    } else {
                        unset($data[$key]);
                    }
                }
            }
            $ops[] = [
                'id' => $map[$row->elid], 't' => $row->type,
                'json' => $data ? json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : '{}',
                'z' => (int) $row->z, 'v' => 1, 'n' => 0, 'x' => 0, 'l' => (int) $row->locked, 'p' => (int) $row->priv,
                'u' => (int) $row->userid,
            ];
        }
        foreach (array_chunk($ops, rules::MAX_OPS) as $chunk) {
            self::apply_ops($board, $copy, $userid, ['draw' => true, 'manage' => true], $chunk, $now);
        }
        return $copy;
    }

    /**
     * Applies clean operations in one batch under one new revision.
     *
     * @param stdClass $board Board record.
     * @param stdClass $page Page the operations belong to.
     * @param int $userid The user sending them.
     * @param array $caps Keys draw and manage.
     * @param array $ops Clean operations from rules::clean_op().
     * @param int $now Current time.
     * @return array Keys rejected (list of id and reason) and applied (count).
     */
    public static function apply_ops(stdClass $board, stdClass $page, int $userid, array $caps, array $ops, int $now): array {
        global $DB;
        $result = ['rejected' => [], 'applied' => 0];
        if (!$ops) {
            return $result;
        }
        return self::locked($board, function () use ($DB, $board, $page, $userid, $caps, $ops, $now, $result) {
            $transaction = $DB->start_delegated_transaction();
            try {
                $fresh = $DB->get_record('collabwhiteboard', ['id' => $board->id],
                    'id, rev, locked, editmode, privatenotes, maxelements', MUST_EXIST);
                [$insql, $inparams] = $DB->get_in_or_equal(array_column($ops, 'id'), SQL_PARAMS_NAMED, 'el');
                $existing = $DB->get_records_select('collabwhiteboard_el', "boardid = :boardid AND elid $insql",
                    ['boardid' => $board->id] + $inparams, '', 'elid, id, pageid, userid, ver, nonce, locked, priv, deleted, type');
                $live = null;
                $rev = (int) $fresh->rev + 1;
                foreach ($ops as $op) {
                    $row = $existing[$op['id']] ?? null;
                    if ($row !== null && (int) $row->pageid !== (int) $page->id) {
                        $result['rejected'][] = ['id' => $op['id'], 'why' => 'page'];
                        continue;
                    }
                    if ($row !== null && $row->type !== $op['t']) {
                        $result['rejected'][] = ['id' => $op['id'], 'why' => 'type'];
                        continue;
                    }
                    if (!rules::can_apply(!empty($caps['draw']), !empty($caps['manage']), (int) $fresh->editmode,
                            !empty($fresh->locked), $row, $userid, $op['t'])) {
                        $result['rejected'][] = ['id' => $op['id'], 'why' => 'denied'];
                        continue;
                    }
                    if ($row !== null && !rules::wins($op['v'], $op['n'], (int) $row->ver, (int) $row->nonce)) {
                        $result['rejected'][] = ['id' => $op['id'], 'why' => 'stale'];
                        continue;
                    }
                    if ($row === null && !$op['x']) {
                        if ($live === null) {
                            $live = $DB->count_records('collabwhiteboard_el', ['boardid' => $board->id, 'deleted' => 0]);
                        }
                        if ($live >= (int) $fresh->maxelements) {
                            $result['rejected'][] = ['id' => $op['id'], 'why' => 'limit'];
                            continue;
                        }
                        $live++;
                    }
                    $manage = !empty($caps['manage']);
                    $private = $row !== null ? (int) $row->priv : (($fresh->privatenotes && $op['t'] === 'sticky') ? 1 : 0);
                    if ($manage) {
                        $private = $op['p'];
                    }
                    $locked = $manage ? $op['l'] : ($row !== null ? (int) $row->locked : 0);
                    $data = $op['x'] ? '{}' : $op['json'];
                    if ($row === null) {
                        $DB->insert_record('collabwhiteboard_el', (object) [
                            'boardid' => $board->id, 'pageid' => $page->id, 'elid' => $op['id'], 'type' => $op['t'],
                                    'data' => $data,
                            'z' => $op['z'], 'userid' => $op['u'] ?? $userid, 'ver' => $op['v'], 'nonce' => $op['n'], 'rev' => $rev,
                            'deleted' => $op['x'], 'priv' => $private, 'locked' => $locked, 'timecreated' => $now,
                                    'timemodified' => $now,
                        ]);
                    } else {
                        $DB->update_record('collabwhiteboard_el', (object) [
                            'id' => $row->id, 'data' => $data, 'z' => $op['z'], 'ver' => $op['v'], 'nonce' => $op['n'],
                                    'rev' => $rev,
                            'deleted' => $op['x'], 'priv' => $private, 'locked' => $locked, 'timemodified' => $now,
                        ]);
                    }
                    $result['applied']++;
                }
                if ($result['applied'] > 0) {
                    $DB->update_record('collabwhiteboard', (object) ['id' => $board->id, 'rev' => $rev, 'timemodified' => $now]);
                }
                $transaction->allow_commit();
            } catch (\Throwable $e) {
                $transaction->rollback($e);
            }
            return $result;
        });
    }

    /**
     * Returns the elements that changed on a page since a revision.
     *
     * @param stdClass $page Page record.
     * @param int $userid The user asking.
     * @param bool $canmanage Teachers also see private notes.
     * @param int $since Highest revision the client has.
     * @param int $maxrev Highest revision that is committed.
     * @return array Keys rows, more (bool) and next (revision to ask for next time).
     */
    public static function changes(stdClass $page, int $userid, bool $canmanage, int $since, int $maxrev): array {
        global $DB;
        $where = 'pageid = :pageid AND rev > :since AND rev <= :maxrev';
        $params = ['pageid' => $page->id, 'since' => $since, 'maxrev' => $maxrev];
        if ($since === 0) {
            $where .= ' AND deleted = 0';
        }
        if (!$canmanage) {
            $where .= ' AND (priv = 0 OR userid = :uid)';
            $params['uid'] = $userid;
        }
        $rows = array_values($DB->get_records_select('collabwhiteboard_el', $where, $params, 'rev ASC, id ASC',
            'id, elid, type, data, z, userid, ver, nonce, rev, deleted, priv, locked', 0, self::PAGE_LIMIT + 1));
        $more = count($rows) > self::PAGE_LIMIT;
        if ($more) {
            $rows = array_slice($rows, 0, self::PAGE_LIMIT);
            $last = (int) end($rows)->rev;
            $next = $last - 1 > $since ? $last - 1 : $last;
        } else {
            $next = $maxrev;
        }
        return ['rows' => $rows, 'more' => $more, 'next' => $next];
    }

    /**
     * The main call: applies what the client pushed and returns what changed.
     *
     * @param stdClass $board Board record.
     * @param stdClass $page Page the client is looking at.
     * @param int $userid The user.
     * @param array $caps Keys draw and manage.
     * @param int $since Highest revision the client has for this page.
     * @param array $rawops Operations as sent.
     * @param array|null $presence Presence as sent, null when the client is leaving.
     * @param array $rawevents Events as sent.
     * @param int $evsince Highest event id the client has seen, -1 on the first call.
     * @param int $now Current time.
     * @return array
     */
    public static function sync(stdClass $board, stdClass $page, int $userid, array $caps, int $since, array $rawops,
            ?array $presence, array $rawevents, int $evsince, int $now): array {
        global $DB;
        $manage = !empty($caps['manage']);
        $clean = [];
        $rejected = [];
        foreach (array_slice($rawops, 0, rules::MAX_OPS) as $raw) {
            $op = rules::clean_op($raw, $userid);
            if ($op === null) {
                $rejected[] = ['id' => is_array($raw) && isset($raw['id']) && is_string($raw['id']) ? substr($raw['id'], 0,
                        40) : '',
                    'why' => 'invalid'];
            } else {
                $clean[$op['id']] = $op;
            }
        }
        $applied = self::apply_ops($board, $page, $userid, $caps, array_values($clean), $now);
        $rejected = array_merge($rejected, $applied['rejected']);

        $fresh = $DB->get_record('collabwhiteboard', ['id' => $board->id], '*', MUST_EXIST);
        $full = false;
        if ($since > 0 && $since < (int) $fresh->purgedrev) {
            $since = 0;
            $full = true;
        }
        $changes = self::changes($page, $userid, $manage, $since, (int) $fresh->rev);

        if ($presence === null) {
            $DB->delete_records('collabwhiteboard_presence', ['boardid' => $board->id, 'userid' => $userid]);
        } else {
            self::touch_presence($board, $page, $userid, $presence, $now);
        }
        $events = self::exchange_events($board, $page, $userid, $manage, $rawevents, $evsince, $now);
        $people = self::presence_rows($board, $userid, $now);

        $userids = [];
        foreach ($changes['rows'] as $row) {
            $userids[(int) $row->userid] = true;
        }
        foreach ($people as $personid => $unused) {
            $userids[$personid] = true;
        }
        foreach ($events['events'] as $event) {
            $userids[$event['u']] = true;
        }

        $elements = [];
        foreach ($changes['rows'] as $row) {
            $elements[] = [
                'id' => $row->elid, 't' => $row->type, 'd' => json_decode($row->data), 'z' => (int) $row->z,
                        'u' => (int) $row->userid,
                'v' => (int) $row->ver, 'n' => (int) $row->nonce, 'x' => (int) $row->deleted, 'p' => (int) $row->priv,
                'l' => (int) $row->locked, 'r' => (int) $row->rev,
            ];
        }
        $pages = [];
        foreach (self::get_pages($fresh, (int) $page->groupid, $now) as $item) {
            $pages[] = ['id' => (int) $item->id, 'title' => $item->title];
        }
        return [
            'rev' => $changes['next'], 'pages' => $pages, 'more' => $changes['more'], 'full' => $full, 'now' => $now,
            'els' => $elements, 'rej' => $rejected, 'pres' => (object) $people, 'ev' => $events['events'],
                    'evmax' => $events['max'],
            'users' => (object) self::user_labels($board, array_keys($userids), $manage),
            'set' => self::settings_payload($fresh),
        ];
    }

    /**
     * The board settings every client needs on every poll.
     *
     * @param stdClass $board Board record.
     * @return array
     */
    public static function settings_payload(stdClass $board): array {
        return [
            'lk' => (int) $board->locked, 'em' => (int) $board->editmode, 'vo' => (int) $board->votingopen,
            'mv' => (int) $board->maxvotes, 'an' => (int) $board->anonymous, 'pn' => (int) $board->privatenotes,
            'bg' => $board->background,
        ];
    }

    /**
     * Stores the presence of a user.
     *
     * @param stdClass $board Board record.
     * @param stdClass $page Page the user is on.
     * @param int $userid The user.
     * @param array $presence Raw presence.
     * @param int $now Current time.
     */
    protected static function touch_presence(stdClass $board, stdClass $page, int $userid, array $presence, int $now): void {
        global $DB;
        $json = json_encode(rules::clean_presence($presence));
        $row = $DB->get_record('collabwhiteboard_presence', ['boardid' => $board->id, 'userid' => $userid], 'id');
        if ($row) {
            $DB->update_record('collabwhiteboard_presence', (object) [
                'id' => $row->id, 'pageid' => $page->id, 'data' => $json, 'lastseen' => $now,
            ]);
        } else {
            $DB->insert_record('collabwhiteboard_presence', (object) [
                'boardid' => $board->id, 'pageid' => $page->id, 'userid' => $userid, 'data' => $json, 'lastseen' => $now,
            ]);
        }
    }

    /**
     * Everybody else who is on the board right now.
     *
     * @param stdClass $board Board record.
     * @param int $userid The asking user, left out.
     * @param int $now Current time.
     * @return array Presence keyed by user id.
     */
    protected static function presence_rows(stdClass $board, int $userid, int $now): array {
        global $DB;
        $rows = $DB->get_records_select('collabwhiteboard_presence', 'boardid = :b AND lastseen > :t AND userid <> :u',
            ['b' => $board->id, 't' => $now - self::PRESENCE_TTL, 'u' => $userid], '', 'userid, pageid, data, lastseen');
        $out = [];
        foreach ($rows as $row) {
            $data = json_decode($row->data, true);
            $data = is_array($data) ? $data : [];
            $data['pg'] = (int) $row->pageid;
            $out[(int) $row->userid] = $data;
        }
        return $out;
    }

    /**
     * Stores the events a client sent and returns the ones it has not seen.
     *
     * @param stdClass $board Board record.
     * @param stdClass $page Current page.
     * @param int $userid The user.
     * @param bool $manage Whether the user is a teacher.
     * @param array $raw Raw events.
     * @param int $evsince Highest event id seen, -1 on the first call.
     * @param int $now Current time.
     * @return array Keys events and max.
     */
    protected static function exchange_events(stdClass $board, stdClass $page, int $userid, bool $manage, array $raw, int $evsince,
            int $now): array {
        global $DB;
        foreach (array_slice($raw, 0, rules::MAX_EVENTS) as $event) {
            $clean = rules::clean_event($event, $manage);
            if ($clean !== null) {
                $DB->insert_record('collabwhiteboard_event', (object) [
                    'boardid' => $board->id, 'pageid' => $clean['type'] === 'summon' ? 0 : $page->id, 'userid' => $userid,
                    'type' => $clean['type'], 'data' => $clean['data'], 'timecreated' => $now,
                ]);
            }
        }
        $max = (int) $DB->get_field_sql('SELECT MAX(id) FROM {collabwhiteboard_event} WHERE boardid = :b', ['b' => $board->id]);
        $events = [];
        if ($evsince >= 0) {
            $rows = $DB->get_records_select('collabwhiteboard_event',
                'boardid = :b AND id > :since AND userid <> :u AND timecreated > :t AND (pageid = :p OR pageid = :zero)',
                ['b' => $board->id, 'since' => $evsince, 'u' => $userid, 't' => $now - 30, 'p' => $page->id, 'zero' => 0],
                'id ASC', 'id, userid, type, data', 0, 100);
            foreach ($rows as $row) {
                $events[] = ['id' => (int) $row->id, 'u' => (int) $row->userid, 't' => $row->type, 'd' => json_decode($row->data)];
            }
        }
        return ['events' => $events, 'max' => $max];
    }

    /**
     * Names and colours for a set of users. On anonymous boards learners get a friendly alias instead of a name.
     *
     * @param stdClass $board Board record.
     * @param int[] $userids User ids.
     * @param bool $viewerismanager Teachers always see real names.
     * @return array Keyed by user id, each with n (name) and c (colour).
     */
    public static function user_labels(stdClass $board, array $userids, bool $viewerismanager): array {
        global $DB;
        $userids = array_values(array_filter(array_map('intval', $userids)));
        $out = [];
        if (!$userids) {
            return $out;
        }
        $hide = !empty($board->anonymous) && !$viewerismanager;
        $users = [];
        if (!$hide) {
            $fields = implode(',', array_unique(array_merge(['id'], \core_user\fields::for_name()->get_required_fields())));
            [$insql, $params] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'u');
            $users = $DB->get_records_select('user', "id $insql", $params, '', $fields);
        }
        foreach ($userids as $id) {
            $name = ($hide || !isset($users[$id])) ? rules::alias($id, (int) $board->id) : fullname($users[$id]);
            $out[$id] = ['n' => $name, 'c' => rules::colour($id)];
        }
        return $out;
    }

    /**
     * Saves a version of a page.
     *
     * @param stdClass $board Board record.
     * @param stdClass $page Page record.
     * @param int $userid The user saving.
     * @param string $name Name of the version.
     * @param bool $auto True for automatic versions.
     * @param int $now Current time.
     * @return int Snapshot id.
     */
    public static function create_snapshot(stdClass $board, stdClass $page, int $userid, string $name, bool $auto, int $now): int {
        global $DB;
        $rows = $DB->get_records_select('collabwhiteboard_el', 'pageid = :p AND deleted = 0', ['p' => $page->id], 'z ASC, id ASC',
            'id, elid, type, data, z, userid, locked, priv');
        $items = [];
        foreach ($rows as $row) {
            $items[] = ['id' => $row->elid, 't' => $row->type, 'd' => json_decode($row->data), 'z' => (int) $row->z,
                'u' => (int) $row->userid, 'l' => (int) $row->locked, 'p' => (int) $row->priv];
        }
        $id = $DB->insert_record('collabwhiteboard_snap', (object) [
            'boardid' => $board->id, 'pageid' => $page->id, 'name' => self::short($name, 100), 'userid' => $userid,
            'auto' => $auto ? 1 : 0, 'elcount' => count($items), 'data' => json_encode(['v' => 1, 'els' => $items]),
            'timecreated' => $now,
        ]);
        self::prune_snapshots($page, $auto);
        return $id;
    }

    /**
     * Keeps the newest versions only.
     *
     * @param stdClass $page Page record.
     * @param bool $auto Prune automatic or manual versions.
     */
    protected static function prune_snapshots(stdClass $page, bool $auto): void {
        global $DB;
        $keep = $auto ? 24 : 40;
        $ids = $DB->get_fieldset_select('collabwhiteboard_snap', 'id', 'pageid = :p AND auto = :a', ['p' => $page->id,
                'a' => $auto ? 1 : 0]);
        rsort($ids);
        $old = array_slice($ids, $keep);
        if ($old) {
            [$insql, $params] = $DB->get_in_or_equal($old, SQL_PARAMS_NAMED, 's');
            $DB->delete_records_select('collabwhiteboard_snap', "id $insql", $params);
        }
    }

    /**
     * Lists the versions of a page, newest first, without their content.
     *
     * @param stdClass $page Page record.
     * @return array
     */
    public static function list_snapshots(stdClass $page): array {
        global $DB;
        $rows = $DB->get_records('collabwhiteboard_snap', ['pageid' => $page->id], 'timecreated DESC, id DESC',
                'id, name, userid, auto, elcount, timecreated');
        $out = [];
        foreach ($rows as $row) {
            $out[] = ['id' => (int) $row->id, 'name' => $row->name, 'userid' => (int) $row->userid, 'auto' => (int) $row->auto,
                'count' => (int) $row->elcount, 'time' => (int) $row->timecreated];
        }
        return $out;
    }

    /**
     * Puts a page back to a saved version.
     *
     * Everything on the page now is replaced; a safety version of the current state is saved first.
     *
     * @param stdClass $board Board record.
     * @param stdClass $page Page record.
     * @param stdClass $snapshot Snapshot record.
     * @param int $userid The user restoring.
     * @param int $now Current time.
     */
    public static function restore_snapshot(stdClass $board, stdClass $page, stdClass $snapshot, int $userid, int $now): void {
        global $DB;
        self::create_snapshot($board, $page, $userid, get_string('beforerestore', 'mod_collabwhiteboard'), true, $now);
        $payload = json_decode($snapshot->data, true);
        $items = is_array($payload['els'] ?? null) ? $payload['els'] : [];
        $current = $DB->get_records_select('collabwhiteboard_el', 'pageid = :p', ['p' => $page->id], '',
                'elid, ver, deleted, type');
        $ops = [];
        $keep = [];
        foreach ($items as $item) {
            $keep[$item['id']] = true;
            $ver = isset($current[$item['id']]) ? (int) $current[$item['id']]->ver + 1 : 1;
            $ops[] = ['id' => $item['id'], 't' => $item['t'], 'json' => json_encode($item['d'],
                    JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                'z' => (int) $item['z'], 'v' => $ver, 'n' => 0, 'x' => 0, 'l' => (int) ($item['l'] ?? 0),
                        'p' => (int) ($item['p'] ?? 0),
                'u' => (int) ($item['u'] ?? $userid)];
        }
        foreach ($current as $row) {
            if (!$row->deleted && !isset($keep[$row->elid])) {
                $ops[] = ['id' => $row->elid, 't' => $row->type, 'json' => '{}', 'z' => 0, 'v' => (int) $row->ver + 1, 'n' => 0,
                    'x' => 1, 'l' => 0, 'p' => 0];
            }
        }
        $caps = ['draw' => true, 'manage' => true];
        foreach (array_chunk($ops, rules::MAX_OPS) as $chunk) {
            self::apply_ops($board, $page, $userid, $caps, $chunk, $now);
        }
    }

    /**
     * Deletes everything on a page (the elements stay recoverable through versions).
     *
     * @param stdClass $board Board record.
     * @param stdClass $page Page record.
     * @param int $userid The user.
     * @param int $now Current time.
     * @param string[]|null $types Only these types, or null for everything.
     */
    public static function clear_page(stdClass $board, stdClass $page, int $userid, int $now, ?array $types = null): void {
        global $DB;
        self::create_snapshot($board, $page, $userid, get_string('beforeclear', 'mod_collabwhiteboard'), true, $now);
        $rows = $DB->get_records_select('collabwhiteboard_el', 'pageid = :p AND deleted = 0', ['p' => $page->id], '',
                'elid, ver, type');
        $ops = [];
        foreach ($rows as $row) {
            if ($types === null || in_array($row->type, $types, true)) {
                $ops[] = ['id' => $row->elid, 't' => $row->type, 'json' => '{}', 'z' => 0, 'v' => (int) $row->ver + 1, 'n' => 0,
                    'x' => 1, 'l' => 0, 'p' => 0];
            }
        }
        foreach (array_chunk($ops, rules::MAX_OPS) as $chunk) {
            self::apply_ops($board, $page, $userid, ['draw' => true, 'manage' => true], $chunk, $now);
        }
    }

    /**
     * Makes every private note on a page visible to everyone.
     *
     * @param stdClass $board Board record.
     * @param stdClass $page Page record.
     * @param int $now Current time.
     * @return int Number of notes revealed.
     */
    public static function reveal(stdClass $board, stdClass $page, int $now): int {
        global $DB;
        $ids = $DB->get_fieldset_select('collabwhiteboard_el', 'id', 'pageid = :p AND deleted = 0 AND priv = 1',
                ['p' => $page->id]);
        foreach (array_chunk($ids, rules::MAX_OPS) as $chunk) {
            self::locked($board, function () use ($DB, $board, $chunk, $now) {
                $rev = (int) $DB->get_field('collabwhiteboard', 'rev', ['id' => $board->id], MUST_EXIST) + 1;
                [$insql, $params] = $DB->get_in_or_equal($chunk, SQL_PARAMS_NAMED, 'r');
                $DB->execute("UPDATE {collabwhiteboard_el} SET priv = 0, ver = ver + 1, rev = :rev, timemodified = :t " .
                    "WHERE id $insql",
                    ['rev' => $rev, 't' => $now] + $params);
                $DB->update_record('collabwhiteboard', (object) ['id' => $board->id, 'rev' => $rev, 'timemodified' => $now]);
            });
        }
        return count($ids);
    }

    /**
     * Changes board settings. Only known settings with sane values are accepted.
     *
     * @param stdClass $board Board record.
     * @param array $changes Setting name => value.
     * @param int $now Current time.
     * @return stdClass The updated board.
     */
    public static function update_settings(stdClass $board, array $changes, int $now): stdClass {
        global $DB;
        $allowed = [
            'locked' => [0, 1], 'editmode' => [0, 1, 2], 'votingopen' => [0, 1], 'anonymous' => [0, 1], 'privatenotes' => [0, 1],
            'background' => ['dots', 'grid', 'lines', 'plain', 'dark'],
        ];
        $update = (object) ['id' => $board->id, 'timemodified' => $now];
        foreach ($changes as $key => $value) {
            if (isset($allowed[$key]) && in_array(is_string($value) && ctype_digit($value) ? (int) $value : $value,
                    $allowed[$key], true)) {
                $update->$key = is_string($value) && ctype_digit($value) ? (int) $value : $value;
            }
        }
        if (isset($changes['maxvotes']) && is_numeric($changes['maxvotes'])) {
            $update->maxvotes = max(1, min(50, (int) $changes['maxvotes']));
        }
        $DB->update_record('collabwhiteboard', $update);
        return $DB->get_record('collabwhiteboard', ['id' => $board->id], '*', MUST_EXIST);
    }

    /**
     * Counts what a user has added, for the completion rule. Votes and replies do not count.
     *
     * @param int $boardid Board id.
     * @param int $userid User id.
     * @return int
     */
    public static function count_contributions(int $boardid, int $userid): int {
        global $DB;
        return $DB->count_records_select('collabwhiteboard_el',
            'boardid = :b AND userid = :u AND deleted = 0 AND type <> :vote AND type <> :reply',
            ['b' => $boardid, 'u' => $userid, 'vote' => 'vote', 'reply' => 'reply']);
    }

    /**
     * Housekeeping: old deletion markers, stale presence and expired events.
     *
     * @param int $now Current time.
     */
    public static function cleanup(int $now): void {
        global $DB;
        $limit = $now - self::TOMBSTONE_TTL;
        $boards = $DB->get_records_sql('SELECT boardid, MAX(rev) AS maxrev FROM {collabwhiteboard_el}
                                         WHERE deleted = 1 AND timemodified < :t GROUP BY boardid', ['t' => $limit]);
        foreach ($boards as $row) {
            $DB->execute('UPDATE {collabwhiteboard} SET purgedrev = :rev WHERE id = :id AND purgedrev < :rev2',
                ['rev' => (int) $row->maxrev, 'id' => $row->boardid, 'rev2' => (int) $row->maxrev]);
        }
        $DB->delete_records_select('collabwhiteboard_el', 'deleted = 1 AND timemodified < :t', ['t' => $limit]);
        $DB->delete_records_select('collabwhiteboard_presence', 'lastseen < :t', ['t' => $now - 3600]);
        $DB->delete_records_select('collabwhiteboard_event', 'timecreated < :t', ['t' => $now - 300]);
    }

    /**
     * Saves an automatic version of every page that changed since the last run.
     *
     * @param int $now Current time.
     * @param int $window Seconds to look back.
     * @return int Number of versions saved.
     */
    public static function autosnapshot(int $now, int $window = 3700): int {
        global $DB;
        $count = 0;
        $boards = $DB->get_records_select('collabwhiteboard', 'timemodified >= :t', ['t' => $now - $window]);
        foreach ($boards as $board) {
            $pages = $DB->get_records('collabwhiteboard_page', ['boardid' => $board->id]);
            foreach ($pages as $page) {
                $changed = $DB->count_records_select('collabwhiteboard_el', 'pageid = :p AND timemodified >= :t',
                    ['p' => $page->id, 't' => $now - $window]);
                if ($changed > 0) {
                    self::create_snapshot($board, $page, 0, get_string('autosaved', 'mod_collabwhiteboard'), true, $now);
                    $count++;
                }
            }
        }
        return $count;
    }

    /**
     * Shortens a string without cutting a multibyte character.
     *
     * @param string $text Text.
     * @param int $max Maximum length.
     * @return string
     */
    public static function short(string $text, int $max): string {
        $text = trim(strip_tags($text));
        return function_exists('mb_substr') ? mb_substr($text, 0, $max) : substr($text, 0, $max);
    }
}
