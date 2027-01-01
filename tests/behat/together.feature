@mod @mod_collabwhiteboard @javascript
Feature: Several people and an interrupted login on a whiteboard
  In order to work together
  As a teacher or a learner
  I need a board that stays in order whatever others do

  Background:
    Given the following "users" exist:
      | username       | firstname | lastname   |
      | annaschmidtke  | Anna      | Schmidtke  |
      | jonasweberling | Jonas     | Weberling  |
      | lenafischbach  | Lena      | Fischbach  |
    And the following "courses" exist:
      | fullname            | shortname | enablecompletion |
      | Statistics & Design | SD        | 1                |
    And the following "course enrolments" exist:
      | user           | course | role           |
      | annaschmidtke  | SD     | editingteacher |
      | jonasweberling | SD     | student        |
      | lenafischbach  | SD     | student        |
    And the following "groups" exist:
      | name | course | idnumber |
      | Red  | SD     | RED      |
      | Blue | SD     | BLUE     |
    And the following "group members" exist:
      | user           | group |
      | jonasweberling | RED   |
      | lenafischbach  | BLUE  |
    And the following "activities" exist:
      | activity         | name          | course | idnumber | groupmode |
      | collabwhiteboard | Ideas & Plans | SD     | cw1      | 0         |
      | collabwhiteboard | Team boards   | SD     | cw2      | 2         |

  Scenario: A learner goes on writing after the login has ended
    Given I am on the "Ideas & Plans" "collabwhiteboard activity" page logged in as "jonasweberling"
    And the whiteboard is ready
    And I put 1 notes on the whiteboard
    And the whiteboard should be saved
    When the login of "jonasweberling" ends beside the whiteboard
    And I write "A sentence that took me a while" on a new note of the whiteboard
    Then I should see "You are no longer logged in"
    And the whiteboard should show the text "A sentence that took me a while"
    When "jonasweberling" logs in again in another tab beside the whiteboard
    Then the whiteboard should be saved
    When I reload the page
    And the whiteboard is ready
    Then the whiteboard should show the text "A sentence that took me a while"
    And the whiteboard should have 2 items

  Scenario: A page disappears while a learner works on it
    Given I am on the "Ideas & Plans" "collabwhiteboard activity" page logged in as "jonasweberling"
    And the whiteboard is ready
    And I click on "Add page" "button"
    And I should see "Page 2" in the "[role='tab'][aria-selected='true']" "css_element"
    When somebody deletes the page "Page 2" of the board "Ideas & Plans"
    Then I should see "Somebody has deleted this page."
    And I should see "Page 1" in the "[role='tab'][aria-selected='true']" "css_element"
    When I put 2 notes on the whiteboard
    Then the whiteboard should be saved
    And I should not see "Page 2" in the "[role='tablist']" "css_element"

  Scenario: The note in which I am writing is deleted by somebody else
    Given I am on the "Ideas & Plans" "collabwhiteboard activity" page logged in as "jonasweberling"
    And the whiteboard is ready
    And I write "Half a thought" on a new note of the whiteboard
    And the whiteboard should be saved
    When somebody deletes all items of the board "Ideas & Plans"
    Then I should see "Your text is now in a new item"
    And the whiteboard should have 1 items
    And the whiteboard should show the text "Half a thought"

  Scenario: With visible groups a learner looks at the board of another group but changes only the own one
    Given I am on the "Team boards" "collabwhiteboard activity" page logged in as "lenafischbach"
    And the whiteboard is ready
    And I put 3 notes on the whiteboard
    And the whiteboard should be saved
    When I am on the "Team boards" "collabwhiteboard activity" page logged in as "jonasweberling"
    And the whiteboard is ready
    Then the whiteboard should have 0 items
    And "Add page" "button" should exist
    When I select "Blue" from the "Visible groups" singleselect
    And the whiteboard is ready
    Then the whiteboard should have 3 items
    And "Add page" "button" should not exist
    When I select "Red" from the "Visible groups" singleselect
    And the whiteboard is ready
    And I put 1 notes on the whiteboard
    Then the whiteboard should be saved

  Scenario: A course reset reaches a board that is still open
    Given I am on the "Ideas & Plans" "collabwhiteboard activity" page logged in as "jonasweberling"
    And the whiteboard is ready
    And I put 5 notes on the whiteboard
    And the whiteboard should be saved
    When the boards of the course "SD" are reset
    Then the whiteboard should have 0 items
    When I put 1 notes on the whiteboard
    Then the whiteboard should be saved
    And the whiteboard should have 1 items

  Scenario: The number of items for completion survives a change of other settings and works as a default of the course
    Given the following "activities" exist:
      | activity         | name  | course | idnumber | completion | completionelementsenabled | completionelements |
      | collabwhiteboard | Rules | SD     | cw3      | 2          | 1                         | 3                  |
    And I am on the "Rules" "collabwhiteboard activity" page logged in as "jonasweberling"
    And the whiteboard is ready
    And I put 3 notes on the whiteboard
    And the whiteboard should be saved
    When I am on the "Rules" "collabwhiteboard activity editing" page logged in as "annaschmidtke"
    And I expand all fieldsets
    And I should see "Completion options locked"
    And I set the field "Name" to "Rules & more"
    And I press "Save and display"
    And I am on the "Rules & more" "collabwhiteboard activity editing" page
    And I expand all fieldsets
    Then the field "completionelements" matches value "3"
    When I am on the "SD" "course" page
    And I navigate to "Course completion" in current page administration
    And I set the field "Course completion tertiary navigation" to "Default activity completion"
    And I click on "Expand Collab Whiteboard" "button"
    And I set the following fields to these values:
      | id_completion_collabwhiteboard_2           | 1 |
      | completionelementsenabled_collabwhiteboard | 1 |
      | completionelements_collabwhiteboard        | 4 |
    And I click on "Save changes" "button" in the "[data-region='activitycompletion-collabwhiteboard']" "css_element"
    Then I should see "Changes saved"

  Scenario: Two quick clicks save one version
    Given I am on the "Ideas & Plans" "collabwhiteboard activity" page logged in as "annaschmidtke"
    And the whiteboard is ready
    And I put 1 notes on the whiteboard
    And the whiteboard should be saved
    And I click on "Version history" "button"
    And I set the field "Name this version (optional)" to "Before lunch"
    When I click twice on "Save version" in the whiteboard
    Then I should see "1 item" in the ".cwb-version" "css_element"
    And I should see "Before lunch" in the ".cwb-version" "css_element"
    And ".cwb-version + .cwb-version" "css_element" should not exist
