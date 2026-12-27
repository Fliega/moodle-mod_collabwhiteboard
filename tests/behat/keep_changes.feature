@mod @mod_collabwhiteboard @javascript
Feature: Changes on a whiteboard are not lost
  In order to rely on the board
  As a learner
  I need everything I draw to reach the server

  Background:
    Given the following "users" exist:
      | username | firstname | lastname |
      | teacher1 | Anna      | Schmidt  |
      | student1 | Jonas     | Weber    |
    And the following "courses" exist:
      | fullname | shortname |
      | Course 1 | C1        |
    And the following "course enrolments" exist:
      | user     | course | role           |
      | teacher1 | C1     | editingteacher |
      | student1 | C1     | student        |
    And the following "activities" exist:
      | activity         | name  | course | idnumber |
      | collabwhiteboard | Ideas | C1     | cw1      |

  Scenario: Many items are sent before another page opens
    Given I am on the "Ideas" "collabwhiteboard activity" page logged in as student1
    And the whiteboard is ready
    When I put 700 notes on the whiteboard
    And I click on "Add page" "button"
    Then I should see "Page 2" in the "[role='tab'][aria-selected='true']" "css_element"
    And the whiteboard should have 0 items
    When I click on "Page 1" "text" in the "[role='tablist']" "css_element"
    And I reload the page
    And the whiteboard is ready
    Then the whiteboard should have 700 items

  Scenario: Nobody leaves a page that could not be saved
    Given I am on the "Ideas" "collabwhiteboard activity" page logged in as student1
    And the whiteboard is ready
    And I click on "Add page" "button"
    And I should see "Page 2" in the "[role='tab'][aria-selected='true']" "css_element"
    When the server refuses the whiteboard
    And I put 2 notes on the whiteboard
    And I click on "Page 1" "text" in the "[role='tablist']" "css_element"
    Then I should see "Offline. Changes are kept"
    And I should see "Page 2" in the "[role='tab'][aria-selected='true']" "css_element"
    When the server answers the whiteboard
    Then the whiteboard should be saved
    When I click on "Page 1" "text" in the "[role='tablist']" "css_element"
    Then the whiteboard should have 0 items

  Scenario: A request that never ends does not stop the board
    Given I am on the "Ideas" "collabwhiteboard activity" page logged in as student1
    And the whiteboard is ready
    When the server ignores the next request of the whiteboard
    And I put 2 notes on the whiteboard
    And I wait "33" seconds
    Then the whiteboard should be saved
    When I reload the page
    And the whiteboard is ready
    Then the whiteboard should have 2 items

  Scenario: A very long stroke of the pen
    Given I am on the "Ideas" "collabwhiteboard activity" page logged in as student1
    And the whiteboard is ready
    When I draw a very long stroke on the whiteboard
    Then the whiteboard should be saved
    When I reload the page
    And the whiteboard is ready
    Then the strokes on the whiteboard should have at least 3000 points together

  Scenario: A teacher gives a page a name with a sign
    Given I am on the "Ideas" "collabwhiteboard activity" page logged in as teacher1
    And the whiteboard is ready
    When I click on "Page 1" "text" in the "[role='tablist']" "css_element"
    And I click on "Rename page" "text"
    And I set the field with xpath "//*[@role='dialog']//input" to "n<30 & more"
    And I click on "OK" "button"
    And I wait until the page is ready
    Then I should see "n<30 & more" in the "[role='tab'][aria-selected='true']" "css_element"

  Scenario: A version that does not fit says so
    Given I am on the "Ideas" "collabwhiteboard activity" page logged in as teacher1
    And the whiteboard is ready
    And I put 6 notes on the whiteboard
    And the whiteboard should be saved
    And I click on "Version history" "button"
    And I click on "Save version" "button"
    And I should see "6 items"
    And the board "Ideas" is empty and has room for 5 items
    When I click on "Restore" "button"
    And I click on "OK" "button"
    Then I should see "This would exceed the limit of 5 items"

  Scenario: Anonymous mode stays on while the board holds something of others
    Given the following "activities" exist:
      | activity         | name      | course | idnumber | anonymous |
      | collabwhiteboard | Questions | C1     | cw2      | 1         |
    And I am on the "Questions" "collabwhiteboard activity" page logged in as student1
    And the whiteboard is ready
    And I put 1 notes on the whiteboard
    And the whiteboard should be saved
    When I am on the "Questions" "collabwhiteboard activity" page logged in as teacher1
    And the whiteboard is ready
    And I click on "Board menu" "button" in the "[data-region='cwb-root']" "css_element"
    And I click on "Board settings" "text" in the "[data-region='cwb-root']" "css_element"
    Then I should see "others have added something under an alias"
    And the "Anonymous mode" "checkbox" should be disabled
    When I am on the "Questions" "collabwhiteboard activity editing" page
    And I expand all fieldsets
    Then I should see "others have added something under an alias"
    When I press "Save and display"
    And I am on the "Questions" "collabwhiteboard activity editing" page
    And I expand all fieldsets
    Then I should see "others have added something under an alias"
