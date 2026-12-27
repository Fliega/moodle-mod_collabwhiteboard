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

// NOTE: no MOODLE_INTERNAL test here, this file may be required by behat before including /config.php.

require_once(__DIR__ . '/../../../../lib/behat/behat_base.php');

use Behat\Mink\Exception\ExpectationException;

/**
 * Steps for Behat scenarios. The board is a canvas, so most of them work with the board object of the page.
 *
 * @package    mod_collabwhiteboard
 * @category   test
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class behat_mod_collabwhiteboard extends behat_base {
    /**
     * Waits until the board has loaded the open page.
     *
     * @Given /^the whiteboard is ready$/
     */
    public function the_whiteboard_is_ready(): void {
        $this->wait_until('window.cwbBoard && window.cwbBoard.doc && window.cwbBoard.doc.loaded', 'The board did not load');
    }

    /**
     * Places sticky notes.
     *
     * @When /^I put (?P<count>\d+) notes? on the whiteboard$/
     * @param int $count
     */
    public function i_put_notes(int $count): void {
        $this->execute_script("(function() {
            var doc = window.cwbBoard.doc;
            doc.begin();
            for (var i = 0; i < {$count}; i++) {
                doc.create('sticky', {x: i % 40 * 170, y: Math.floor(i / 40) * 170, w: 150, h: 150, tx: 'Note ' + i});
            }
            doc.end();
        })()");
    }

    /**
     * Checks the number of items on the open page.
     *
     * @Then /^the whiteboard should have (?P<count>\d+) items?$/
     * @param int $count
     */
    public function the_whiteboard_should_have(int $count): void {
        $this->wait_until("window.cwbBoard.doc.loaded && window.cwbBoard.doc.count() === {$count}", "There are not {$count} items");
    }

    /**
     * Waits until the server has all changes.
     *
     * @Then /^the whiteboard should be saved$/
     */
    public function the_whiteboard_should_be_saved(): void {
        $this->wait_until('!window.cwbBoard.hasUnsent()', 'Changes were not sent', 60);
    }

    /**
     * Draws one stroke that never ends, as somebody who fills an area does.
     *
     * @When /^I draw a very long stroke on the whiteboard$/
     */
    public function i_draw_a_long_stroke(): void {
        $this->run_in_page("(function() {
            var board = window.cwbBoard;
            var box = board.canvas.getBoundingClientRect();
            var send = function(type, x, y) {
                board.canvas.dispatchEvent(new PointerEvent(type, {bubbles: true, clientX: box.left + x, clientY: box.top + y,
                    pointerId: 1, button: 0, buttons: 1, pointerType: 'mouse', isPrimary: true}));
            };
            // Only pointers that exist can be captured, and the number of the mouse differs between browsers.
            board.canvas.setPointerCapture = function() {};
            board.setTool('pen');
            send('pointerdown', 300, 200);
            for (var i = 0; i < 6000; i++) {
                send('pointermove', 300 + 150 * Math.sin(i / 3) + i % 50, 200 + 100 * Math.cos(i / 4));
            }
            send('pointerup', 300, 200);
        })()");
    }

    /**
     * Checks that every stroke still has its points.
     *
     * @Then /^the strokes on the whiteboard should have at least (?P<count>\d+) points together$/
     * @param int $count
     */
    public function the_strokes_should_have_points(int $count): void {
        $this->wait_until("window.cwbBoard.doc.loaded && window.cwbBoard.doc.list().filter(function(item) {
            return item.t === 'pen';
        }).reduce(function(sum, item) {
            return sum + (item.d.pts || []).length / 2;
        }, 0) >= {$count}", 'Points are missing');
    }

    /**
     * Changes how the server treats the regular requests of the board. An ignored request gets no answer at all.
     *
     * @Given /^the server (?P<state>answers|refuses|ignores) (?:the next request of )?the whiteboard$/
     * @param string $state
     */
    public function the_server_treats(string $state): void {
        $this->run_in_page("(function() {
            window.cwbServer = '{$state}';
            if (window.cwbPatched) {
                return;
            }
            window.cwbPatched = true;
            var ask = window.fetch;
            var open = XMLHttpRequest.prototype.open;
            var send = XMLHttpRequest.prototype.send;
            var isBoard = function(url) {
                return /collabwhiteboard_sync/.test(String(url));
            };
            window.fetch = function(resource, options) {
                var signal = options && options.signal || resource.signal;
                if (window.cwbServer === 'answers' || !isBoard(resource.url || resource)) {
                    return ask.apply(this, arguments);
                }
                return new Promise(function(resolve, reject) {
                    if (window.cwbServer === 'refuses') {
                        reject(new TypeError('Failed to fetch'));
                        return;
                    }
                    window.cwbServer = 'answers';
                    if (signal) {
                        signal.addEventListener('abort', function() {
                            reject(signal.reason);
                        });
                    }
                });
            };
            XMLHttpRequest.prototype.open = function(method, url) {
                this.cwbIsBoard = isBoard(url);
                return open.apply(this, arguments);
            };
            XMLHttpRequest.prototype.send = function() {
                if (window.cwbServer === 'answers' || !this.cwbIsBoard) {
                    send.apply(this, arguments);
                } else if (window.cwbServer === 'refuses') {
                    this.dispatchEvent(new ProgressEvent('error'));
                } else {
                    window.cwbServer = 'answers';
                }
            };
        })()");
    }

    /**
     * Removes all items for good, as the task for old markers does, and sets the limit of the board.
     *
     * @Given /^the board "(?P<name>[^"]*)" is empty and has room for (?P<count>\d+) items$/
     * @param string $name
     * @param int $count
     */
    public function the_board_has_room(string $name, int $count): void {
        global $DB;
        $id = $DB->get_field('collabwhiteboard', 'id', ['name' => $name], MUST_EXIST);
        $DB->delete_records('collabwhiteboard_el', ['boardid' => $id]);
        $DB->set_field('collabwhiteboard', 'maxelements', $count, ['id' => $id]);
    }

    /**
     * Runs code as a script of the page. Firefox keeps code of the test driver apart from the page, also what it replaces there.
     *
     * @param string $code JavaScript
     */
    private function run_in_page(string $code): void {
        $this->execute_script('
            const script = document.createElement("script");
            script.textContent = ' . json_encode($code) . ';
            document.head.append(script);
            script.remove();');
    }

    /**
     * Waits for a condition in the page.
     *
     * @param string $condition JavaScript expression
     * @param string $message Message if it does not become true
     * @param int $seconds Longest time to wait
     */
    private function wait_until(string $condition, string $message, int $seconds = 20): void {
        if (!$this->getSession()->wait($seconds * 1000, "!!({$condition})")) {
            throw new ExpectationException($message, $this->getSession());
        }
    }
}
