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
 * Pure rules for the board. Nothing in here touches the database, so it is cheap to test.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class rules {
    /** @var int Everyone with the draw capability may change anything. */
    public const MODE_EVERYONE = 0;
    /** @var int Learners may only change what they created. */
    public const MODE_OWN = 1;
    /** @var int Only teachers draw; learners may comment and vote. */
    public const MODE_VIEW = 2;

    /** @var int Largest accepted size of one element's data, in bytes. */
    public const MAX_DATA = 48000;
    /** @var int Most operations accepted in one push. */
    public const MAX_OPS = 300;
    /** @var int Most events accepted in one push. */
    public const MAX_EVENTS = 20;
    /** @var int Highest version a client may send. */
    public const MAX_VERSION = 2000000000;
    /** @var int How far one change of a learner may raise the version of an item. */
    public const MAX_VERSION_STEP = 100000;

    /** @var string[] Types that stay usable on a view only board. */
    public const VIEW_ONLY_TYPES = ['comment', 'reply', 'vote'];

    /** @var string[] Event types and whether only teachers may send them. */
    public const EVENTS = ['laser' => false, 'react' => false, 'ping' => false, 'summon' => true];

    /**
     * The fields every drawable element may carry.
     *
     * @return array
     */
    private static function common(): array {
        return [
            'x' => 'n', 'y' => 'n', 'w' => 'n', 'h' => 'n', 'a' => 'n', 'st' => 'c', 'fl' => 'c', 'sw' => 'n',
            'op' => 'i', 'ds' => ['solid', 'dashed', 'dotted'], 'rg' => 'i', 'g' => 'k', 'r' => 'n',
        ];
    }

    /**
     * Allowed fields per element type. Anything else is dropped before it is stored.
     *
     * @return array
     */
    public static function spec(): array {
        $common = self::common();
        $label = ['tx' => 's2000', 'fs' => 'n', 'fa' => ['l', 'c', 'r'], 'ff' => ['sans', 'hand', 'mono', 'serif'], 'tc' => 'c'];
        $shape = $common + $label;
        return [
            'rect' => $shape,
            'ellipse' => $shape,
            'diamond' => $shape,
            'triangle' => $shape,
            'hexagon' => $shape,
            'star' => $shape,
            'line' => $common + ['pts' => 'a200', 'sa' => ['none', 'arrow', 'dot', 'bar'], 'ea' => ['none', 'arrow', 'dot', 'bar'],
                'rt' => ['straight', 'curved', 'elbow'], 'bs' => 'k', 'be' => 'k'],
            'pen' => $common + ['pts' => 'a8000', 'hl' => 'i'],
            'text' => $common + $label + ['bd' => 'i', 'it' => 'i'],
            'sticky' => $common + $label + ['co' => 'c'],
            'image' => $common + ['fi' => 'file', 'nw' => 'n', 'nh' => 'n'],
            'frame' => $common + ['tt' => 's120', 'co' => 'c'],
            'comment' => $common + ['tx' => 's2000', 'rs' => 'i'],
            'reply' => ['pa' => 'k', 'tx' => 's2000'],
            'vote' => ['ta' => 'k'],
            'timer' => $common + ['du' => 'i', 'en' => 'i', 'ps' => 'i', 'lf' => 'i'],
            'emoji' => $common + ['ch' => 's16', 'fs' => 'n'],
            'link' => $common + ['ur' => 'url', 'tt' => 's200'],
        ];
    }

    /**
     * Cleans one value according to its rule.
     *
     * @param mixed $value Raw value.
     * @param string|array $rule Rule from the spec.
     * @return mixed Clean value, or null when the value is not acceptable.
     */
    private static function clean_value($value, $rule) {
        if (is_array($rule)) {
            return (is_string($value) && in_array($value, $rule, true)) ? $value : null;
        }
        switch ($rule[0]) {
            case 'n':
                return (is_int($value) || is_float($value)) && is_finite((float) $value) ?
                    max(-1000000.0, min(1000000.0, round((float) $value, 2))) : null;
            case 'i':
                return (is_int($value) || is_float($value) || is_bool($value)) ? (int) max(-4000000000, min(
                    4000000000,
                    $value
                )) : null;
            case 'c':
                return (is_string($value) && preg_match('/^(#[0-9a-fA-F]{3,8}|transparent|none)$/', $value)) ? $value : null;
            case 'a':
                $max = (int) substr($rule, 1);
                if (!is_array($value) || count($value) > $max) {
                    return null;
                }
                $out = [];
                foreach ($value as $number) {
                    if (!(is_int($number) || is_float($number)) || !is_finite((float) $number)) {
                        return null;
                    }
                    $out[] = max(-1000000.0, min(1000000.0, round((float) $number, 1)));
                }
                return $out;
            case 's':
                if (!is_string($value)) {
                    return null;
                }
                // Plain text, also "a < b": the client only ever writes it into text nodes.
                $text = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $value));
                $max = (int) substr($rule, 1);
                return function_exists('mb_substr') ? mb_substr($text, 0, $max) : substr($text, 0, $max);
            case 'f':
                return (is_string($value) && preg_match('/^[A-Za-z0-9_.\-]{1,80}$/', $value)) ? $value : null;
            case 'u':
                return (is_string($value) && strlen($value) <= 500 && preg_match(
                    '#^https?://[^\s<>"\']+$#i',
                    $value
                )) ? $value : null;
            default:
                return (is_string($value) && preg_match('/^[a-z0-9_:\-]{1,40}$/', $value)) ? $value : null;
        }
    }

    /**
     * Cleans the data array of an element. Unknown keys are dropped.
     *
     * @param string $type Element type.
     * @param mixed $data Data sent by the client.
     * @return array|null Clean data, or null when the type is unknown or the data is not an object.
     */
    public static function clean_data(string $type, $data): ?array {
        $spec = self::spec();
        if (!isset($spec[$type]) || !is_array($data)) {
            return null;
        }
        $clean = [];
        foreach ($spec[$type] as $key => $rule) {
            if (!array_key_exists($key, $data)) {
                continue;
            }
            $value = self::clean_value($data[$key], is_string($rule) && in_array($rule, ['file'], true) ? 'f' : (
                $rule === 'url' ? 'u' : $rule));
            if ($value !== null) {
                $clean[$key] = $value;
            }
        }
        return $clean;
    }

    /**
     * Validates and cleans one operation sent by a client.
     *
     * An operation is: id (element id), t (type), d (data), z (stacking order), v (version), n (nonce),
     * x (1 when deleted), l (1 when locked), p (1 when private).
     *
     * @param mixed $op Raw operation.
     * @param int $userid The user sending it.
     * @return array|null Clean operation, or null when it must be refused.
     */
    public static function clean_op($op, int $userid): ?array {
        if (!is_array($op) || !isset($op['id'], $op['t'])) {
            return null;
        }
        $id = self::clean_value($op['id'], 'k');
        $type = is_string($op['t']) ? $op['t'] : '';
        if ($id === null || !isset(self::spec()[$type])) {
            return null;
        }
        if ($type === 'vote' && strpos($id, 'v' . $userid . '_') !== 0) {
            return null;
        }
        $deleted = !empty($op['x']) ? 1 : 0;
        $data = self::clean_data($type, $op['d'] ?? []);
        if ($data === null) {
            return null;
        }
        if ($type === 'vote' && !$deleted && $id !== 'v' . $userid . '_' . ($data['ta'] ?? '')) {
            return null;
        }
        $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false || strlen($json) > self::MAX_DATA) {
            return null;
        }
        if ($data === []) {
            $json = '{}';
        }
        return [
            'id' => $id,
            't' => $type,
            'json' => $json,
            'z' => (int) max(0, min(9000000000000000, $op['z'] ?? 0)),
            'v' => (int) max(0, min(self::MAX_VERSION, $op['v'] ?? 0)),
            'n' => (int) max(0, min(2000000000, $op['n'] ?? 0)),
            'x' => $deleted,
            'l' => !empty($op['l']) ? 1 : 0,
            'p' => !empty($op['p']) ? 1 : 0,
        ];
    }

    /**
     * Decides whether an incoming version replaces the stored one. Higher version wins; on a tie the higher nonce wins,
     * so every server and client reaches the same answer.
     *
     * @param int $newver Incoming version.
     * @param int $newnonce Incoming nonce.
     * @param int $oldver Stored version.
     * @param int $oldnonce Stored nonce.
     * @return bool
     */
    public static function wins(int $newver, int $newnonce, int $oldver, int $oldnonce): bool {
        return $newver > $oldver || ($newver === $oldver && $newnonce > $oldnonce);
    }

    /**
     * Whether the user may apply an operation.
     *
     * @param bool $candraw Has the draw capability.
     * @param bool $canmanage Has the manage capability.
     * @param int $editmode Board edit mode.
     * @param bool $boardlocked Board is locked.
     * @param object|null $existing Stored element (needs userid and locked), null for a new element.
     * @param int $userid The user.
     * @param string $type Element type of the operation.
     * @return bool
     */
    public static function can_apply(
        bool $candraw,
        bool $canmanage,
        int $editmode,
        bool $boardlocked,
        ?object $existing,
        int $userid,
        string $type
    ): bool {
        if ($canmanage) {
            return true;
        }
        if (!$candraw || $boardlocked) {
            return false;
        }
        if ($editmode === self::MODE_VIEW && !in_array($type, self::VIEW_ONLY_TYPES, true)) {
            return false;
        }
        if ($existing !== null) {
            if (!empty($existing->locked)) {
                return false;
            }
            if (($editmode !== self::MODE_EVERYONE || $type === 'vote') && (int) $existing->userid !== $userid) {
                return false;
            }
        }
        return true;
    }

    /**
     * Whether a user may open a page that belongs to a group.
     *
     * @param int $groupmode Moodle group mode of the activity (0 none, 1 separate, 2 visible).
     * @param int $pagegroup Group of the page, 0 for everyone.
     * @param bool $ismember The user belongs to that group.
     * @param bool $canaccessall The user has the access all groups capability.
     * @param bool $forwrite True when the user wants to change something.
     * @return bool
     */
    public static function can_access_page(
        int $groupmode,
        int $pagegroup,
        bool $ismember,
        bool $canaccessall,
        bool $forwrite
    ): bool {
        if ($pagegroup === 0 || $groupmode === 0 || $canaccessall) {
            return true;
        }
        if ($groupmode === 1) {
            return $ismember;
        }
        return $forwrite ? $ismember : true;
    }

    /**
     * A stable, friendly alias used instead of names on anonymous boards.
     *
     * @param int $userid The user.
     * @param int $boardid The board.
     * @return string
     */
    public static function alias(int $userid, int $boardid): string {
        $adjectives = ['Curious', 'Bright', 'Quiet', 'Swift', 'Brave', 'Calm', 'Clever', 'Gentle', 'Lively', 'Steady', 'Witty',
                'Sunny'];
        $animals = ['Otter', 'Falcon', 'Fox', 'Heron', 'Lynx', 'Panda', 'Robin', 'Badger', 'Gecko', 'Koala', 'Marten', 'Swan'];
        $seed = abs(crc32($boardid . ':' . $userid));
        return $adjectives[$seed % count($adjectives)] . ' ' . $animals[intdiv($seed, 12) % count($animals)];
    }

    /**
     * A colour for a user, the same on every client.
     *
     * @param int $userid The user.
     * @return string Hex colour.
     */
    public static function colour(int $userid): string {
        $palette = ['#e5484d', '#f76b15', '#d6a30b', '#30a46c', '#12a594', '#0091ff', '#6e56cf', '#d6409f', '#8b6e4e', '#5b6b7a'];
        return $palette[abs($userid) % count($palette)];
    }

    /**
     * A place on the board.
     *
     * @param int|float|string $value Number as sent.
     * @return float
     */
    private static function coordinate($value): float {
        return round(max(-1000000.0, min(1000000.0, (float) $value)), 1);
    }

    /**
     * Cleans the presence data a client sends.
     *
     * @param mixed $presence Raw presence.
     * @return array
     */
    public static function clean_presence($presence): array {
        if (!is_array($presence)) {
            return [];
        }
        $out = [];
        foreach (['x', 'y'] as $key) {
            if (isset($presence[$key]) && is_numeric($presence[$key])) {
                $out[$key] = self::coordinate($presence[$key]);
            }
        }
        if (isset($presence['tool']) && is_string($presence['tool']) && preg_match('/^[a-z]{1,12}$/', $presence['tool'])) {
            $out['tool'] = $presence['tool'];
        }
        foreach (['hand', 'present', 'idle'] as $key) {
            if (!empty($presence[$key])) {
                $out[$key] = 1;
            }
        }
        if (isset($presence['view']) && is_array($presence['view'])) {
            $view = [];
            foreach (['x', 'y', 'z'] as $key) {
                $view[$key] = isset($presence['view'][$key]) && is_numeric($presence['view'][$key]) ?
                    round(max(-1000000, min(1000000, (float) $presence['view'][$key])), 3) : 0;
            }
            $out['view'] = $view;
        }
        if (isset($presence['trail']) && is_array($presence['trail'])) {
            $trail = [];
            foreach (array_slice($presence['trail'], 0, 12) as $sample) {
                if (
                    is_array($sample) && count($sample) === 3 && is_numeric($sample[0]) && is_numeric($sample[1]) &&
                        is_numeric($sample[2])
                ) {
                    $trail[] = [(int) $sample[0], self::coordinate($sample[1]), self::coordinate($sample[2])];
                }
            }
            $out['trail'] = $trail;
        }
        return $out;
    }

    /**
     * Cleans one event sent by a client.
     *
     * @param mixed $event Raw event.
     * @param bool $canmanage Whether the sender is a teacher.
     * @return array|null Event with type and data (JSON), or null when refused.
     */
    public static function clean_event($event, bool $canmanage): ?array {
        if (!is_array($event) || !isset($event['t']) || !is_string($event['t']) || !array_key_exists($event['t'], self::EVENTS)) {
            return null;
        }
        if (self::EVENTS[$event['t']] && !$canmanage) {
            return null;
        }
        $data = [];
        $source = is_array($event['d'] ?? null) ? $event['d'] : [];
        if ($event['t'] === 'react') {
            $data['ch'] = self::clean_value($source['ch'] ?? '', 's16');
        }
        foreach (['x', 'y'] as $key) {
            if (isset($source[$key]) && is_numeric($source[$key])) {
                $data[$key] = self::coordinate($source[$key]);
            }
        }
        if ($event['t'] === 'laser' && isset($source['pts']) && is_array($source['pts'])) {
            $pts = [];
            foreach (array_slice($source['pts'], 0, 40) as $sample) {
                if (
                    is_array($sample) && count($sample) === 3 && is_numeric($sample[0]) && is_numeric($sample[1]) &&
                        is_numeric($sample[2])
                ) {
                    $pts[] = [(int) $sample[0], self::coordinate($sample[1]), self::coordinate($sample[2])];
                }
            }
            $data['pts'] = $pts;
        }
        if ($event['t'] === 'summon' && isset($source['view']) && is_array($source['view'])) {
            $data['view'] = self::clean_presence(['view' => $source['view']])['view'] ?? [];
            $data['pg'] = (int) ($source['pg'] ?? 0);
        }
        return ['type' => $event['t'], 'data' => json_encode($data)];
    }
}
