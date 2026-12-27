@mod @mod_collabwhiteboard @javascript
Feature: Teachers add a whiteboard and students open it
  In order to work on ideas together
  As a teacher
  I need to add a whiteboard to my course and see it open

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
      | activity        | name         | course | idnumber |
      | collabwhiteboard | Ideen sammeln | C1    | cw1      |

  Scenario: A student opens the board
    When I am on the "Ideen sammeln" "collabwhiteboard activity" page logged in as student1
    Then "[data-region='cwb-root']" "css_element" should exist
    And I should see "Ideen sammeln"

  Scenario: A teacher sees the board tools
    When I am on the "Ideen sammeln" "collabwhiteboard activity" page logged in as teacher1
    Then "[data-region='cwb-root']" "css_element" should exist

  Scenario: The tools leave the button of the course index free on a phone
    Given I log in as "student1"
    And I change window size to "390x844"
    And I am on the "Ideen sammeln" "collabwhiteboard activity" page
    And the whiteboard is ready
    When I click on "Open course index" "button"
    Then "Close course index" "button" should be visible

  Scenario: The page tabs can be clicked beside an open course index and an open panel
    Given I log in as "teacher1"
    And I change window size to "1366x900"
    And I am on the "Ideen sammeln" "collabwhiteboard activity" page
    And the whiteboard is ready
    And "Close course index" "button" should be visible
    And I click on "Outline and search" "button"
    When I click on "Add page" "button"
    Then I should see "Page 2" in the "[role='tab'][aria-selected='true']" "css_element"
    When I click on "Page 1" "text" in the "[role='tablist']" "css_element"
    Then I should see "Page 1" in the "[role='tab'][aria-selected='true']" "css_element"
