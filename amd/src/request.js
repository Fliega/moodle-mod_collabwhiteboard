// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * Calls web services without ever leaving the board.
 *
 * The usual module of Moodle opens the login page as soon as the session has ended. On a board that asks the server every other
 * second, this would throw away the sentence somebody is just writing. Here such a request fails, and the board goes on as soon as
 * the same person has logged in again in another tab.
 *
 * @module     mod_collabwhiteboard/request
 * @copyright  2026 Fliega {@link http://fliega.com}
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Config from 'core/config';

/** @type {string[]} Codes of Moodle for a session that has ended or been replaced. */
const SESSION = ['servicerequireslogin', 'invalidsesskey'];

/** @type {string} Code of a request without a usable answer. */
export const LOST = 'connectionlost';

/** @type {string} Code of a request that needs a new login. */
export const SIGNED_OUT = 'signedout';

const failure = (code) => Object.assign(new Error(code), {errorcode: code});

/**
 * Fetches an address, but not for ever.
 *
 * @param {string} url Address.
 * @param {Object} options Options of fetch.
 * @param {number} limit Milliseconds.
 * @param {Function} read Reads the body, which counts towards the limit as well.
 * @returns {Promise<*>}
 */
const load = async(url, options, limit, read) => {
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), limit);
    try {
        return await read(await window.fetch(url, {credentials: 'same-origin', signal: control.signal, ...options}));
    } catch (e) {
        throw failure(LOST);
    } finally {
        clearTimeout(timer);
    }
};

/**
 * Takes over the key of a new session after a login in another tab.
 *
 * It counts only when the same person has logged in: at a shared computer, nothing may be sent in the name of the next one.
 *
 * @param {string} used Key of the request that has failed.
 * @param {number} limit Milliseconds.
 * @returns {Promise<boolean>} Whether there is a new key.
 */
const renewKey = async(used, limit) => {
    if (Config.sesskey !== used) {
        // Another request has failed at the same time and was quicker.
        return true;
    }
    if (document.hidden) {
        // The person may be logging in in another tab right now. A request with the old session would end the new one.
        return false;
    }
    try {
        const page = await load(window.location.href, {}, limit, (response) => response.text());
        const key = page.match(/"sesskey":"(\w+)"/)?.[1];
        const user = page.match(/"userId":(\d+)/)?.[1];
        if (!key || key === used || Number(user) !== Number(Config.userId)) {
            return false;
        }
        Config.sesskey = key;
        return true;
    } catch (e) {
        return false;
    }
};

const send = async(methodname, args, limit) => {
    const url = `${Config.wwwroot}/lib/ajax/service.php?sesskey=${Config.sesskey}&info=${methodname}`;
    const answer = await load(url, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify([{index: 0, methodname, args}]),
    }, limit, (response) => response.json());
    const result = Array.isArray(answer) ? answer[0] : answer;
    const problem = result?.exception ?? (result?.errorcode ? result : null);
    if (problem) {
        throw Object.assign(new Error(problem.message ?? problem.error), {errorcode: problem.errorcode});
    }
    if (!result || !('data' in result)) {
        throw failure(LOST);
    }
    return result.data;
};

/**
 * Calls one web service function.
 *
 * @param {string} methodname Function.
 * @param {Object} args Arguments.
 * @param {number} limit Milliseconds after which the request counts as lost.
 * @returns {Promise<Object>}
 */
export const request = async(methodname, args, limit) => {
    const used = Config.sesskey;
    try {
        return await send(methodname, args, limit);
    } catch (e) {
        if (!SESSION.includes(e.errorcode)) {
            throw e;
        }
        if (!await renewKey(used, limit)) {
            throw failure(SIGNED_OUT);
        }
        return send(methodname, args, limit);
    }
};
