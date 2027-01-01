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
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class board {
    /** @var int Most rows returned by one poll, unless one revision holds more. */
    public const PAGE_LIMIT = 1500;
    /** @var int Bytes after which a poll leaves the rest to the next one. */
    public const BYTE_LIMIT = 4000000;
    /** @var int Seconds after which a person who stopped polling disappears from the board. */
    public const PRESENCE_TTL = 8;
    /** @var int Most pages one group may have. */
    public const MAX_PAGES = 30;
    /** @var int Seconds deletion markers are kept for slow clients. */
    public const TOMBSTONE_TTL = 604800;
    /** @var int Most pictures one person without the manage capability can keep on a board. */
    public const MAX_PICTURES = 100;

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
        $key = ['boardid' => $board->id, 'groupid' => $groupid];
        $pages = $DB->get_records('collabwhiteboard_page', $key, 'sortorder ASC, id ASC');
        if (!$pages) {
            // A whole class can open a new board in the same second, only the first visitor creates the page.
            $pages = self::locked($board, function () use ($DB, $key, $now) {
                if (!$DB->record_exists('collabwhiteboard_page', $key)) {
                    $DB->insert_record('collabwhiteboard_page', (object) ($key + [
                        'title' => get_string('defaultpage', 'mod_collabwhiteboard', 1), 'sortorder' => 1, 'timecreated' => $now,
                    ]));
                }
                return $DB->get_records('collabwhiteboard_page', $key, 'sortorder ASC, id ASC');
            });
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
        return self::locked($board, function () use ($DB, $board, $groupid, $title, $now): stdClass {
            $count = $DB->count_records('collabwhiteboard_page', ['boardid' => $board->id, 'groupid' => $groupid]);
            if ($count >= self::MAX_PAGES) {
                throw new \moodle_exception('toomanypages', 'mod_collabwhiteboard', '', self::MAX_PAGES);
            }
            $last = $DB->get_field_sql(
                'SELECT MAX(sortorder) FROM {collabwhiteboard_page} WHERE boardid = :b AND groupid = :g',
                ['b' => $board->id, 'g' => $groupid]
            );
            $title = self::short($title, 100);
            $id = $DB->insert_record('collabwhiteboard_page', (object) [
                'boardid' => $board->id, 'groupid' => $groupid, 'sortorder' => (int) $last + 1, 'timecreated' => $now,
                'title' => $title === '' ? get_string('defaultpage', 'mod_collabwhiteboard', $count + 1) : $title,
            ]);
            return $DB->get_record('collabwhiteboard_page', ['id' => $id], '*', MUST_EXIST);
        });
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
        $pages = array_values($DB->get_records(
            'collabwhiteboard_page',
            ['boardid' => $board->id, 'groupid' => $page->groupid],
            'sortorder ASC, id ASC'
        ));
        foreach ($pages as $index => $candidate) {
            if ((int) $candidate->id === (int) $page->id) {
                $swap = $index + ($direction < 0 ? -1 : 1);
                if (isset($pages[$swap])) {
                    $DB->set_field('collabwhiteboard_page', 'sortorder', $pages[$swap]->sortorder, ['id' => $page->id]);
                    $DB->set_field('collabwhiteboard_page', 'sortorder', $candidate->sortorder, ['id' => $pages[$swap]->id]);
                    if ((int) $pages[$swap]->sortorder === (int) $candidate->sortorder) {
                        $DB->set_field(
                            'collabwhiteboard_page',
                            'sortorder',
                            $candidate->sortorder + $direction,
                            ['id' => $page->id]
                        );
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
     * @param int $owneronly When set, the page must only hold items of this person.
     */
    public static function delete_page(stdClass $board, stdClass $page, int $owneronly = 0): void {
        self::locked($board, function () use ($board, $page, $owneronly) {
            if ($owneronly && !self::is_own_page($page, $owneronly)) {
                throw new \moodle_exception('pagehasothers', 'mod_collabwhiteboard');
            }
            self::remove_page($board, $page);
        });
    }

    /**
     * Whether a page holds nothing but unlocked, public items of one person and no version somebody else caused.
     * Automatic versions of the scheduled task (user 0) do not count.
     *
     * @param stdClass $page Page record.
     * @param int $userid The person.
     * @return bool
     */
    protected static function is_own_page(stdClass $page, int $userid): bool {
        global $DB;
        return !$DB->record_exists_select(
            'collabwhiteboard_el',
            'pageid = :p AND deleted = 0 AND (locked = 1 OR priv = 1 OR userid <> :u)',
            ['p' => $page->id, 'u' => $userid]
        ) &&
            !$DB->record_exists_select(
                'collabwhiteboard_snap',
                'pageid = :p AND userid <> 0 AND userid <> :u',
                ['p' => $page->id, 'u' => $userid]
            );
    }

    /**
     * Removes a page with everything that belongs to it.
     *
     * @param stdClass $board Board record.
     * @param stdClass $page Page record.
     */
    protected static function remove_page(stdClass $board, stdClass $page): void {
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
        $rows = $DB->get_records_select(
            'collabwhiteboard_el',
            'pageid = :p AND deleted = 0 AND type <> :vote',
            ['p' => $page->id, 'vote' => 'vote'],
            'z ASC, id ASC',
            'id, elid, type, data, z, userid, locked, priv'
        );
        self::require_room($board, count($rows));
        $copy = self::add_page($board, (int) $page->groupid, $page->title . ' 2', $now);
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
     * Refuses an operation that would leave a page incomplete because the board is full.
     *
     * @param stdClass $board Board record.
     * @param int $more Number of items to add.
     */
    protected static function require_room(stdClass $board, int $more): void {
        global $DB;
        $live = $DB->count_records('collabwhiteboard_el', ['boardid' => $board->id, 'deleted' => 0]);
        if ($live + $more > (int) $board->maxelements) {
            throw new \moodle_exception('boardfull', 'mod_collabwhiteboard', '', (int) $board->maxelements);
        }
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
                $fresh = $DB->get_record(
                    'collabwhiteboard',
                    ['id' => $board->id],
                    'id, rev, locked, editmode, privatenotes, maxelements, votingopen, maxvotes',
                    MUST_EXIST
                );
                [$insql, $inparams] = $DB->get_in_or_equal(array_column($ops, 'id'), SQL_PARAMS_NAMED, 'el');
                $existing = $DB->get_records_select(
                    'collabwhiteboard_el',
                    "boardid = :boardid AND elid $insql",
                    ['boardid' => $board->id] + $inparams,
                    '',
                    'elid, id, pageid, userid, ver, nonce, locked, priv, deleted, type'
                );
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
                    if (
                        !rules::can_apply(
                            !empty($caps['draw']),
                            !empty($caps['manage']),
                            (int) $fresh->editmode,
                            !empty($fresh->locked),
                            $row,
                            $userid,
                            $op['t']
                        )
                    ) {
                        $result['rejected'][] = ['id' => $op['id'], 'why' => 'denied'];
                        continue;
                    }
                    if (
                        $op['t'] === 'vote' && !isset($op['u']) &&
                            !self::vote_allowed($fresh, $page, $userid, !empty($caps['manage']), $op, $row)
                    ) {
                        $result['rejected'][] = ['id' => $op['id'], 'why' => 'vote'];
                        continue;
                    }
                    if (empty($caps['manage'])) {
                        // Nobody may push the version so far ahead that others cannot change the item any more.
                        $op['v'] = min($op['v'], ($row !== null ? (int) $row->ver : 0) + rules::MAX_VERSION_STEP);
                    } else if ($row !== null && (int) $row->ver >= rules::MAX_VERSION) {
                        $op['v'] = max($op['v'], (int) $row->ver + 1);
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
     * Whether a person may cast or take back a vote right now.
     *
     * @param stdClass $board Fresh board record with votingopen and maxvotes.
     * @param stdClass $page The page.
     * @param int $userid The voter.
     * @param bool $manage Whether the voter is a teacher.
     * @param array $op Clean operation.
     * @param stdClass|null $row The stored vote, if there is one.
     * @return bool
     */
    protected static function vote_allowed(
        stdClass $board,
        stdClass $page,
        int $userid,
        bool $manage,
        array $op,
        ?stdClass $row
    ): bool {
        global $DB;
        if ($op['x']) {
            return $manage || !empty($board->votingopen);
        }
        if (empty($board->votingopen)) {
            return false;
        }
        if ($row !== null && !$row->deleted) {
            return true;
        }
        return self::count_votes($page, $userid) < (int) $board->maxvotes;
    }

    /**
     * Counts the votes of a person on items that still exist. Nobody can take back a vote on an item that is gone.
     *
     * @param stdClass $page The page.
     * @param int $userid The voter.
     * @return int
     */
    protected static function count_votes(stdClass $page, int $userid): int {
        global $DB;
        $votes = $DB->get_fieldset(
            'collabwhiteboard_el',
            'data',
            ['pageid' => $page->id, 'userid' => $userid, 'type' => 'vote', 'deleted' => 0]
        );
        $targets = array_filter(array_map(static fn(string $data): string => json_decode($data, true)['ta'] ?? '', $votes));
        if (!$targets) {
            return 0;
        }
        $count = 0;
        foreach (array_chunk($targets, 1000) as $chunk) {
            [$insql, $params] = $DB->get_in_or_equal($chunk, SQL_PARAMS_NAMED, 't');
            $count += $DB->count_records_select(
                'collabwhiteboard_el',
                "pageid = :p AND deleted = 0 AND elid $insql",
                ['p' => $page->id] + $params
            );
        }
        return $count;
    }

    /**
     * Makes every open browser load the board again, after items were removed for good.
     *
     * @param int $boardid Board id.
     */
    public static function reload_everywhere(int $boardid): void {
        global $DB;
        self::locked((object) ['id' => $boardid], function () use ($DB, $boardid): void {
            $rev = (int) $DB->get_field('collabwhiteboard', 'rev', ['id' => $boardid], MUST_EXIST) + 1;
            $DB->update_record('collabwhiteboard', (object) ['id' => $boardid, 'rev' => $rev, 'purgedrev' => $rev]);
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
        $sizes = $DB->get_records_select(
            'collabwhiteboard_el',
            $where,
            $params,
            'rev ASC, id ASC',
            'id, rev, ' . $DB->sql_length('data') . ' AS size',
            0,
            self::PAGE_LIMIT + 1
        );
        if (!$sizes) {
            return ['rows' => [], 'more' => false, 'next' => $maxrev];
        }
        // The browser asks for the next part by revision, so a part always ends with a whole one.
        $cut = count($sizes) > self::PAGE_LIMIT;
        $bytes = 0;
        $whole = 0;
        $current = 0;
        foreach ($sizes as $row) {
            if ((int) $row->rev !== $current) {
                $whole = $current;
                $current = (int) $row->rev;
                if ($whole && $bytes > self::BYTE_LIMIT) {
                    $cut = true;
                    break;
                }
            }
            $bytes += (int) $row->size;
        }
        $next = $cut ? ($whole ?: $current) : $maxrev;
        $params['maxrev'] = $next;
        $rows = $DB->get_records_select(
            'collabwhiteboard_el',
            $where,
            $params,
            'rev ASC, id ASC',
            'id, elid, type, data, z, userid, ver, nonce, rev, deleted, priv, locked'
        );
        return ['rows' => array_values($rows), 'more' => $next < $maxrev, 'next' => $next];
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
    public static function sync(
        stdClass $board,
        stdClass $page,
        int $userid,
        array $caps,
        int $since,
        array $rawops,
        ?array $presence,
        array $rawevents,
        int $evsince,
        int $now
    ): array {
        global $DB;
        $manage = !empty($caps['manage']);
        $clean = [];
        $rejected = [];
        $sentids = [];
        foreach (array_slice($rawops, 0, rules::MAX_OPS) as $raw) {
            $sentid = is_array($raw) && isset($raw['id']) && is_string($raw['id']) ? $raw['id'] : '';
            if ($sentid !== '') {
                $raw['id'] = self::swap_voter($sentid, self::pseudonym($board, $userid), $userid);
            }
            $op = rules::clean_op($raw, $userid);
            if ($op === null) {
                $rejected[] = ['id' => substr($sentid, 0, 60), 'why' => 'invalid'];
            } else {
                $sentids[$op['id']] = $sentid;
                $clean[$op['id']] = $op;
            }
        }
        $applied = self::apply_ops($board, $page, $userid, $caps, array_values($clean), $now);
        foreach ($applied['rejected'] as $refused) {
            $rejected[] = ['id' => $sentids[$refused['id']], 'why' => $refused['why']];
        }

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
        $present = self::presence_rows($board, $page, $userid, $now);

        $userids = [$userid => true];
        foreach ($changes['rows'] as $row) {
            $userids[(int) $row->userid] = true;
        }
        foreach ($present as $personid => $unused) {
            $userids[$personid] = true;
        }
        foreach ($events['events'] as $event) {
            $userids[$event['u']] = true;
        }

        // From here on nobody but a teacher may learn who is behind an alias on an anonymous board.
        $people = [];
        foreach ($present as $personid => $data) {
            $people[self::public_id($fresh, $personid, $manage)] = $data;
        }
        foreach ($events['events'] as &$event) {
            $event['u'] = self::public_id($fresh, $event['u'], $manage);
        }
        unset($event);

        $elements = [];
        foreach ($changes['rows'] as $row) {
            $author = self::public_id($fresh, (int) $row->userid, $manage);
            $elid = $row->type === 'vote' ? self::swap_voter($row->elid, (int) $row->userid, $author) : $row->elid;
            $elements[] = [
                'id' => $elid, 't' => $row->type, 'd' => json_decode($row->data), 'z' => (int) $row->z, 'u' => $author,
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
            'users' => (object) self::user_labels($fresh, array_keys($userids), $manage),
            'me' => self::public_id($fresh, $userid, $manage),
            'set' => self::settings_payload($fresh, $manage ? $userid : 0),
        ];
    }

    /**
     * The board settings every client needs on every poll.
     *
     * @param stdClass $board Board record.
     * @param int $managerid The teacher asking, 0 for learners.
     * @return array
     */
    public static function settings_payload(stdClass $board, int $managerid = 0): array {
        return [
            'lk' => (int) $board->locked, 'em' => (int) $board->editmode, 'vo' => (int) $board->votingopen,
            'mv' => (int) $board->maxvotes, 'an' => (int) $board->anonymous, 'pn' => (int) $board->privatenotes,
            'bg' => $board->background,
            'af' => $managerid && $board->anonymous && self::has_others((int) $board->id, $managerid) ? 1 : 0,
        ];
    }

    /**
     * Whether a board holds something of somebody else. Then anonymous mode stays on, else everybody would see the names.
     *
     * @param int $boardid Board id.
     * @param int $userid The teacher who wants to switch it off.
     * @return bool
     */
    public static function has_others(int $boardid, int $userid): bool {
        global $DB;
        return $DB->record_exists_select(
            'collabwhiteboard_el',
            'boardid = :b AND userid <> :u AND userid <> 0 AND deleted = 0',
            ['b' => $boardid, 'u' => $userid]
        );
    }

    /**
     * Switches anonymous mode off, unless the board holds something of somebody else.
     *
     * What others have deleted or what only exists in a version could come back later. It loses its author.
     *
     * @param int $boardid Board id.
     * @param int $userid The teacher.
     * @return bool Whether anonymous mode is off now.
     */
    public static function leave_anonymous(int $boardid, int $userid): bool {
        global $DB;
        return self::locked((object) ['id' => $boardid], function () use ($DB, $boardid, $userid): bool {
            $board = $DB->get_record('collabwhiteboard', ['id' => $boardid], 'id, anonymous, rev', MUST_EXIST);
            if (!$board->anonymous) {
                return true;
            }
            if (self::has_others($boardid, $userid)) {
                return false;
            }
            $transaction = $DB->start_delegated_transaction();
            $DB->delete_records('collabwhiteboard_el', ['boardid' => $boardid, 'deleted' => 1]);
            foreach ($DB->get_fieldset_select('collabwhiteboard_snap', 'id', 'boardid = ?', [$boardid]) as $snapid) {
                $data = json_decode($DB->get_field('collabwhiteboard_snap', 'data', ['id' => $snapid]));
                if (!isset($data->els)) {
                    continue;
                }
                foreach ($data->els as $item) {
                    $author = (int) ($item->u ?? 0);
                    if ($author && $author !== $userid) {
                        $item->u = 0;
                        $item->id = self::swap_voter($item->id, $author, self::pseudonym($board, $author));
                    }
                }
                $DB->set_field('collabwhiteboard_snap', 'data', json_encode($data), ['id' => $snapid]);
            }
            // Browsers that miss the deletion markers load the board again.
            $DB->update_record('collabwhiteboard', (object) ['id' => $boardid, 'anonymous' => 0, 'purgedrev' => $board->rev]);
            $transaction->allow_commit();
            return true;
        });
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
     * Everybody else who is on the pages of the same group right now.
     *
     * @param stdClass $board Board record.
     * @param stdClass $page Page the asking user is on.
     * @param int $userid The asking user, left out.
     * @param int $now Current time.
     * @return array Presence keyed by user id.
     */
    protected static function presence_rows(stdClass $board, stdClass $page, int $userid, int $now): array {
        global $DB;
        $rows = $DB->get_records_sql(
            'SELECT pr.userid, pr.pageid, pr.data
                                        FROM {collabwhiteboard_presence} pr
                                        JOIN {collabwhiteboard_page} p ON p.id = pr.pageid
                                       WHERE pr.boardid = :b AND pr.lastseen > :t AND pr.userid <> :u AND p.groupid = :g',
            ['b' => $board->id, 't' => $now - self::PRESENCE_TTL, 'u' => $userid, 'g' => $page->groupid]
        );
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
    protected static function exchange_events(
        stdClass $board,
        stdClass $page,
        int $userid,
        bool $manage,
        array $raw,
        int $evsince,
        int $now
    ): array {
        global $DB;
        foreach (array_slice($raw, 0, rules::MAX_EVENTS) as $event) {
            $clean = rules::clean_event($event, $manage);
            if ($clean !== null) {
                $DB->insert_record('collabwhiteboard_event', (object) [
                    'boardid' => $board->id, 'pageid' => $page->id, 'userid' => $userid,
                    'type' => $clean['type'], 'data' => $clean['data'], 'timecreated' => $now,
                ]);
            }
        }
        $max = (int) $DB->get_field_sql('SELECT MAX(id) FROM {collabwhiteboard_event} WHERE boardid = :b', ['b' => $board->id]);
        $events = [];
        if ($evsince >= 0) {
            // A summon reaches every page of the group, everything else stays on its page.
            $rows = $DB->get_records_sql(
                'SELECT e.id, e.userid, e.type, e.data
                                            FROM {collabwhiteboard_event} e
                                            JOIN {collabwhiteboard_page} p ON p.id = e.pageid
                                           WHERE e.boardid = :b AND e.id > :since AND e.userid <> :u AND e.timecreated > :t
                                                 AND p.groupid = :g AND (e.pageid = :p OR e.type = :summon)
                                        ORDER BY e.id ASC',
                ['b' => $board->id, 'since' => $evsince, 'u' => $userid, 't' => $now - 30, 'g' => $page->groupid,
                'p' => $page->id,
                'summon' => 'summon'],
                0,
                100
            );
            foreach ($rows as $row) {
                $events[] = ['id' => (int) $row->id, 'u' => (int) $row->userid, 't' => $row->type, 'd' => json_decode($row->data)];
            }
        }
        return ['events' => $events, 'max' => $max];
    }

    /**
     * The id under which a viewer gets to know a person. On anonymous boards learners get a number that cannot be
     * traced back to the account.
     *
     * @param stdClass $board Board record.
     * @param int $userid The person.
     * @param bool $viewerismanager Teachers always get the real id.
     * @return int
     */
    public static function public_id(stdClass $board, int $userid, bool $viewerismanager): int {
        return $userid > 0 && !empty($board->anonymous) && !$viewerismanager ? self::pseudonym($board, $userid) : $userid;
    }

    /**
     * Stable number for a person on one board. It is above every possible user id and still exact in JavaScript.
     *
     * @param stdClass $board Board record.
     * @param int $userid The person.
     * @return int
     */
    protected static function pseudonym(stdClass $board, int $userid): int {
        $hash = hash_hmac('sha256', $board->id . ':' . $userid, self::pseudonym_key());
        return 2 ** 48 + hexdec(substr($hash, 0, 12));
    }

    /**
     * The secret of this site behind the pseudonyms. Created on install and upgrade.
     *
     * @return string
     */
    public static function pseudonym_key(): string {
        $key = (string) get_config('mod_collabwhiteboard', 'pseudonymkey');
        if ($key === '') {
            $key = bin2hex(random_bytes(32));
            set_config('pseudonymkey', $key, 'mod_collabwhiteboard');
        }
        return $key;
    }

    /**
     * Vote ids start with the id of the voter. Replaces that part.
     *
     * @param string $elid Element id.
     * @param int $from Id to look for.
     * @param int $to Id to put in its place.
     * @return string The id, unchanged when it does not start with the voter.
     */
    public static function swap_voter(string $elid, int $from, int $to): string {
        $prefix = 'v' . $from . '_';
        return strpos($elid, $prefix) === 0 ? 'v' . $to . '_' . substr($elid, strlen($prefix)) : $elid;
    }

    /**
     * Names and colours for a set of users. On anonymous boards learners get a friendly alias instead of a name.
     *
     * @param stdClass $board Board record.
     * @param int[] $userids User ids.
     * @param bool $viewerismanager Teachers always see real names.
     * @return array Keyed by the id the viewer gets to see, each with n (name) and c (colour).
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
            $shown = self::public_id($board, $id, $viewerismanager);
            $name = ($hide || !isset($users[$id])) ? rules::alias($shown, (int) $board->id) : fullname($users[$id]);
            $out[$shown] = ['n' => $name, 'c' => rules::colour($shown)];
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
        $rows = $DB->get_records_select(
            'collabwhiteboard_el',
            'pageid = :p AND deleted = 0',
            ['p' => $page->id],
            'z ASC, id ASC',
            'id, elid, type, data, z, userid, locked, priv'
        );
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
        $rows = $DB->get_records(
            'collabwhiteboard_snap',
            ['pageid' => $page->id],
            'timecreated DESC, id DESC',
            'id, name, userid, auto, elcount, timecreated'
        );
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
        $payload = json_decode($snapshot->data, true);
        $items = is_array($payload['els'] ?? null) ? $payload['els'] : [];
        $current = $DB->get_records_select(
            'collabwhiteboard_el',
            'pageid = :p',
            ['p' => $page->id],
            '',
            'elid, ver, deleted, type'
        );
        $ops = [];
        $keep = array_fill_keys(array_column($items, 'id'), true);
        $new = count(array_diff_key($keep, $current));
        // Items go first, so they make room for the ones that come back.
        foreach ($current as $row) {
            if (!$row->deleted && !isset($keep[$row->elid])) {
                $ops[] = ['id' => $row->elid, 't' => $row->type, 'json' => '{}', 'z' => 0, 'v' => (int) $row->ver + 1, 'n' => 0,
                    'x' => 1, 'l' => 0, 'p' => 0];
            }
        }
        if ($new > 0) {
            self::require_room($board, $new - count($ops));
        }
        $name = get_string('beforerestore', 'mod_collabwhiteboard', $snapshot->name);
        self::create_snapshot($board, $page, $userid, $name, true, $now);
        foreach ($items as $item) {
            $ver = isset($current[$item['id']]) ? (int) $current[$item['id']]->ver + 1 : 1;
            $ops[] = ['id' => $item['id'], 't' => $item['t'], 'json' => json_encode(
                $item['d'],
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
            ),
                'z' => (int) $item['z'], 'v' => $ver, 'n' => 0, 'x' => 0, 'l' => (int) ($item['l'] ?? 0),
                        'p' => (int) ($item['p'] ?? 0),
                'u' => (int) ($item['u'] ?? $userid)];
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
        $rows = $DB->get_records_select(
            'collabwhiteboard_el',
            'pageid = :p AND deleted = 0',
            ['p' => $page->id],
            '',
            'elid, ver, type'
        );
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
        $ids = $DB->get_fieldset_select(
            'collabwhiteboard_el',
            'id',
            'pageid = :p AND deleted = 0 AND priv = 1',
            ['p' => $page->id]
        );
        foreach (array_chunk($ids, rules::MAX_OPS) as $chunk) {
            self::locked($board, function () use ($DB, $board, $chunk, $now) {
                $rev = (int) $DB->get_field('collabwhiteboard', 'rev', ['id' => $board->id], MUST_EXIST) + 1;
                [$insql, $params] = $DB->get_in_or_equal($chunk, SQL_PARAMS_NAMED, 'r');
                $DB->execute(
                    "UPDATE {collabwhiteboard_el} SET priv = 0, ver = ver + 1, rev = :rev, timemodified = :t " .
                    "WHERE id $insql",
                    ['rev' => $rev, 't' => $now] + $params
                );
                $DB->update_record('collabwhiteboard', (object) ['id' => $board->id, 'rev' => $rev, 'timemodified' => $now]);
            });
        }
        return count($ids);
    }

    /**
     * Changes board settings. Only known settings with sane values are accepted, and anonymous mode can be fixed.
     *
     * @param stdClass $board Board record.
     * @param array $changes Setting name => value.
     * @param int $now Current time.
     * @return stdClass The updated board.
     */
    public static function update_settings(stdClass $board, array $changes, int $now): stdClass {
        global $DB, $USER;
        $allowed = [
            'locked' => [0, 1], 'editmode' => [0, 1, 2], 'votingopen' => [0, 1], 'anonymous' => [0, 1], 'privatenotes' => [0, 1],
            'background' => ['dots', 'grid', 'lines', 'plain', 'dark'],
        ];
        $update = (object) ['id' => $board->id, 'timemodified' => $now];
        foreach ($changes as $key => $value) {
            if (
                isset($allowed[$key]) && in_array(
                    is_string($value) && ctype_digit($value) ? (int) $value : $value,
                    $allowed[$key],
                    true
                )
            ) {
                $update->$key = is_string($value) && ctype_digit($value) ? (int) $value : $value;
            }
        }
        if (isset($changes['maxvotes']) && is_numeric($changes['maxvotes'])) {
            $update->maxvotes = max(1, min(50, (int) $changes['maxvotes']));
        }
        if (isset($update->anonymous) && !$update->anonymous && !self::leave_anonymous((int) $board->id, (int) $USER->id)) {
            unset($update->anonymous);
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
        return $DB->count_records_select(
            'collabwhiteboard_el',
            'boardid = :b AND userid = :u AND deleted = 0 AND type <> :vote AND type <> :reply',
            ['b' => $boardid, 'u' => $userid, 'vote' => 'vote', 'reply' => 'reply']
        );
    }

    /**
     * Marks the activity as complete for somebody who has added enough. It stays complete if the items are removed later.
     *
     * @param \cm_info|stdClass $cm Course module.
     * @param int $userid User id.
     */
    public static function update_completion($cm, int $userid): void {
        global $CFG;
        require_once($CFG->libdir . '/completionlib.php');
        if ((int) $cm->completion === COMPLETION_TRACKING_AUTOMATIC) {
            (new \completion_info(get_course($cm->course)))->update_state($cm, COMPLETION_COMPLETE, $userid);
        }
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
            $DB->execute(
                'UPDATE {collabwhiteboard} SET purgedrev = :rev WHERE id = :id AND purgedrev < :rev2',
                ['rev' => (int) $row->maxrev, 'id' => $row->boardid, 'rev2' => (int) $row->maxrev]
            );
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
                $changed = $DB->count_records_select(
                    'collabwhiteboard_el',
                    'pageid = :p AND timemodified >= :t',
                    ['p' => $page->id, 't' => $now - $window]
                );
                if ($changed > 0) {
                    self::create_snapshot($board, $page, 0, get_string('autosaved', 'mod_collabwhiteboard'), true, $now);
                    $count++;
                }
            }
        }
        return $count;
    }

    /**
     * Stores a picture for a board.
     *
     * @param stdClass $board Board record.
     * @param \context_module $context Context of the activity.
     * @param int $userid The user placing the picture.
     * @param bool $unlimited True for teachers, who have no limit on the number of pictures.
     * @param string $filename File name.
     * @param string $mimetype Type of the picture.
     * @param string $content The picture.
     */
    public static function store_picture(
        stdClass $board,
        \context_module $context,
        int $userid,
        bool $unlimited,
        string $filename,
        string $mimetype,
        string $content
    ): void {
        self::locked($board, function () use ($board, $context, $userid, $unlimited, $filename, $mimetype, $content) {
            if (!$unlimited && count(self::user_pictures($context, (int) $board->id, $userid)) >= self::MAX_PICTURES) {
                throw new \moodle_exception('toomanypictures', 'mod_collabwhiteboard', '', self::MAX_PICTURES);
            }
            get_file_storage()->create_file_from_string([
                'contextid' => $context->id, 'component' => 'mod_collabwhiteboard', 'filearea' => 'media',
                'itemid' => (int) $board->id, 'filepath' => '/', 'filename' => $filename, 'userid' => $userid,
                'mimetype' => $mimetype,
            ], $content);
        });
    }

    /**
     * The pictures one person placed on a board.
     *
     * @param \context_module $context Context of the activity.
     * @param int $boardid Board id.
     * @param int $userid The person.
     * @return \stored_file[]
     */
    public static function user_pictures(\context_module $context, int $boardid, int $userid): array {
        $files = get_file_storage()->get_area_files($context->id, 'mod_collabwhiteboard', 'media', $boardid, 'id', false);
        return array_filter($files, static fn(\stored_file $file): bool => (int) $file->get_userid() === $userid);
    }

    /**
     * Removes pictures that are neither on a page nor in a saved version. Boards in use are left alone, so that an
     * undo still finds its picture.
     *
     * @param int $now Current time.
     * @return int Number of pictures removed.
     */
    public static function cleanup_pictures(int $now): int {
        global $DB;
        $limit = $now - DAYSECS;
        $fs = get_file_storage();
        $removed = 0;
        $areas = $DB->get_records_sql(
            "SELECT DISTINCT f.contextid, b.id AS boardid
                                         FROM {files} f
                                         JOIN {collabwhiteboard} b ON b.id = f.itemid
                                        WHERE f.component = :component AND f.filearea = :filearea AND f.filename <> :dot
                                              AND f.timecreated < :filelimit AND b.timemodified < :boardlimit",
            ['component' => 'mod_collabwhiteboard', 'filearea' => 'media', 'dot' => '.', 'filelimit' => $limit,
            'boardlimit' => $limit]
        );
        foreach ($areas as $area) {
            $used = [];
            foreach (['collabwhiteboard_el' => " AND type = 'image'", 'collabwhiteboard_snap' => ''] as $table => $where) {
                $rows = $DB->get_recordset_select($table, 'boardid = :b' . $where, ['b' => $area->boardid], '', 'id, data');
                foreach ($rows as $row) {
                    preg_match_all('/"fi":"([^"]+)"/', $row->data, $found);
                    $used += array_flip($found[1]);
                }
                $rows->close();
            }
            $files = $fs->get_area_files($area->contextid, 'mod_collabwhiteboard', 'media', $area->boardid, 'id', false);
            foreach ($files as $file) {
                if ($file->get_timecreated() < $limit && !isset($used[$file->get_filename()])) {
                    $file->delete();
                    $removed++;
                }
            }
        }
        return $removed;
    }

    /**
     * Shortens a string without cutting a multibyte character.
     *
     * @param string $text Text.
     * @param int $max Maximum length.
     * @return string
     */
    public static function short(string $text, int $max): string {
        // Plain text, also "p<0.05": the browser only ever writes it into text nodes.
        $text = trim(preg_replace('/[\x00-\x1F]+/', ' ', $text));
        return function_exists('mb_substr') ? mb_substr($text, 0, $max) : substr($text, 0, $max);
    }
}
