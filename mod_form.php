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
 * The settings form of the activity.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

require_once($CFG->dirroot . '/course/moodleform_mod.php');

/**
 * Settings form of the activity.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class mod_collabwhiteboard_mod_form extends moodleform_mod {
    /**
     * Defines the form.
     */
    public function definition() {
        global $USER;
        $mform = $this->_form;

        $mform->addElement('header', 'general', get_string('general', 'form'));
        $mform->addElement('text', 'name', get_string('name'), ['size' => '64']);
        $mform->setType('name', PARAM_TEXT);
        $mform->addRule('name', null, 'required', null, 'client');
        $mform->addRule('name', get_string('maximumchars', '', 255), 'maxlength', 255, 'client');
        $this->standard_intro_elements();

        $mform->addElement('header', 'boardsettings', get_string('boardsettings', 'mod_collabwhiteboard'));
        $mform->addElement('select', 'editmode', get_string('editmode', 'mod_collabwhiteboard'), [
            0 => get_string('editmode_everyone', 'mod_collabwhiteboard'),
            1 => get_string('editmode_own', 'mod_collabwhiteboard'),
            2 => get_string('editmode_view', 'mod_collabwhiteboard'),
        ]);
        $mform->addHelpButton('editmode', 'editmode', 'mod_collabwhiteboard');
        $mform->setDefault('editmode', 0);

        $mform->addElement('select', 'background', get_string('background', 'mod_collabwhiteboard'), [
            'dots' => get_string('background_dots', 'mod_collabwhiteboard'),
            'grid' => get_string('background_grid', 'mod_collabwhiteboard'),
            'lines' => get_string('background_lines', 'mod_collabwhiteboard'),
            'plain' => get_string('background_plain', 'mod_collabwhiteboard'),
            'dark' => get_string('background_dark', 'mod_collabwhiteboard'),
        ]);
        $mform->setDefault('background', 'dots');

        $mform->addElement('advcheckbox', 'privatenotes', get_string('privatenotes', 'mod_collabwhiteboard'));
        $mform->addHelpButton('privatenotes', 'privatenotes', 'mod_collabwhiteboard');
        $mform->addElement('advcheckbox', 'anonymous', get_string('anonymous', 'mod_collabwhiteboard'));
        $mform->addHelpButton('anonymous', 'anonymous', 'mod_collabwhiteboard');
        if (
            $this->_instance && !empty($this->current->anonymous)
                && \mod_collabwhiteboard\local\board::has_others((int) $this->_instance, (int) $USER->id)
        ) {
            $mform->hardFreeze('anonymous');
            $mform->addElement('static', 'anonymousfixed', '', get_string('js_anonymous_fixed', 'mod_collabwhiteboard'));
        }

        $mform->addElement('text', 'maxvotes', get_string('maxvotes', 'mod_collabwhiteboard'), ['size' => 4]);
        $mform->setType('maxvotes', PARAM_INT);
        $mform->setDefault('maxvotes', 5);
        $mform->addElement('text', 'maxelements', get_string('maxelements', 'mod_collabwhiteboard'), ['size' => 6]);
        $mform->setType('maxelements', PARAM_INT);
        $mform->setDefault('maxelements', 5000);
        $mform->setAdvanced('maxelements');

        $this->standard_coursemodule_elements();
        $this->add_action_buttons();
    }

    /**
     * Adds the completion rule.
     *
     * @return string[] Names of the added elements.
     */
    public function add_completion_rules() {
        $mform = $this->_form;
        // The default completion settings of a course show this form several times, each with its own suffix.
        $suffix = $this->get_suffix();
        $group = [];
        $group[] = $mform->createElement('checkbox', 'completionelementsenabled' . $suffix, '', get_string(
            'completionelements',
            'mod_collabwhiteboard'
        ));
        $group[] = $mform->createElement('text', 'completionelements' . $suffix, '', ['size' => 3]);
        $mform->setType('completionelements' . $suffix, PARAM_INT);
        $mform->addGroup(
            $group,
            'completionelementsgroup' . $suffix,
            get_string('completionelementsgroup', 'mod_collabwhiteboard'),
            [' '],
            false
        );
        $mform->disabledIf('completionelements' . $suffix, 'completionelementsenabled' . $suffix, 'notchecked');
        return ['completionelementsgroup' . $suffix];
    }

    /**
     * Whether the completion rule is switched on in the submitted data.
     *
     * @param array $data Form data.
     * @return bool
     */
    public function completion_rule_enabled($data) {
        $suffix = $this->get_suffix();
        return !empty($data['completionelementsenabled' . $suffix]) && (int) $data['completionelements' . $suffix] > 0;
    }

    /**
     * Fills the completion checkbox from the stored value.
     *
     * @param array $defaultvalues Default values.
     */
    public function data_preprocessing(&$defaultvalues) {
        parent::data_preprocessing($defaultvalues);
        $suffix = $this->get_suffix();
        $defaultvalues['completionelementsenabled' . $suffix] = !empty($defaultvalues['completionelements' . $suffix]) ? 1 : 0;
        if (empty($defaultvalues['completionelements' . $suffix])) {
            $defaultvalues['completionelements' . $suffix] = 1;
        }
    }

    /**
     * Clears the rule when the form is submitted with it disabled.
     *
     * @param stdClass $data Submitted data.
     */
    public function data_postprocessing($data) {
        parent::data_postprocessing($data);
        $suffix = $this->get_suffix();
        if (!empty($data->completionunlocked) && empty($data->{'completionelementsenabled' . $suffix})) {
            $data->{'completionelements' . $suffix} = 0;
        }
    }
}
