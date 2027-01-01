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
use mod_collabwhiteboard\local\board;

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
     * Writes a text into a new note, as somebody types it.
     *
     * @When /^I write "(?P<text>[^"]*)" on a new note of the whiteboard$/
     * @param string $text
     */
    public function i_write_on_a_new_note(string $text): void {
        $text = json_encode($text);
        $this->execute_script("(function() {
            var board = window.cwbBoard;
            board.ui.edit(board.doc.create('sticky', {x: 400, y: 400, w: 150, h: 150, tx: ''}));
            var field = board.ui.editor.ta;
            field.value = {$text};
            field.dispatchEvent(new Event('input', {bubbles: true}));
        })()");
    }

    /**
     * Checks that a text is on the open page, or is just being written.
     *
     * @Then /^the whiteboard should show the text "(?P<text>[^"]*)"$/
     * @param string $text
     */
    public function the_whiteboard_should_show(string $text): void {
        $text = json_encode($text);
        $this->wait_until("window.cwbBoard.doc.loaded && (window.cwbBoard.doc.list().some(function(item) {
            return item.d.tx === {$text};
        }) || (window.cwbBoard.ui.editor || {ta: {}}).ta.value === {$text})", 'The text is missing');
    }

    /**
     * Ends the login of a person on the server while the board stays open, as after a long break.
     *
     * @When /^the login of "(?P<username>[^"]*)" ends beside the whiteboard$/
     * @param string $username
     */
    public function the_login_ends(string $username): void {
        \core\session\manager::destroy_user_sessions($this->get_user_id_by_identifier($username));
    }

    /**
     * Logs a person in without touching the open board, as in a second tab.
     *
     * @When /^"(?P<username>[^"]*)" logs in again in another tab beside the whiteboard$/
     * @param string $username
     */
    public function logs_in_beside(string $username): void {
        $name = json_encode(rawurlencode($username));
        $this->execute_script(<<<JS
            const request = new XMLHttpRequest();
            const address = M.cfg.wwwroot + '/login/index.php';
            request.open('GET', address, false);
            request.send();
            const token = /name="logintoken" value="(\\w+)"/.exec(request.responseText)[1];
            request.open('POST', address, false);
            request.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');
            request.send('logintoken=' + token + '&username=' + {$name} + '&password=' + {$name});
            JS);
    }

    /**
     * Deletes a page or all items, as another person does at the same time.
     *
     * @When /^somebody deletes (?P<what>the page "[^"]*"|all items) of the board "(?P<name>[^"]*)"$/
     * @param string $what
     * @param string $name
     */
    public function somebody_deletes(string $what, string $name): void {
        global $DB;
        $board = $DB->get_record('collabwhiteboard', ['name' => $name], '*', MUST_EXIST);
        $pages = board::get_pages($board, 0, time());
        if ($what === 'all items') {
            board::clear_page($board, reset($pages), (int) get_admin()->id, time());
            return;
        }
        foreach ($pages as $page) {
            if ($what === 'the page "' . $page->title . '"') {
                board::delete_page($board, $page);
                return;
            }
        }
        throw new ExpectationException('There is no such page', $this->getSession());
    }

    /**
     * Resets the boards of a course.
     *
     * @When /^the boards of the course "(?P<shortname>[^"]*)" are reset$/
     * @param string $shortname
     */
    public function the_boards_are_reset(string $shortname): void {
        global $CFG;
        require_once($CFG->dirroot . '/mod/collabwhiteboard/lib.php');
        collabwhiteboard_reset_userdata((object) ['courseid' => $this->get_course_id($shortname), 'reset_collabwhiteboard' => 1]);
    }

    /**
     * Clicks a button twice, faster than the answer of the server.
     *
     * @When /^I click twice on "(?P<label>[^"]*)" in the whiteboard$/
     * @param string $label
     */
    public function i_click_twice(string $label): void {
        $button = $this->find_button($label);
        $this->execute_js_on_node($button, '{{ELEMENT}}.click(); {{ELEMENT}}.click();');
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
